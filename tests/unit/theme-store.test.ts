/* The store is the one writer of the live token layer, so a reader change is
   either fully applied or fully refused. These gates run it against a page stub
   that records what was painted, what the shell says, and what reached storage —
   the contract the lab and the home kit section both depend on. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { BRAND_MAX_BYTES, BRAND_STORAGE_KEY, DEFAULT_BRAND, readBrand, writeBrand } from '../../packages/theme/brand.ts';
import type { BrandState } from '../../packages/theme/brand.ts';

const STORE = '../../apps/web/src/islands/theme-lab/store.ts';
let open = 0;

type StyleNode = { id: string; textContent: string };
type FakeRoot = {
  dataset: Record<string, string>;
  setAttribute: (name: string, value: string) => void;
  style: { removed: string[]; removeProperty: (key: string) => void };
};
type FakeEvent = { type: string; detail?: unknown };
type Page = { sheet: StyleNode; storage: Map<string, string>; root: FakeRoot; events: FakeEvent[] };
type StoreModule = {
  hydrateStore: () => void;
  patchAxis: (key: 'sizing' | 'chroma' | 'states', patch: Record<string, number | null>) => void;
  setAxis: <K extends keyof BrandState>(key: K, value: BrandState[K]) => void;
  selectPack: (pack: string) => void;
  resetTheme: () => void;
  exportBrand: () => string;
  importBrand: (raw: string) => void;
  themeRejection: () => string;
};
type OpenedStore = StoreModule & Page & { warnings: string[]; done: () => void };

/* The store reads a known slice of the browser globals. Object.defineProperty
   installs only that slice; a plain assignment would demand the full DOM. */
const setGlobal = (name: string, value: unknown): void => {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
};

class FakeCustomEvent {
  type: string;
  detail: unknown;
  constructor(type: string, init: { detail?: unknown } = {}) {
    this.type = type;
    this.detail = init.detail;
  }
}

function fakePage(brand: string | null = null): Page {
  const sheet: StyleNode = { id: 'merlin-primitives', textContent: '' };
  const storage = new Map<string, string>(brand === null ? [] : [[BRAND_STORAGE_KEY, brand]]);
  const root: FakeRoot = {
    dataset: {},
    setAttribute() {},
    style: {
      removed: [],
      removeProperty(key: string) { this.removed.push(key); },
    },
  };
  const events: FakeEvent[] = [];
  setGlobal('window', { addEventListener() {} });
  setGlobal('localStorage', {
    getItem: (key: string): string | null => storage.get(key) ?? null,
    setItem: (key: string, value: string): void => { storage.set(key, value); },
  });
  setGlobal('document', {
    documentElement: root,
    head: { appendChild() {} },
    createElement: (): StyleNode => ({ id: '', textContent: '' }),
    getElementById: (id: string): StyleNode | null => (id === 'merlin-primitives' ? sheet : null),
    dispatchEvent: (event: FakeEvent): boolean => { events.push(event); return true; },
  });
  setGlobal('requestIdleCallback', () => 0);
  setGlobal('CustomEvent', FakeCustomEvent);
  return { sheet, storage, root, events };
}

/* A fresh module per gate: the store holds the live brand, and a refusal test
   must not inherit a painted sheet from the test before it. */
async function openStore(brand: string | null = null): Promise<OpenedStore> {
  const page = fakePage(brand);
  const warnings: string[] = [];
  const warn = console.warn;
  console.warn = (line: unknown): void => { warnings.push(String(line)); };
  const store = (await import(`${STORE}?v=${(open += 1)}`)) as StoreModule;
  const done = () => { console.warn = warn; };
  return { ...store, ...page, warnings, done };
}

const heldBrand = (t: StoreModule): BrandState => {
  const record = readBrand(t.exportBrand());
  assert.ok(record, 'the exported record is readable');
  return record.state;
};

type StoredRecord = {
  pack?: string;
  chroma?: { primary?: number | null; accent?: number | null };
  states?: { hover?: number | null; focus?: number };
};
const storedRecord = (t: { storage: Map<string, string> }): StoredRecord =>
  JSON.parse(t.storage.get(BRAND_STORAGE_KEY) ?? '{}') as StoredRecord;

test('store: a valid change paints, states the shell, and persists', async () => {
  const t = await openStore();
  try {
    t.patchAxis('chroma', { primary: 0.2 });
    assert.equal(t.root.dataset.brand, DEFAULT_BRAND.pack);
    assert.match(t.sheet.textContent, /--color-primary-500: #/);
    assert.equal(heldBrand(t).chroma?.primary, 0.2);
    assert.equal(storedRecord(t).chroma?.primary, 0.2);
    assert.equal(t.themeRejection(), '');
  } finally { t.done(); }
});

/* The shipped defect: a chroma that leaves the pack's action with no fill threw
   after the store had committed, so the page kept a brand no control could read
   and every later dial moved the wrong base. */
test('store: an invalid chroma is refused whole and the page keeps its brand', async () => {
  const t = await openStore();
  try {
    t.patchAxis('chroma', { primary: 0.2 });
    const sheet = t.sheet.textContent;
    const record = t.storage.get(BRAND_STORAGE_KEY);
    const before = t.exportBrand();
    t.patchAxis('chroma', { accent: 0 });
    assert.equal(t.exportBrand(), before, 'the store still holds the last good brand');
    assert.equal(t.sheet.textContent, sheet, 'the painted sheet is untouched');
    assert.equal(t.storage.get(BRAND_STORAGE_KEY), record, 'nothing was persisted');
    assert.match(t.themeRejection(), /zero chroma and no declared CTA/);
    assert.match(t.warnings.join('\n'), /refused the change/, 'the refusal is audible once');
    assert.equal(t.warnings.filter((line) => /refused the change/.test(line)).length, 1);
    /* The reader keeps moving the dial: the next valid value paints as usual. */
    t.patchAxis('chroma', { accent: 0.4 });
    assert.notEqual(t.sheet.textContent, sheet, 'a later valid write lands');
    assert.equal(t.themeRejection(), '', 'the reason clears with the write that lands');
  } finally { t.done(); }
});

/* The same poison arrives from storage: a record can be valid axis by axis and
   still not paint, because the layers are only checked together on resolve. */
test('store: a stored brand that cannot paint falls back to the defaults', async () => {
  const stored = writeBrand({ ...DEFAULT_BRAND, pack: 'chatgpt', action: 'accent' });
  const t = await openStore(stored);
  try {
    t.hydrateStore();
    assert.equal(t.root.dataset.brand, DEFAULT_BRAND.pack, 'the shell reads the brand that paints');
    assert.deepEqual(heldBrand(t), DEFAULT_BRAND);
    assert.equal(storedRecord(t).pack, DEFAULT_BRAND.pack, 'the record is replaced');
    assert.match(t.warnings.join('\n'), /reset an unusable record/);
    assert.match(t.sheet.textContent, /--color-action: /);
  } finally { t.done(); }
});

test('store: a corrupt record is replaced, and an untouched page writes nothing', async () => {
  const broken = await openStore('{ "v": 6, "primaryHue": ');
  try {
    broken.hydrateStore();
    assert.equal(broken.root.dataset.brand, DEFAULT_BRAND.pack);
    assert.deepEqual(readBrand(broken.storage.get(BRAND_STORAGE_KEY) ?? null)!.state, DEFAULT_BRAND);
    assert.equal(broken.themeRejection(), '');
  } finally { broken.done(); }

  const clean = await openStore();
  try {
    clean.hydrateStore();
    assert.equal(clean.storage.has(BRAND_STORAGE_KEY), false, 'an untouched page writes nothing');
    assert.equal(clean.sheet.textContent, '', "the build's own sheet stands until the reader moves");
    assert.deepEqual(heldBrand(clean), DEFAULT_BRAND);
  } finally { clean.done(); }
});

/* `null` inside a stored block survives the read and clears one nested value, so
   a reader can undo a single pin without dropping the whole block. */
test('store: a nested null in the record resets one leaf to the computed floor', async () => {
  const stored = writeBrand({ ...DEFAULT_BRAND, pack: 'blueprint', chroma: { primary: 0.4, accent: null } });
  const t = await openStore(stored);
  try {
    t.hydrateStore();
    assert.deepEqual(heldBrand(t).chroma, { primary: 0.4, accent: null }, 'the marker survives the read');
    const round = readBrand(t.exportBrand());
    assert.ok(round, 'the exported record is readable');
    assert.equal(round.reset, undefined, 'the record still paints');
    assert.deepEqual(round.state.chroma, { primary: 0.4, accent: null });
    /* The painted sheet reads the floor accent and the reader's primary: one
       layer each way, which is what a reset is for. */
    const { resolveBrand } = await import('../../packages/theme/brand.ts');
    assert.equal(resolveBrand(round.state).config.chroma.accent, 0.95);
    assert.equal(resolveBrand(round.state).config.chroma.primary, 0.4);
  } finally { t.done(); }
});

test('store: a patched null clears one leaf and keeps its siblings', async () => {
  const t = await openStore(writeBrand({ ...DEFAULT_BRAND, pack: 'blueprint', states: { hover: 0.3, focus: 0.4 } }));
  try {
    t.hydrateStore();
    t.patchAxis('states', { hover: null });
    assert.deepEqual(heldBrand(t).states, { hover: null, focus: 0.4 });
    const { resolveBrand } = await import('../../packages/theme/brand.ts');
    assert.equal(resolveBrand(heldBrand(t)).config.states.hover, 0.08, 'the floor answers for the cleared key');
    assert.equal(resolveBrand(heldBrand(t)).config.states.focus, 0.4, 'the stated key stays');
  } finally { t.done(); }
});

test('store: import refuses an unusable record by name and changes nothing', async () => {
  const t = await openStore();
  try {
    const before = t.exportBrand();
    assert.throws(
      () => t.importBrand(JSON.stringify({ v: 6, pack: 'chatgpt', action: 'accent' })),
      /zero chroma and no declared CTA/
    );
    assert.equal(t.exportBrand(), before);
    assert.equal(t.storage.has(BRAND_STORAGE_KEY), false, 'a refused import writes no record');
    assert.throws(() => t.importBrand('nope'), /not a valid brand/);
    assert.throws(
      () => t.importBrand(JSON.stringify({ v: 5, pack: 'blueprint', type: { preset: 'geist' } })),
      /version 5/, 'an older record is named, not silently reset'
    );
  } finally { t.done(); }
});

test('store: reset restores the default brand and repaints', async () => {
  const t = await openStore();
  try {
    t.patchAxis('chroma', { primary: 0.2 });
    t.resetTheme();
    assert.deepEqual(heldBrand(t), DEFAULT_BRAND);
    assert.match(t.sheet.textContent, /--color-primary-500: #/);
    assert.equal(t.themeRejection(), '');
  } finally { t.done(); }
});

test('store: a pack switch seeds its own axes and keeps the record in step', async () => {
  const t = await openStore();
  try {
    t.selectPack('blueprint');
    assert.equal(t.root.dataset.brand, 'blueprint');
    assert.equal(storedRecord(t).pack, 'blueprint');
    assert.match(t.sheet.textContent, /--layout-max: 1280px;/);
    assert.equal(t.warnings.length, 0, 'a shipped pack always paints');
  } finally { t.done(); }
});

/* Recovery replaces the record the store read, never a record that landed
   since. A second tab (or a fixture) that wrote between the read and the
   rewrite keeps its record; the store leaves it in place. */
test('store: recovery leaves a concurrent writer\u2019s record alone', async () => {
  const stored = writeBrand({ ...DEFAULT_BRAND, pack: 'chatgpt', action: 'accent' });
  const t = await openStore(stored);
  try {
    t.storage.set(BRAND_STORAGE_KEY, writeBrand({ ...DEFAULT_BRAND, pack: 'blueprint' }));
    t.hydrateStore();
    assert.equal(storedRecord(t).pack, 'blueprint', 'the other record wins');
    assert.equal(t.themeRejection(), '');
  } finally { t.done(); }
});

test('store: a corrupt record is kept when a concurrent writer landed first', async () => {
  const t = await openStore('{ "v": 6, "primaryHue": ');
  try {
    t.storage.set(BRAND_STORAGE_KEY, writeBrand({ ...DEFAULT_BRAND, pack: 'blueprint' }));
    t.hydrateStore();
    assert.equal(storedRecord(t).pack, 'blueprint');
  } finally { t.done(); }
});

/* The record carries the sheet, so a brand storage cannot keep must fail
   before anything is committed: the sheet, the shell, and storage stay on the
   last good brand and the reader is told why. */
test('store: a record over the cap is refused before anything is committed', async () => {
  const t = await openStore();
  try {
    const before = t.exportBrand();
    const huge = `1${'0'.repeat(BRAND_MAX_BYTES)}px`;
    t.setAxis('layout', { maxWidth: huge });
    assert.equal(t.exportBrand(), before, 'the store still holds the last good brand');
    assert.equal(t.sheet.textContent, '', 'nothing was painted');
    assert.equal(t.storage.has(BRAND_STORAGE_KEY), false, 'nothing was persisted');
    assert.match(t.themeRejection(), new RegExp(String(BRAND_MAX_BYTES)));
  } finally { t.done(); }
});
