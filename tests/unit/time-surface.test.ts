import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { z } from 'zod';

/* Node's ESM loader cannot load CSS modules or JSX under root tsconfig
   (classic JSX). Register deterministic in-thread hooks before importing
   component modules so this suite runs under plain node or --import tsx. */
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (context.parentURL && specifier.startsWith('.')) {
        for (const ext of ['.ts', '.tsx', '/index.ts', '/index.tsx']) {
          const candidate = new URL(specifier + ext, context.parentURL);
          if (existsSync(fileURLToPath(candidate))) return { url: candidate.href, shortCircuit: true };
        }
      }
      throw error;
    }
  },
  load(url, context, nextLoad) {
    if (url.endsWith('.css')) {
      return { format: 'module', shortCircuit: true, source: 'export default new Proxy({}, { get: (_, k) => String(k) });' };
    }
    if (url.endsWith('.ts') || url.endsWith('.tsx')) {
      const { code } = transformSync(readFileSync(fileURLToPath(url), 'utf8'), {
        loader: url.endsWith('.tsx') ? 'tsx' : 'ts',
        jsx: 'automatic',
        format: 'esm',
        target: 'es2022',
      });
      return { format: 'module', shortCircuit: true, source: code };
    }
    return nextLoad(url, context);
  },
});

const { renderToStaticMarkup } = await import('react-dom/server');
const { SURFACE_COMPONENTS, SURFACE_SOURCE, catalogJsonSchema, tableCell, timeSpec } = await import('../../packages/surface/catalog.ts');
const { createSurfaceComponents } = await import('../../packages/surface/components.tsx');

const NBSP = '\u00A0';

test('time-surface schema: timeSpec accepts valid duration, delta, and instant specs', () => {
  assert.equal(timeSpec.safeParse({ kind: 'duration', seconds: 0 }).success, true);
  assert.equal(
    timeSpec.safeParse({ kind: 'duration', seconds: 90.5, unit: 'min', digits: 1, variant: 'readout', unitDisplay: 'none' }).success,
    true,
  );
  assert.equal(timeSpec.safeParse({ kind: 'delta', seconds: -12.5, unit: 's', digits: 0 }).success, true);
  assert.equal(timeSpec.safeParse({ kind: 'delta', seconds: 0 }).success, true);
  assert.equal(timeSpec.safeParse({ kind: 'instant', iso: '2026-12-23' }).success, true);
  assert.equal(timeSpec.safeParse({ kind: 'instant', iso: '2026-12-23T14:05:00Z', variant: 'readout' }).success, true);
});

test('time-surface schema: timeSpec rejects invalid numbers, strict extras, and span fields on instant', () => {
  assert.equal(timeSpec.safeParse({ kind: 'duration', seconds: -1 }).success, false);
  assert.equal(timeSpec.safeParse({ kind: 'duration', seconds: Number.NaN }).success, false);
  assert.equal(timeSpec.safeParse({ kind: 'duration', seconds: Number.POSITIVE_INFINITY }).success, false);
  assert.equal(timeSpec.safeParse({ kind: 'delta', seconds: Number.NEGATIVE_INFINITY }).success, false);
  assert.equal(timeSpec.safeParse({ kind: 'duration', seconds: 5, extra: true }).success, false);
  assert.equal(timeSpec.safeParse({ kind: 'duration', seconds: 5, digits: 3 }).success, false);
  assert.equal(timeSpec.safeParse({ kind: 'instant', iso: '2026-12-23', unit: 'h' }).success, false);
  assert.equal(timeSpec.safeParse({ kind: 'instant', iso: '2026-12-23', unitDisplay: 'none' }).success, false);
  assert.equal(timeSpec.safeParse({ kind: 'instant', iso: '2026-12-23', seconds: 5 }).success, false);
  assert.equal(timeSpec.safeParse({ kind: 'instant', iso: 'not-a-date' }).success, false);
});

test('time-surface schema: run, tableCell, Table columns, and catalog JSON schema accept time grammar', () => {
  const timeCell = { time: { kind: 'delta', seconds: -30, unit: 's', digits: 0 } };
  assert.equal(tableCell.safeParse(timeCell).success, true);
  assert.equal(tableCell.safeParse({ runs: [{ time: { kind: 'duration', seconds: 60 } }] }).success, true);
  assert.equal(tableCell.safeParse({ runs: [{ time: { kind: 'duration', seconds: -1 } }] }).success, false);

  const tableProps = {
    label: 'Pool lifetimes',
    columns: ['Pool', { label: 'TTL (min)', align: 'end' as const }],
    rows: [['hot', timeCell]],
  };
  assert.equal(SURFACE_COMPONENTS.Table.props.safeParse(tableProps).success, true);
  assert.equal(
    SURFACE_COMPONENTS.Table.props.safeParse({ ...tableProps, columns: ['Pool', { label: 'Bad', align: 'center' }] }).success,
    false,
  );

  const source = {
    root: 'page',
    elements: {
      page: { type: 'PageFrame', props: {}, children: ['prose', 'table'] },
      prose: {
        type: 'Prose',
        props: { blocks: [{ kind: 'p', runs: ['TTL ', { time: { kind: 'duration', seconds: 300 } }] }] },
      },
      table: { type: 'Table', props: tableProps },
    },
  };
  assert.equal(SURFACE_SOURCE.safeParse(source).success, true);

  const json = z.toJSONSchema(timeSpec);
  assert.ok(JSON.stringify(json).includes('Span length in seconds'));
  const instantArm = json.oneOf?.find(
    (arm) => typeof arm === 'object' && arm !== null && 'properties' in arm && (arm.properties as Record<string, { const?: string }>).kind?.const === 'instant',
  ) as { properties: Record<string, unknown> } | undefined;
  assert.ok(instantArm, 'timeSpec JSON schema exposes the instant arm');
  assert.ok(!('unit' in instantArm.properties) && !('seconds' in instantArm.properties));
  assert.ok(JSON.stringify(catalogJsonSchema()).includes('"instant"'));
});

test('time-surface render: Table binds time cells and end-aligned object columns', () => {
  const map = createSurfaceComponents();
  const html = renderToStaticMarkup(
    map.Table({
      hook: 't',
      props: {
        label: 'Pool lifetimes',
        columns: ['Pool', { label: 'TTL', align: 'end' }],
        rows: [
          [
            'hot',
            { time: { kind: 'duration', seconds: 90, unit: 'min', digits: 1, unitDisplay: 'none' } },
          ],
          [
            'cold',
            { time: { kind: 'delta', seconds: -5, unit: 's', digits: 0 } },
          ],
        ],
      },
    }),
  );
  assert.match(html, /data-align="end"/);
  assert.match(html, /<time[^>]*datetime="PT1M30S"/i);
  assert.ok(html.includes('>1.5</span>'), `expected unitDisplay none number in ${html}`);
  assert.match(html, /<span[^>]*data-component="Time"[^>]*>/);
  assert.ok(html.includes('\u2212'), 'delta renders U+2212 minus');
  assert.ok(html.includes('hot'));
});

test('time-surface render: Prose binds time runs and keeps math runs working', () => {
  const map = createSurfaceComponents({ math: (tex) => `<span data-math="${tex}">${tex}</span>` });
  const html = renderToStaticMarkup(
    map.Prose({
      hook: 'p',
      props: {
        blocks: [
          {
            kind: 'p',
            runs: ['Wait ', { time: { kind: 'duration', seconds: 60 } }, ' on ', { time: { kind: 'instant', iso: '2026-12-23' } }, ' and ', { math: 'x^2' }],
          },
        ],
      },
    }),
  );
  assert.match(html, /<p[^>]*>[\s\S]*<time[^>]*datetime="PT1M"/i);
  const text = html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, NBSP);
  assert.ok(text.includes(`1${NBSP}min`), `expected 1 min text in ${text}`);
  assert.match(html, /<time[^>]*datetime="2026-12-23"[^>]*>23 Dec 2026<\/time>/i);
  assert.match(html, /data-math="x\^2"/);
});

test('time-surface schema: instant iso grammar matches formatter date and Z/offset forms only', () => {
  assert.equal(timeSpec.safeParse({ kind: 'instant', iso: '2026-12-23T14:05Z' }).success, true);
  assert.equal(timeSpec.safeParse({ kind: 'instant', iso: '2026-12-23T14:05:06.125+02:00' }).success, true);
  assert.equal(timeSpec.safeParse({ kind: 'instant', iso: '2026-12-23 14:05:00Z' }).success, false);
  assert.equal(timeSpec.safeParse({ kind: 'instant', iso: '2026-12-23T14:05:00' }).success, false);
  assert.equal(timeSpec.safeParse({ kind: 'instant', iso: '2026-12-23T14:05:00Z extra' }).success, false);
});
