/* Page contracts: a11y group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { routes } from '../../apps/web/routes.ts';
import { A11Y_EXCEPTIONS, BLOCKING_IMPACT, THEMES, auditRoute, evaluate, exceptionFor, navigate, registerPagesHarness, setViewport } from '../support/pages-harness.ts';
import type { AuditFinding, SmallControlProbe } from '../support/pages-harness.ts';

registerPagesHarness();



test('a11y: every route passes the WCAG A and AA rules in both themes', async (t) => {
  const failures: Array<{ route: string; theme: string; blocking: AuditFinding[] }> = [];
  const used = new Set<string>();
  let advisories = 0;
  try {
    for (const theme of THEMES) {
      await setViewport(1280, 900, theme);
      for (const route of routes) {
        await navigate(route.path, theme === 'dark' ? { storedTheme: 'dark' } : undefined);
        const report = await auditRoute();
        advisories += report.advisories;
        const blocking: AuditFinding[] = [];
        for (const violation of report.violations) {
          if (!BLOCKING_IMPACT.includes(violation.impact)) continue;
          const nodes = violation.nodes.filter((node) =>
            exceptionFor(route.path, theme, violation.id, node, used) === null);
          if (nodes.length > 0) blocking.push({ ...violation, nodes });
        }
        if (blocking.length > 0) failures.push({ route: route.path, theme, blocking });
      }
    }
  } finally {
    await setViewport(1280, 900);
  }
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



/* The gate's second regression test: paint a quiet ink on the diagram band.
   That ink passes on the frame behind the band and fails on the band itself,
   so only a gate that reads the browser's paint stack can see it. */
test('a11y: the gate reads the band a label sits on, not an ancestor', async () => {
  await setViewport(1280, 900);
  await navigate('/process/');
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'color-contrast'),
    'the shipped band label passes before the defect is painted');
  const painted = await evaluate<boolean>(`(() => {
    const canvases = [...document.querySelectorAll('[data-diagram-canvas]')]
      .filter((node) => node.getClientRects().length > 0);
    const canvas = canvases.find((node) =>
      node.querySelector('[class*="groupTitle"]') && node.querySelector('svg [data-diagram-group] rect'));
    if (!canvas) return false;
    const label = canvas.querySelector('[class*="groupTitle"]');
    const band = canvas.querySelector('svg [data-diagram-group] rect');
    if (!label || !band) return false;
    /* Keep the contrast premise the gate exists for: a muted ink passes on a
       white frame and fails on a tinted band. The shipped band is the page
       step now, so the canary tints it in place. */
    band.style.fill = 'var(--surface-3)';
    label.style.color = 'var(--text-muted)';
    return true;
  })()`);
  assert.ok(painted, 'the process diagram paints a group title');
  try {
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const contrast = violations.find((violation) => violation.id === 'color-contrast');
    assert.ok(contrast, 'a quiet ink on the band reports a color-contrast violation');
    assert.ok(contrast.nodes.some((node) => node.includes('groupTitle')),
      `the painted band label is the finding: ${contrast.nodes.join(' | ')}`);
  } finally {
    await evaluate(`(() => {
      const canvases = [...document.querySelectorAll('[data-diagram-canvas]')]
        .filter((node) => node.getClientRects().length > 0);
      const canvas = canvases.find((node) =>
        node.querySelector('[class*="groupTitle"]') && node.querySelector('svg [data-diagram-group] rect'));
      if (!canvas) return;
      canvas.querySelector('[class*="groupTitle"]')?.removeAttribute('style');
      const band = canvas.querySelector('svg [data-diagram-group] rect');
      if (band) band.style.fill = '';
    })()`);
    await setViewport(1280, 900);
  }
});



/* Canary for SC 1.4.11: a low-contrast painted art mark must fail the
   non-text probe. Paint an orbit spark fill with the page surface token
   so its ratio collapses to 1:1, then restore the inline style. */
test('a11y: the gate catches a low-contrast art fill in SVG', async () => {
  await setViewport(1280, 900);
  await navigate('/');
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'non-text-contrast'),
    'the shipped art marks pass before the defect is painted');
  const painted = await evaluate<boolean>(`(() => {
    const marker = [...document.querySelectorAll('#source .orbit__star path')]
      .find((node) => node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0);
    if (!marker) return false;
    marker.style.fill = 'var(--surface-1)';
    return true;
  })()`);
  assert.ok(painted, 'the home art paints an orbit spark');
  try {
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const nonText = violations.find((violation) => violation.id === 'non-text-contrast');
    assert.ok(nonText, 'a low-contrast art fill reports a non-text-contrast violation');
    assert.ok(nonText.nodes.some((node) => node.includes('svg-fill')),
      `the painted fill is the finding: ${nonText.nodes.join(' | ')}`);
  } finally {
    await evaluate(`[...document.querySelectorAll('#source .orbit__star path')].forEach((node) => node.removeAttribute('style'))`);
    await setViewport(1280, 900);
  }
});



/* Canary for aria-hidden text: visibility is not decoration. Paint visible
   text aria-hidden with a uniform gradient wash that forces axe to leave the
   node incomplete, then prove the rendered probe still measures and blocks it. */
test('a11y: the gate catches low-contrast visible text inside aria-hidden', async () => {
  await setViewport(1280, 900);
  await navigate('/design-system/');
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'color-contrast'),
    'the shipped docs row passes before the defect is painted');
  const painted = await evaluate<boolean>(`(() => {
    const row = document.querySelector('.docs-tree a[aria-current="page"]');
    if (!row) return false;
    row.setAttribute('aria-hidden', 'true');
    row.style.color = 'var(--surface-1)';
    row.style.backgroundImage = 'linear-gradient(var(--surface-1), var(--surface-1))';
    return true;
  })()`);
  assert.ok(painted, 'the docs tree paints a current row');
  try {
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const contrast = violations.find((violation) => violation.id === 'color-contrast');
    assert.ok(contrast, 'aria-hidden visible text still reports a color-contrast violation');
    assert.ok(contrast.nodes.some((node) => node.includes('design-system')),
      `the aria-hidden row is the finding: ${contrast.nodes.join(' | ')}`);
  } finally {
    await evaluate(`(() => {
      const row = document.querySelector('.docs-tree a[aria-current="page"]');
      if (!row) return;
      row.removeAttribute('aria-hidden');
      row.removeAttribute('style');
    })()`);
    await setViewport(1280, 900);
  }
});



/* Canary for undecided contrast: a multi-stop gradient behind text cannot be
   composed by the uniform layer probe, so it must fail explicitly as
   unmeasured instead of becoming a silent advisory. */
test('a11y: the gate fails an unmeasurable gradient backdrop', async () => {
  await setViewport(1280, 900);
  await navigate('/design-system/');
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'color-contrast'),
    'the shipped docs row passes before the defect is painted');
  const painted = await evaluate<boolean>(`(() => {
    const row = document.querySelector('.docs-tree a[aria-current="page"]');
    if (!row) return false;
    row.style.backgroundImage = 'linear-gradient(90deg, rgb(0, 0, 0), rgb(255, 255, 255))';
    row.style.color = 'rgb(128, 128, 128)';
    return true;
  })()`);
  assert.ok(painted, 'the docs tree paints a current row');
  try {
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const contrast = violations.find((violation) => violation.id === 'color-contrast');
    assert.ok(contrast, 'an unmeasurable gradient backdrop reports a color-contrast violation');
    assert.ok(contrast.nodes.some((node) => node.includes('unmeasured')),
      `the undecided row is reported: ${contrast.nodes.join(' | ')}`);
  } finally {
    await evaluate(`document.querySelector('.docs-tree a[aria-current="page"]')?.removeAttribute('style')`);
    await setViewport(1280, 900);
  }
});



/* Canary for pointer-events: none art: text over a separate decorative SVG
   stroke must be measured even when axe passes the sibling art. */
test('a11y: the gate catches text over a pointer-events-none SVG stroke', async () => {
  await setViewport(1280, 900);
  await navigate('/');
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'color-contrast'),
    'the shipped home passes before the defect is painted: ' + JSON.stringify(shipped.violations));
  const painted = await evaluate<boolean>(`(() => {
    const host = document.createElement('div');
    host.id = 'art-overlap-canary';
    host.style.cssText = 'position:fixed;top:0;left:0;width:340px;padding:16px;background:var(--surface-2);z-index:99999';
    host.innerHTML = '<div style="position:relative;height:80px">'
      + '<svg aria-hidden="true" viewBox="0 0 320 80" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;color:var(--color-primary-fg);opacity:0.16">'
      + '<path d="M0 40 H320" fill="none" stroke="currentColor" stroke-width="24" /></svg>'
      + '<p id="art-overlap-canary-text" style="position:relative;margin:0;font:16px/80px sans-serif;color:var(--text-secondary)">Art overlap canary</p>'
      + '</div>';
    for (const node of document.body.children) {
      if (node === host) continue;
      node.dataset.canaryHidden = node.style.visibility;
      node.style.visibility = 'hidden';
    }
    document.body.append(host);
    return Boolean(host.querySelector('#art-overlap-canary-text'));
  })()`);
  assert.ok(painted, 'the canary fixture is painted');
  try {
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const contrast = violations.find((violation) => violation.id === 'color-contrast');
    assert.ok(contrast, 'text over pointer-events-none SVG art reports a color-contrast violation');
    assert.ok(contrast.nodes.some((node) => node.includes('art-overlap-canary-text') && node.includes(':1 < 4.5:1')),
      `the measured overlap is the finding: ${contrast.nodes.join(' | ')}`);
  } finally {
    await evaluate(`(() => { document.querySelector('#art-overlap-canary')?.remove(); for (const node of document.querySelectorAll('[data-canary-hidden]')) { node.style.visibility = node.dataset.canaryHidden || ''; node.removeAttribute('data-canary-hidden'); } })()`);
    await setViewport(1280, 900);
  }
});



/* Canary for unmarked freeform art: an inline SVG without any scene or
   contrast marker must still meet the 3:1 non-text floor. */
test('a11y: the gate catches a low-contrast unmarked SVG illustration', async () => {
  await setViewport(1280, 900);
  await navigate('/');
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'non-text-contrast'),
    'the shipped home illustrations pass before the defect is painted: ' + JSON.stringify(shipped.violations));
  const painted = await evaluate<boolean>(`(() => {
    const host = document.createElement('div');
    host.id = 'unmarked-art-canary';
    host.style.cssText = 'position:fixed;top:0;left:0;width:120px;height:80px;background:var(--surface-2);z-index:99999';
    host.innerHTML = '<svg aria-hidden="true" viewBox="0 0 120 80" style="width:100%;height:100%">'
      + '<rect x="10" y="10" width="100" height="60" fill="var(--surface-1)" /></svg>';
    for (const node of document.body.children) {
      if (node === host) continue;
      node.dataset.canaryHidden = node.style.visibility;
      node.style.visibility = 'hidden';
    }
    document.body.append(host);
    return Boolean(host.querySelector('svg rect'));
  })()`);
  assert.ok(painted, 'the unmarked canary fixture is painted');
  try {
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const nonText = violations.find((violation) => violation.id === 'non-text-contrast');
    assert.ok(nonText, 'an unmarked low-contrast SVG reports a non-text-contrast violation');
    assert.ok(nonText.nodes.some((node) => node.includes('svg-fill')),
      `the painted fill is the finding: ${nonText.nodes.join(' | ')}`);
  } finally {
    await evaluate(`(() => { document.querySelector('#unmarked-art-canary')?.remove(); for (const node of document.querySelectorAll('[data-canary-hidden]')) { node.style.visibility = node.dataset.canaryHidden || ''; node.removeAttribute('data-canary-hidden'); } })()`);
    await setViewport(1280, 900);
  }
});



/* WCAG 2.2 SC 2.5.8: a pointer target is at least 24×24 CSS px. Inline text
   links are exempt by the success criterion itself, so they are skipped. */
test('a11y: every kit control is a 24px pointer target', async () => {
  await setViewport(1280, 900);
  const failures = [];
  for (const route of routes) {
    await navigate(route.path);
    const small = await evaluate<SmallControlProbe[]>(`(() => {
      const inlineLink = (el) => el.tagName === 'A' && getComputedStyle(el).display === 'inline';
      return [...document.querySelectorAll('button, input, summary, [role="button"]')]
        .filter((el) => el.checkVisibility({ visibilityProperty: true }) && !inlineLink(el))
        .map((el) => {
          const box = el.getBoundingClientRect();
          return {
            label: (el.getAttribute('aria-label') || el.textContent.trim() || el.tagName).slice(0, 40),
            w: +box.width.toFixed(1),
            h: +box.height.toFixed(1),
          };
        })
        .filter(({ w, h }) => w < 24 || h < 24);
    })()`);
    if (small.length > 0) failures.push({ route: route.path, small });
  }
  assert.deepEqual(failures, [], 'controls under 24x24');
});
