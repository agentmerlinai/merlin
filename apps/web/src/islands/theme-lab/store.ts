import { useSyncExternalStore } from 'react';
import { paintThemeSheet } from '@merlin/theme/tokens';
import {
  BRAND_STORAGE_KEY,
  BRAND_VAR_KEYS,
  DEFAULT_BRAND,
  brandVars,
  packSelection,
  readBrand,
  resolveBrand,
  shouldPersist,
  toThemeConfig,
  writeBrand,
  type BrandState,
} from '@merlin/theme/brand';
import { preloadTypefaces } from '@merlin/theme/fonts';
import type { IconKit, RadiusStyle } from '@merlin/theme/kits';

export type Hues = { primaryHue: number; accentHue: number };

/* The reader's brand outlives the page they met it on. The home kit section
   and the design-system lab share this store, so one token layer has one
   writer. */
let current: BrandState = DEFAULT_BRAND;
let restored = false;
const listeners = new Set<() => void>();

/* The stored record holds the whole generated sheet, so it is written at most
   once per quiet window instead of once per hue tick. The latest state wins;
   a pagehide flushes the pending record. */
const PERSIST_DELAY = 200;
let pending: { state: BrandState; css: string } | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
/* The record this store last wrote. A different value in storage belongs to
   another writer (a test fixture, another tab), and the debounced sheet write
   must not clobber it. */
let lastPersisted: string | null = null;
/* The sheet this store last painted. A rejected write hands it back, so the page
   never sits between two brands. */
let painted = '';
/* Why the last change was refused, as the reader must see it. Empty while the
   store is following the page. */
let rejection = '';

function emit() {
  for (const listener of listeners) listener();
}

function paint(css: string) {
  painted = css;
  paintThemeSheet(css);
}

function setAttributes(state: BrandState) {
  const root = document.documentElement;
  root.dataset.brand = state.pack;
  root.dataset.iconKit = toThemeConfig(state).iconKit;
}

function flushPersist() {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  const record = pending;
  pending = null;
  if (!record) return;
  try {
    /* Another tab or fixture may have written since our last record; the sheet
       in hand is then stale, so the deferred write is dropped. */
    if (!shouldPersist(localStorage.getItem(BRAND_STORAGE_KEY), lastPersisted)) return;
    const raw = writeBrand(record.state, record.css);
    localStorage.setItem(BRAND_STORAGE_KEY, raw);
    lastPersisted = raw;
  } catch {
    /* Private mode or an over-cap record: the live page still follows. */
  }
}

/* The axes persist at once; the sheet that boot replays lands in the quiet
   window after the last change. A slider tick costs one small write. */
function persist(state: BrandState, css: string) {
  try {
    const raw = writeBrand(state);
    localStorage.setItem(BRAND_STORAGE_KEY, raw);
    lastPersisted = raw;
  } catch {
    /* Private mode: the live page still follows. */
  }
  pending = { state, css };
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(flushPersist, PERSIST_DELAY);
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', flushPersist);

/* The boot layer paints the stored sheet in its own style node, which outranks
   the generated sheet. Hand the layer back before the sheet takes over. */
function clearBootVars() {
  const root = document.documentElement;
  for (const key of BRAND_VAR_KEYS) root.style.removeProperty(key);
  document.getElementById('merlin-brand-boot')?.remove();
}

/* The persisted record strips the store-only fields, so it is the cheapest
   stable key for "did the reader change anything". */
function stateKey(state: BrandState) {
  return JSON.stringify(state);
}

/* A brand is only as good as the sheet it paints, so a write is a transaction.
   The next state is resolved first: an unusable combination (a chroma that
   leaves the pack's action with no fill, a scale role a pack never declared)
   throws before anything is touched, and the reader keeps the brand they had.
   `force` rewrites the stored record for a state the store already holds, which
   is how a broken record is replaced during hydration. */
function write(next: BrandState, force = false) {
  const previous = current;
  let resolved: ReturnType<typeof resolveBrand>;
  try {
    resolved = resolveBrand(next);
    /* The record carries the sheet, so an over-cap brand fails here: once
       committed, the page would hold a brand storage cannot keep. */
    writeBrand(next, resolved.css);
  } catch (error) {
    reject(error, previous);
    return false;
  }
  const varsChanged = JSON.stringify(brandVars(next)) !== JSON.stringify(brandVars(previous));
  const changed = stateKey(next) !== stateKey(previous);
  current = next;
  rejection = '';
  clearBootVars();
  setAttributes(next);
  paint(resolved.css);
  if (changed || force) persist(next, resolved.css);
  emit();
  if (varsChanged) {
    document.dispatchEvent(new CustomEvent('merlin:theme-change', {
      detail: { fonts: true, preset: toThemeConfig(next).families.preset },
    }));
  }
  return true;
}

/* A refused change is restored, not swallowed. The store never held the new
   state, so restoring means handing the page back what it had — the sheet and
   the two attributes that select the pack and the kit — and telling the reader
   why the dial did not move. */
function reject(error: unknown, state: BrandState) {
  const message = error instanceof Error ? error.message : String(error);
  if (rejection === message) return;
  rejection = message;
  console.warn(`merlin brand: refused the change; the page keeps its brand (${message})`);
  /* A continuous drag crosses the refusal line once, so the sheet repaints only
     when the page is actually out of step with the brand it holds. */
  if (painted && document.getElementById('merlin-primitives')?.textContent !== painted) paint(painted);
  setAttributes(state);
  emit();
}

/* A recovery rewrite replaces the record this store read. Another writer may
   have landed since — a second tab, a fixture — and its record wins: the store
   leaves it in place instead of clobbering it with the defaults. */
function recoverDefaults(raw: string | null) {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(BRAND_STORAGE_KEY);
  } catch {
    stored = null;
  }
  if (!shouldPersist(stored, raw)) return false;
  return write(DEFAULT_BRAND, true);
}

/* Islands mount in any order. The first one restores the stored brand; later
   ones see the flag and leave the store untouched. A record from another
   version, or one that cannot paint, is already reset by `readBrand`, so the
   next read is current. */
export function hydrateStore() {
  if (restored) return;
  schedulePreload();
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(BRAND_STORAGE_KEY);
  } catch {
    /* Private mode: nothing was painted from storage, so there is nothing to
       hand back. Leave the sheet and the shell at their defaults. */
    restored = true;
    return;
  }
  restored = true;
  clearBootVars();
  lastPersisted = raw;
  const parsed = readBrand(raw);
  /* A corrupt value may have painted fonts and corners. Restore the default
     layer instead of leaving a half-applied brand, and rewrite the record so
     the next visit does not read the same value again. */
  if (!parsed) {
    if (raw) recoverDefaults(raw);
    return;
  }
  if (parsed.reset) {
    /* The record was valid axis by axis but cannot paint, or came from another
       version: replacing it with the defaults is a recovery, so a concurrent
       writer keeps its record. */
    recoverDefaults(raw);
    return;
  }
  /* `readBrand` resolves the record before it answers, so this write cannot be
     refused. If it ever is, the record is treated as corrupt: the default brand
     paints and replaces it, unless a concurrent writer landed first. */
  if (!write(parsed.state, parsed.migrated)) recoverDefaults(raw);
}

/* Every bundled face loads after first paint. A switch then applies a face
   that is already in memory, so the page relayouts once and no fallback swap
   follows the reader's choice. */
function schedulePreload() {
  const run = function () { void preloadTypefaces(); };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 2500 });
  else setTimeout(run, 0);
}

/* One writer for every axis. The named selectors below stay as the readable
   vocabulary the pages use; a new axis needs no new function. */
export function setAxis<K extends keyof BrandState>(key: K, value: BrandState[K]) {
  write({ ...current, [key]: value });
}

export function setHues(hues: Hues) {
  write({ ...current, primaryHue: hues.primaryHue, accentHue: hues.accentHue });
}

/* A block knob writes a delta, so the pack's other keys survive the move
   instead of being pinned into the reader's record. A `null` leaf is the reset
   marker (`merge.js`): it unpins one nested value back to the computed floor —
   the way to undo a chroma the reader moved and cannot read again. */
export function patchAxis(key: 'sizing' | 'chroma' | 'states', patch: Record<string, number | null>) {
  const next = { ...current } as BrandState & Record<string, unknown>;
  next[key] = { ...(current[key] as Record<string, number | null> | undefined), ...patch };
  write(next);
}

export function selectPreset(preset: string) {
  /* A very fast reader can select before the idle preload starts; start it now
     so the face is in flight. The hero waits for `document.fonts` to settle
     before it measures the new boxes. */
  void preloadTypefaces();
  write({ ...current, families: { preset } });
}

export function selectIconKit(iconKit: IconKit) {
  write({ ...current, iconKit });
}

/* A pack is a starting point, not a lock: its axes become the reader's axes so
   later per-axis choices keep a concrete base. Optional blocks are dropped so
   the next pack's palette and scale are not pinned by the previous one. */
export function selectPack(pack: string) {
  write(packSelection(pack));
}

export function selectRadius(radius: RadiusStyle) {
  write({ ...current, radius });
}

export function resetTheme() {
  write(DEFAULT_BRAND);
}

/* The JSON seam: a reader or an agent can move a block the lab has no control
   for, paste the record back, and clear one nested value with `null`. readBrand
   validates every leaf and resolves the record whole, so a bad paste is refused
   with its reason instead of half-applying. */
export function exportBrand(): string {
  return writeBrand(current);
}

export function importBrand(raw: string) {
  const parsed = readBrand(raw.trim());
  if (!parsed) throw new Error('brand: the pasted record is not a valid brand');
  if (parsed.reset) throw new Error(`brand: ${parsed.reset}`);
  write(parsed.state, parsed.migrated);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => current;
const getServerSnapshot = () => DEFAULT_BRAND;
const getNoRejection = () => '';

/* The last change the store refused, in the reader's words. Empty once a write
   lands, so a control shows one line and clears it itself. The plain read is
   for anything outside React; the hook is the same value as a subscription. */
export function themeRejection(): string {
  return rejection;
}

export function useThemeRejection(): string {
  return useSyncExternalStore(subscribe, themeRejection, getNoRejection);
}

export function useThemeStudio(): BrandState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
