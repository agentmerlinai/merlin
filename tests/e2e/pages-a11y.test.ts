/* Page contracts: a11y group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { routes } from '../../apps/web/routes.ts';
import { A11Y_EXCEPTIONS, BLOCKING_IMPACT, THEMES, auditRoute, evaluate, exceptionFor, navigate, registerPagesHarness, setViewport } from '../support/pages-harness.ts';
import type { AuditFinding, SmallControlProbe } from '../support/pages-harness.ts';

registerPagesHarness();



type A11yFailure = { route: string; theme: string; blocking: AuditFinding[] };
type A11ySweep = {
  failures: A11yFailure[];
  used: Set<string>;
  advisories: number;
  small: Array<{ route: string; small: SmallControlProbe[] }>;
};

function blockingFindings(
  pathName: string,
  theme: string,
  violations: AuditFinding[],
  used: Set<string>,
): AuditFinding[] {
  const blocking: AuditFinding[] = [];
  for (const violation of violations) {
    if (!BLOCKING_IMPACT.includes(violation.impact)) continue;
    const nodes = violation.nodes.filter((node) =>
      exceptionFor(pathName, theme, violation.id, node, used) === null);
    if (nodes.length > 0) blocking.push({ ...violation, nodes });
  }
  return blocking;
}

async function sweepTheme(
  theme: (typeof THEMES)[number],
  failures: A11yFailure[],
  used: Set<string>,
  small: A11ySweep['small'],
): Promise<number> {
  let advisories = 0;
  await setViewport(1280, 900, theme);
  for (const route of routes) {
    /* A redirect stub paints no auditable page. */
    if (route.kind === 'redirect') continue;
    await navigate(route.path, theme === 'dark' ? { storedTheme: 'dark' } : undefined);
    const report = await auditRoute();
    advisories += report.advisories;
    if (theme === 'light' && report.smallControls.length > 0) {
      small.push({ route: route.path, small: report.smallControls });
    }
    const blocking = blockingFindings(route.path, theme, report.violations, used);
    if (blocking.length > 0) failures.push({ route: route.path, theme, blocking });
  }
  return advisories;
}

async function sweepA11y(): Promise<A11ySweep> {
  const failures: A11yFailure[] = [];
  const used = new Set<string>();
  const small: A11ySweep['small'] = [];
  let advisories = 0;
  try {
    for (const theme of THEMES) advisories += await sweepTheme(theme, failures, used, small);
  } finally {
    await setViewport(1280, 900);
  }
  return { failures, used, advisories, small };
}

/* One traversal feeds both the axe law and the 24px target-size gate, so a
   failure list is collected once even though each test asserts its own law. */
let a11ySweepPromise: Promise<A11ySweep> | undefined;
function collectA11ySweep(): Promise<A11ySweep> {
  a11ySweepPromise ??= sweepA11y();
  return a11ySweepPromise;
}



test('a11y: every route passes the WCAG A and AA rules in both themes', async (t) => {
  const { failures, used, advisories } = await collectA11ySweep();
  t.diagnostic(`undecided or advisory findings: ${advisories}`);
  assert.deepEqual(failures, [], 'serious or critical WCAG findings');
  const stale = Object.keys(A11Y_EXCEPTIONS).filter((key) => !used.has(key));
  assert.deepEqual(stale, [], 'stale a11y exception entries');
});



/* The gate's own regression test: paint a fill token as text on the current
   docs row in dark mode and expect a contrast violation. It reads the built
   page, so it proves the gate sees the defect that prose rules cannot. */
test('a11y: the gate catches a fill token used as text in dark mode', async () => {
  await setViewport(1280, 900, 'dark');
  await navigate('/design-system/', { storedTheme: 'dark' });
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'color-contrast'),
    'the shipped row passes before the defect is painted');
  const painted = await evaluate<boolean>(`(() => {
    const row = document.querySelector('.docs-tree a[aria-current="page"]');
    if (!row) return false;
    row.style.color = 'var(--color-primary)';
    return true;
  })()`);
  assert.ok(painted, 'the docs tree paints a current row');
  try {
    /* The row transitions its colour; two frames land the painted value. */
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const contrast = violations.find((violation) => violation.id === 'color-contrast');
    assert.ok(contrast, 'a fill token used as text reports a color-contrast violation');
    assert.ok(contrast.nodes.some((node) => node.includes('design-system')),
      `the painted row is the finding: ${contrast.nodes.join(' | ')}`);
  } finally {
    await evaluate('document.querySelector(\'.docs-tree a[aria-current="page"]\')?.removeAttribute(\'style\')');
    await setViewport(1280, 900);
  }
});



/* WCAG 2.2 SC 2.5.8: a pointer target is at least 24×24 CSS px. Inline text
   links are exempt by the success criterion itself, so they are skipped. */
test('a11y: every kit control is a 24px pointer target', async () => {
  const { small } = await collectA11ySweep();
  assert.deepEqual(small, [], 'controls under 24x24');
});
