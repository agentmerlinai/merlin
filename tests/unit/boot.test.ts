import test from 'node:test';
import assert from 'node:assert/strict';
import { BOOT_SCRIPT } from '../../apps/web/src/theme-boot.ts';

type BootRun = { attrs: Map<string, string> };

/* The boot script reads a known slice of the browser globals. Object.defineProperty
   installs only that slice; a plain assignment would demand a full Window. */
const setGlobal = (name: string, value: unknown): void => {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
};
const clearGlobal = (name: string): void => {
  Reflect.deleteProperty(globalThis, name);
};

function runBoot(storedTheme: string, systemDark: boolean): BootRun {
  const attrs = new Map<string, string>();
  const store = new Map<string, string>([['merlin-theme', storedTheme]]);
  const root = { setAttribute: (key: string, value: string): void => { attrs.set(key, value); } };
  setGlobal('window', { matchMedia: () => ({ matches: systemDark }) });
  setGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null });
  setGlobal('document', { documentElement: root });
  try {
    new Function(BOOT_SCRIPT)();
  } finally {
    clearGlobal('window');
    clearGlobal('localStorage');
    clearGlobal('document');
  }
  return { attrs };
}

test('boot: auto resolves from the system scheme before paint', () => {
  const { attrs } = runBoot('auto', false);
  assert.equal(attrs.get('data-theme'), 'light');
  assert.equal(attrs.get('data-theme-pref'), 'auto');
  assert.equal(runBoot('auto', true).attrs.get('data-theme'), 'dark');
});

test('boot: a stored light or dark preference paints on the first frame', () => {
  assert.equal(runBoot('light', false).attrs.get('data-theme'), 'light');
  assert.equal(runBoot('dark', false).attrs.get('data-theme'), 'dark');
  assert.equal(runBoot('dark', true).attrs.get('data-theme'), 'dark');
});

test('boot: an absent preference falls back to auto', () => {
  assert.equal(runBoot('', false).attrs.get('data-theme-pref'), 'auto');
  assert.equal(runBoot('', false).attrs.get('data-theme'), 'light');
});

test('boot: the serialized script draws the theme decision', () => {
  assert.ok(BOOT_SCRIPT.includes('bootTheme();'), 'the boot runs in the shell');
  assert.ok(BOOT_SCRIPT.includes('resolveTheme'), 'the resolver is inlined');
});
