/* Page contracts: home group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ILLUSTRATION_PROBE } from '../support/illustration.ts';
import type { IllustrationViolation } from '../support/illustration.ts';
import { activePage, baseUrl, errors, evaluate, navigate, registerPagesHarness, setViewport, waitFor } from '../support/pages-harness.ts';
import type { HomeProbe } from '../support/pages-harness.ts';

registerPagesHarness();


/* Island SVG ids are data-derived, never generated per render: a generated id
   differs between the whole-page server tree and the island client root, and
   React cannot flag a duplicate id collision between roots. Every url(#id)
   or aria-describedby reference must resolve to exactly one element. */
test('hydration ids: home and batch carry no duplicate or unresolved svg references', async () => {
  for (const pathName of ['/', '/batch/']) {
    await navigate(pathName);
    await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
    const probe = await evaluate<{ duplicates: string[]; unresolved: string[]; refs: number }>(`(() => {
      const ids = [...document.querySelectorAll('[id]')].map((node) => node.id).filter(Boolean);
      const counts = new Map();
      for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
      const refs = new Set();
      const urlOf = (value) => { const m = /^url\\(#(.+)\\)$/.exec(value ?? ''); return m ? m[1] : null; };
      for (const node of document.querySelectorAll('[marker-end], [marker-start], [fill]')) {
        for (const attr of ['marker-end', 'marker-start', 'fill']) {
          const ref = urlOf(node.getAttribute(attr));
          if (ref) refs.add(ref);
        }
      }
      for (const node of document.querySelectorAll('[aria-describedby]')) {
        for (const ref of (node.getAttribute('aria-describedby') ?? '').split(/\\s+/)) if (ref) refs.add(ref);
      }
      return {
        duplicates: [...counts].filter(([, c]) => c > 1).map(([id]) => id),
        unresolved: [...refs].filter((ref) => counts.get(ref) !== 1),
        refs: refs.size,
      };
    })()`);
    assert.ok(probe.refs > 0, `${pathName}: probe found no svg references`);
    assert.deepEqual(probe.duplicates, [], `${pathName}: duplicate element ids`);
    assert.deepEqual(probe.unresolved, [], `${pathName}: unresolved svg references`);
    assert.deepEqual(errors, [], `${pathName}: hydration must be error-free`);
  }
});



/* First paint is a user-facing frame: the mark must already be its intended
   size. An unstyled paint draws the attribute-less SVG at 100% of its box,
   which is the full-screen splash logo this guards. */
test('routes: the brand mark is never painted oversized', async () => {
  for (const pathName of ['/', '/surface/', '/design-system/', '/design-system/components/', '/design-system/reference/']) {
    const target = activePage();
    const init = await target.addInitScript({
      content: `window.__markWidths = [];
        (function sample() {
          const mark = document.querySelector('.brand .brand-mark');
          if (mark) window.__markWidths.push(Math.round(mark.getBoundingClientRect().width));
          if (window.__markWidths.length < 90) requestAnimationFrame(sample);
        })();`,
    });
    await target.goto(baseUrl + pathName, { waitUntil: 'load' });
    await waitFor(() => evaluate('(window.__markWidths || []).length >= 60'), 5000, 'first-paint samples');
    await init.dispose();
    const widths = await evaluate<number[]>('window.__markWidths');
    assert.ok(widths.length >= 60, `${pathName}: sampled ${widths.length} frames`);
    const widest = Math.max(...widths);
    assert.ok(widest <= 40, `${pathName}: brand mark painted ${widest}px wide; styles must precede first paint`);
  }
});



test('home: the mark-orbit island hydrates under the human story', async () => {
  await setViewport(1440, 900);
  await navigate('/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  const page = await evaluate<HomeProbe>(`({
    title: document.title,
    h1: document.querySelector('main h1')?.textContent,
    links: document.querySelectorAll('main a[href]').length,
    width: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  })`);
  assert.match(page.title, /Merlin/);
  assert.equal(page.h1, 'Make something worth showing.');
  assert.ok(page.links > 0, 'the page offers a next step');
  assert.ok(page.width <= page.viewport + 1, 'the page fits the desktop viewport');
  assert.deepEqual(errors, []);

  const sections = await evaluate<string[]>(
    `[...document.querySelectorAll('main .page-hero[id], main .page-section[id]')].map((node) => node.id)`
  );
  for (const id of ['top', 'usecases', 'diagrams', 'live']) {
    assert.ok(sections.includes(id), `the home has section ${id}`);
  }
  const diagram = await evaluate<{ figure: string | null; legend: boolean; structure: boolean }>(`({
    figure: document.querySelector('#diagrams [data-diagram-figure]')?.getAttribute('data-diagram-figure') ?? null,
    legend: Boolean(document.querySelector('#diagrams [data-diagram-legend]')),
    structure: Boolean(document.querySelector('#diagrams [data-diagram-structure]')),
  })`);
  assert.equal(diagram.figure, 'home-diagrams', 'the home renders its compiled diagram proof');
  assert.ok(diagram.legend, 'the diagram derives a key');
  assert.ok(diagram.structure, 'the diagram carries a text equivalent');
  const islands = await evaluate<string[]>(
    `[...document.querySelectorAll('[data-island]')].map((node) => node.dataset.island ?? '')`
  );
  assert.ok(islands.includes('mark-orbit'), 'the home mounts the mark-orbit island');
  assert.ok(islands.includes('use-cases'), 'the home mounts the live use cases');
  assert.ok(islands.includes('live-story'), 'the home mounts the live page story island');
  assert.ok(await evaluate<number>(`document.querySelectorAll('#source use[href^="#merlin-mark-"]').length`) >= 8, 'the hero renders the composed brand mark');

  await setViewport(390, 844);
  await navigate('/');
  const phone = await evaluate<HomeProbe>(`({
    title: document.title,
    h1: document.querySelector('main h1')?.textContent,
    links: document.querySelectorAll('main a[href]').length,
    width: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  })`);
  assert.equal(phone.h1, page.h1, 'the same heading is available on a phone');
  assert.ok(phone.width <= phone.viewport + 1, 'the page fits the phone viewport');
  assert.deepEqual(errors, []);
});



test('home: the hero conjures the mark with real tokens and kit parts in orbit', async () => {
  await setViewport(1440, 900);
  await navigate('/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  const sourceText = await evaluate<string>(`document.querySelector('#source')?.textContent ?? ''`);
  for (const label of ['Button', 'Card', 'Badge', 'Input']) {
    assert.ok(sourceText.includes(label), `the orbit shows the real kit part "${label}"`);
  }
  assert.ok(sourceText.includes('Aa'), 'the orbit shows a live type specimen');
  assert.ok(await evaluate(`Boolean(document.querySelector('#source [data-art][role="img"]'))`), 'the hero art names itself as one image');
  assert.ok(await evaluate(`Boolean(document.querySelector('#source use[href="#merlin-mark-m"]'))`), 'the mark sits at the centre');
  assert.ok(await evaluate<number>(`document.querySelectorAll('#source [data-art-part]').length`) >= 8, 'the scene declares its orbiting parts');
  assert.equal(await evaluate<number>(`document.querySelectorAll('#source [data-art-occluder]').length`), 1, 'the scene declares the mark as its occluder');
  assert.ok(await evaluate<number>(`document.querySelectorAll('#source [data-component="Badge"]').length`) >= 4, 'the components are the real badge recipe');
  assert.equal(await evaluate<number>(`document.querySelectorAll('#top pre, #top [data-component="CodeBlock"]').length`), 0, 'the hero shows no code');
  assert.equal(await evaluate<number>(`document.querySelectorAll('#source [role="tablist"]').length`), 0, 'the hero is not a tabbed mock');
  assert.equal(await evaluate<number>(`document.querySelectorAll('#top a[href="/design-system/reference/"]').length`), 0, 'the hero carries no secondary reference link');
  assert.deepEqual(errors, []);
});



test('home: the live story fits its section and keeps story order at every width', async () => {
  type Box = { left: number; right: number; top: number; bottom: number };
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/');
    const probe = await evaluate<{
      pageOverflow: number;
      sectionOverflow: number;
      section: Box;
      scene: Box;
      stacked: boolean;
      parts: Record<string, Box | undefined>;
    } | null>(`(() => {
      const section = document.querySelector('#live');
      const scene = section?.querySelector('[data-art][role="img"]');
      if (!section || !scene) return null;
      const box = (el) => {
        const rect = el.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      };
      const track = scene.querySelector('[data-illustration-track]');
      return {
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
        sectionOverflow: section.scrollWidth - section.clientWidth,
        section: box(section),
        scene: box(scene),
        stacked: track ? getComputedStyle(track).flexDirection === 'column' : false,
        parts: Object.fromEntries([...scene.querySelectorAll('[data-art-part]')].map((el) => {
          const rect = el.getBoundingClientRect();
          return [el.getAttribute('data-art-part'), { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }];
        })),
      };
    })()`);
    assert.ok(probe, `@${width}: the live section renders its story scene`);
    assert.ok(probe.pageOverflow <= 1, `@${width}: the live story adds no page overflow`);
    assert.ok(probe.sectionOverflow <= 1, `@${width}: the live story fits its column`);
    assert.ok(probe.scene.left >= probe.section.left - 1 && probe.scene.right <= probe.section.right + 1,
      `@${width}: the story scene stays in its section`);
    const agent = probe.parts['agent'];
    const handoff = probe.parts['handoff'];
    const experience = probe.parts['experience'];
    assert.ok(agent && handoff && experience, `@${width}: the story renders agent, handoff, and experience`);
    if (probe.stacked) {
      assert.ok(agent.bottom <= experience.top + 1, `@${width}: the agent stacks before the experience`);
      assert.ok(experience.bottom <= handoff.top + 1, `@${width}: the retired handoff follows the active route`);
    } else {
      assert.ok(agent.right <= handoff.left + 1, `@${width}: desktop reads agent before handoff`);
      assert.ok(handoff.right <= experience.left + 1, `@${width}: desktop reads handoff before experience`);
    }
  }
  assert.deepEqual(errors, []);
});



test('home: the bypass paints one accessible accent ink', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/');
    const probe = await evaluate<{
      stacked: boolean;
      route: string;
      drop: string;
      arrow: string;
      hasCasing: boolean;
      arrowBox: { top: number; width: number; height: number };
      endBottom: number;
      accent: string;
      accentFg: string;
      anchors: string[];
    }>(`(() => {
      const bypass = document.querySelector('#live [data-art-link-bypass]');
      const route = bypass?.querySelector('[data-art-bypass-paint="route"]');
      if (!bypass || !route) throw new Error('bypass route missing');
      const track = document.querySelector('#live [data-illustration-track]');
      const stacked = track ? getComputedStyle(track).flexDirection === 'column' : false;
      const routeColor = () => {
        if (stacked) return getComputedStyle(route).borderLeftColor;
        const bar = route.querySelector('[data-art-drop="bar"]');
        if (!bar) throw new Error('bypass bar missing');
        return getComputedStyle(bar).backgroundColor;
      };
      const dropColor = () => {
        if (stacked) return getComputedStyle(route).borderLeftColor;
        const drop = route.querySelector('[data-art-drop="start"]');
        if (!drop) throw new Error('bypass drop missing');
        return getComputedStyle(drop).borderLeftColor;
      };
      const arrow = route.querySelector('[data-art-bypass-arrow]');
      if (!arrow) throw new Error('bypass arrow missing');
      const arrowBox = arrow.getBoundingClientRect();
      const endBottom = stacked ? route.getBoundingClientRect().bottom : (() => {
        const end = route.querySelector('[data-art-drop="end"]');
        if (!end) throw new Error('bypass end missing');
        return end.getBoundingClientRect().bottom;
      })();
      const token = (name) => {
        const probe = document.createElement('span');
        probe.style.color = 'var(' + name + ')';
        document.body.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      };
      const anchors = stacked ? [] : [...document.querySelectorAll('#live [data-art-bypass-anchor]')].flatMap((part) => {
        const nodes = [part, part.querySelector('[data-art-paint]')].filter(Boolean);
        return nodes.map((node) => {
          const pseudo = getComputedStyle(node, '::before');
          return pseudo.content === 'none' || pseudo.display === 'none' ? '' : pseudo.backgroundColor;
        }).filter(Boolean);
      });
      return {
        stacked,
        route: routeColor(),
        drop: dropColor(),
        arrow: getComputedStyle(arrow).backgroundColor,
        hasCasing: Boolean(bypass.querySelector('[data-art-bypass-paint="casing"]')),
        arrowBox: { top: arrowBox.top, width: arrowBox.width, height: arrowBox.height },
        endBottom,
        accent: token('--art-ink-accent'),
        accentFg: token('--color-accent-fg'),
        anchors,
      };
    })()`);
    assert.equal(probe.hasCasing, false, `@${width}: the bypass has no casing layer`);
    assert.equal(probe.accent, probe.accentFg, `@${width}: the bypass ink is the accent ink`);
    assert.equal(probe.route, probe.accent, `@${width}: the bypass route paints the accent ink`);
    assert.equal(probe.drop, probe.accent, `@${width}: the bypass drop paints the accent ink`);
    assert.equal(probe.arrow, probe.accent, `@${width}: the bypass arrow paints the accent ink`);
    for (const anchor of probe.anchors) {
      assert.equal(anchor, probe.accent, `@${width}: the bypass anchor bridge paints the accent ink`);
    }
    assert.ok(Math.abs(probe.endBottom - probe.arrowBox.top) <= 0.5,
      `@${width}: the bypass route stops at the arrowhead base`);
    const geometry = await evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.deepEqual(geometry.filter((entry) => entry.rule === 'illustration.balance' || entry.rule === 'illustration.link'), [],
      `@${width}: bypass stays centred, continuous, and single-ink`);
  }
  assert.deepEqual(errors, []);
});



test('home: the illustration describes the bypassed handoff', async () => {
  await setViewport(1440, 900);
  await navigate('/');
  const label = await evaluate<string | null>(`document.querySelector('#live [role="img"]')?.getAttribute('aria-label') ?? null`);
  assert.equal(label, 'Your agent builds a working experience directly, bypassing the Markdown, PowerPoint, or Figma mockup handoff.');
  assert.deepEqual(errors, []);
});



test('home: the docs example shows distinct abstract motifs inside the preview', async () => {
  type Probe = {
    present: boolean;
    kind: 'diagram' | 'code' | '';
    id: string;
    inert: boolean;
    fits: boolean;
    scrolls: boolean;
    copy: string;
    presentation: string | null;
    drawingText: number;
    structure: string;
    height: number;
    width: number;
    center: number;
    top: number;
    cardHeight: number;
    sideBySide: boolean;
    stacked: boolean;
    unframed: boolean;
    noCast: boolean;
    groupFrames: number;
    codeChrome: number;
    codeFocusable: number;
    codeNeutral: boolean;
    codeText: string;
    codeFrame: {
      top: string;
      right: string;
      bottom: string;
      left: string;
      background: string;
      shadow: string;
      rail: boolean;
    } | null;
    codeLineNumbers: Array<{ label: string; content: string; visible: boolean }>;
  };
  for (const [viewportWidth, viewportHeight] of [[1440, 900], [390, 844]] as const) {
    await setViewport(viewportWidth, viewportHeight);
    await navigate('/');
    await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
    const count = await evaluate<number>(`document.querySelectorAll('.home-docs__nav-item').length`);
    const probes: Probe[] = [];
    for (let step = 0; step < count; step += 1) {
      if (step > 0) {
        await evaluate(`[...document.querySelectorAll('.home-docs__nav-item')][${step}].click()`);
        await waitFor(() => evaluate<boolean>(`(() => {
          const current = [...document.querySelectorAll('.home-docs__nav-item')]
            .findIndex((item) => item.getAttribute('aria-current') === 'page') === ${step};
          const page = document.querySelectorAll('.home-docs__page')[${step}];
          const line = page?.querySelector('[data-code-line]');
          const glyphs = page ? [...page.querySelectorAll('[data-code-token]')] : [];
          return current && Boolean(page) && getComputedStyle(page).visibility === 'visible'
            && (!line || getComputedStyle(line).visibility === 'visible')
            && glyphs.every((glyph) => getComputedStyle(glyph).visibility === 'visible');
        })()`), 3000, `docs page ${step} active`);
      }
      const probe = await evaluate<Probe>(`(() => {
        const example = document.querySelector('[data-example="docs"]');
        const page = example?.querySelector('.home-docs__page:not([aria-hidden="true"])');
        const diagram = page?.querySelector('[data-diagram-figure]');
        const code = page?.querySelector('[data-code-block]');
        const figure = page?.querySelector('.home-docs__figure');
        if (!example || !page || !figure || (!diagram && !code)) {
          return { present: false, kind: '', id: '', inert: false, fits: false, scrolls: false, copy: '',
            presentation: null, drawingText: 0, structure: '', height: 0, width: 0, center: 0, top: 0,
            cardHeight: 0, sideBySide: false, stacked: false, unframed: false, noCast: false,
            groupFrames: 0, codeChrome: 0, codeFocusable: 0, codeNeutral: false, codeText: '',
            codeFrame: null, codeLineNumbers: [] };
        }
        const sheet = example.querySelector('.home-docs__sheet')?.getBoundingClientRect();
        const prose = page.querySelector('.home-docs__prose')?.getBoundingClientRect();
        const frame = diagram ?? code;
        const box = frame?.getBoundingClientRect();
        const motif = diagram
          ? diagram.querySelector('[data-diagram-canvas]')?.getBoundingClientRect() ?? box
          : box ?? { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
        const rootStyle = code ? getComputedStyle(code) : null;
        const tokens = code ? [...code.querySelectorAll('[data-code-token]')].map((token) => {
          const cs = getComputedStyle(token);
          return {
            visible: cs.visibility !== 'hidden' && cs.display !== 'none',
            background: cs.backgroundColor,
            color: cs.color,
          };
        }) : [];
        const neutral = tokens.length > 0 && tokens.every((token) =>
          token.visible && token.background === 'rgba(0, 0, 0, 0)' && token.color === rootStyle?.color);
        const textNodes = code ? [...code.querySelectorAll('[data-code-text]')] : [];
        const codeFrame = code && rootStyle ? {
          top: rootStyle.borderTopWidth,
          right: rootStyle.borderRightWidth,
          bottom: rootStyle.borderBottomWidth,
          left: rootStyle.borderLeftWidth,
          background: rootStyle.backgroundColor,
          shadow: rootStyle.boxShadow,
          rail: textNodes.length > 0 && textNodes.every((node) => parseFloat(getComputedStyle(node).borderInlineStartWidth) > 0),
        } : null;
        const lineNodes = code ? [...code.querySelectorAll('[data-code-line]')] : [];
        const lineNumbers = lineNodes.map((line) => {
          const pseudo = getComputedStyle(line, '::before');
          return {
            label: line.getAttribute('data-line') ?? '',
            content: pseudo.content,
            visible: pseudo.visibility !== 'hidden' && pseudo.display !== 'none',
          };
        });
        const shapes = diagram ? [...diagram.querySelectorAll('[data-diagram-node] [data-component="Shape"]')] : [];
        const panels = diagram ? [...diagram.querySelectorAll('[data-diagram-node] [data-surface]')] : [];
        const canvas = diagram?.querySelector('[data-component="Diagram"] [role="group"]');
        const canvasStyle = canvas ? getComputedStyle(canvas) : null;
        const unframed = code
          ? Boolean(rootStyle) && rootStyle.borderTopWidth === '0px'
            && rootStyle.backgroundColor === 'rgba(0, 0, 0, 0)' && rootStyle.boxShadow === 'none'
          : Boolean(canvasStyle) && canvasStyle.outlineStyle === 'none'
            && canvasStyle.backgroundColor === 'rgba(0, 0, 0, 0)';
        const noCast = diagram
          ? shapes.every((shape) => getComputedStyle(shape).filter === 'none')
            && panels.every((panel) => getComputedStyle(panel).boxShadow === 'none')
          : Boolean(rootStyle) && rootStyle.boxShadow === 'none';
        return {
          present: true,
          kind: diagram ? 'diagram' : 'code',
          id: figure.getAttribute('data-docs-motif') ?? '',
          inert: figure.hasAttribute('inert'),
          fits: Boolean(sheet) && box.width > 0 && box.height > 0
            && box.left >= sheet.left - 1 && box.right <= sheet.right + 1
            && box.top >= sheet.top - 1 && box.bottom <= sheet.bottom + 1,
          scrolls: Boolean(frame) && frame.scrollWidth > frame.clientWidth + 1,
          copy: page.textContent ?? '',
          presentation: diagram
            ? diagram.getAttribute('data-diagram-presentation')
            : code?.getAttribute('data-code-presentation') ?? null,
          drawingText: diagram
            ? diagram.querySelectorAll('[data-diagram-text], [data-diagram-edge-label], [data-diagram-stop], [data-diagram-legend]').length
            : 0,
          structure: diagram?.querySelector('[data-diagram-structure]')?.textContent ?? '',
          height: motif.height,
          width: motif.width,
          center: motif.left + motif.width / 2,
          top: motif.top,
          cardHeight: example.getBoundingClientRect().height,
          sideBySide: Boolean(prose) && box.left >= prose.right - 1,
          stacked: Boolean(prose) && box.top >= prose.bottom - 1,
          unframed,
          noCast,
          groupFrames: diagram?.querySelectorAll('svg [data-diagram-group]').length ?? 0,
          codeChrome: code
            ? code.querySelectorAll('[data-code-action], [data-code-status], [data-type-part="meta"]').length
            : 0,
          codeFocusable: code
            ? code.querySelectorAll('a, button, input, select, textarea, [tabindex]').length
            : 0,
          codeNeutral: neutral,
          codeText: code?.textContent ?? '',
          codeFrame,
          codeLineNumbers: lineNumbers,
        };
      })()`);
      const label = `${viewportWidth}: docs page ${step + 1}`;
      assert.equal(probe.present, true, `${label} shows a compiled motif`);
      assert.ok(probe.id.length > 0, `${label}: the motif names its page`);
      assert.equal(probe.inert, true, `${label}: the illustrative motif stays out of the focus order`);
      assert.equal(probe.fits, true, `${label}: the motif stays inside the docs sheet`);
      assert.equal(probe.scrolls, false, `${label}: the motif column does not hide the drawing`);
      assert.match(probe.copy, /lorem|ipsum|dolor|amet|elit/i, `${label}: the docs example copy is abstract`);
      assert.equal(probe.presentation, 'abstract', `${label}: the motif uses abstract presentation`);
      assert.equal(probe.noCast, true, `${label}: the abstract motif casts no shadow`);
      assert.equal(probe.groupFrames, 0, `${label}: the abstract motif paints no group frame`);
      assert.ok(probe.height <= 140 && probe.width <= 80,
        `${label}: the abstract motif stays small (${probe.width.toFixed(1)}x${probe.height.toFixed(1)})`);
      if (probe.kind === 'diagram') {
        assert.equal(probe.unframed, true, `${label}: the abstract drawing paints no own frame`);
        assert.ok(probe.drawingText === 0, `${label}: the abstract drawing paints no labels or key`);
        assert.match(probe.structure, /Lorem ipsum/, `${label}: the abstract drawing keeps its text equivalent`);
      } else {
        assert.equal(probe.codeChrome, 0, `${label}: the abstract code block paints no header, actions, or status`);
        assert.equal(probe.codeFocusable, 0, `${label}: the abstract code block has no focusable control`);
        assert.equal(probe.codeNeutral, true, `${label}: the abstract code block paints one neutral ink with no bars`);
        const frame = probe.codeFrame;
        assert.ok(frame, `${label}: the abstract code block reports its frame`);
        assert.ok(parseFloat(frame.top) > 0, `${label}: the code block paints a top rule`);
        assert.equal(frame.right, '0px', `${label}: the code block paints no right edge`);
        assert.equal(frame.bottom, '0px', `${label}: the code block paints no bottom edge`);
        assert.equal(frame.left, '0px', `${label}: the code block paints no outer left edge`);
        assert.equal(frame.background, 'rgba(0, 0, 0, 0)', `${label}: the code block paints no surface`);
        assert.equal(frame.shadow, 'none', `${label}: the code block casts no shadow`);
        assert.equal(frame.rail, true, `${label}: the code block paints its gutter rail`);
        assert.match(probe.codeText, /lorem|ipsum/i, `${label}: the code block paints placeholder code`);
        assert.match(probe.codeText, /[{}]/, `${label}: the code block paints curly braces`);
        assert.ok(probe.codeLineNumbers.length >= 8, `${label}: line numbers stay visible`);
        for (const [index, number] of probe.codeLineNumbers.entries()) {
          assert.equal(number.label, String(index + 1), `${label}: line number index`);
          assert.equal(number.visible, true, `${label}: line number ${index + 1} paints`);
          assert.match(number.content, new RegExp(String(index + 1)), `${label}: line number ${index + 1} text`);
        }
      }
      if (viewportWidth === 1440) {
        assert.equal(probe.sideBySide, true, `${label}: the figure sits beside the article prose`);
        assert.ok(probe.cardHeight <= 0.7 * viewportHeight, `docs card no longer sets the row height (${probe.cardHeight.toFixed(0)}px)`);
      } else {
        assert.equal(probe.stacked, true, `${label}: the figure stacks after the article prose`);
      }
      probes.push(probe);
    }
    assert.equal(probes.filter((probe) => probe.kind === 'code').length, 2, `${viewportWidth}: two pages show code blocks`);
    const codeText = probes.filter((probe) => probe.kind === 'code').map((probe) => probe.codeText).join('\n');
    for (const word of ['if', 'for', 'switch', 'while']) {
      assert.match(codeText, new RegExp(`\\b${word}\\b`), `${viewportWidth}: abstract code shows generic control keyword ${word}`);
    }
    assert.equal(probes.filter((probe) => probe.kind === 'diagram').length, 2, `${viewportWidth}: two pages show diagrams`);
    const ids = probes.map((probe) => probe.id);
    assert.equal(new Set(ids).size, count, `${viewportWidth}: every docs page shows its own motif (${ids.join(', ')})`);
    const genres = probes.map((probe) => `${probe.width.toFixed(1)}x${probe.height.toFixed(1)}`);
    assert.equal(new Set(genres).size, count, `${viewportWidth}: every docs motif has its own geometry (${genres.join(', ')})`);
    const centers = probes.map((probe) => probe.center);
    const tops = probes.map((probe) => probe.top);
    assert.ok(Math.max(...centers) - Math.min(...centers) <= 0.5,
      `${viewportWidth}: every docs motif shares one inline centre (${centers.map((c) => c.toFixed(2)).join('/')})`);
    assert.ok(Math.max(...tops) - Math.min(...tops) <= 0.5,
      `${viewportWidth}: every docs motif shares one top edge (${tops.map((t) => t.toFixed(2)).join('/')})`);
  }
  assert.deepEqual(errors, []);
});



test('home: the docs example pages its article from the TOC and keeps search inert', async () => {
  await setViewport(1440, 900);
  await navigate('/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  const shell = await evaluate<{
    brand: boolean;
    searchTag: string | null;
    searchHidden: boolean;
    searchText: string;
    searchParts: number;
    buttons: Array<{ text: string; type: string; tabIndex: number; current: string | null }>;
    current: string | null;
    title: string;
    height: number;
  }>(`(() => {
    const example = document.querySelector('[data-example="docs"]');
    const page = example?.querySelector('.home-docs__page:not([aria-hidden="true"])');
    const search = example?.querySelector('.home-docs__search');
    return {
      brand: Boolean(example?.querySelector('.home-docs__brand .icon')),
      searchTag: search?.tagName ?? null,
      searchHidden: search?.getAttribute('aria-hidden') === 'true',
      searchText: search?.textContent?.trim() ?? '',
      searchParts: search?.querySelectorAll('input, kbd, button, a').length ?? 0,
      buttons: [...(example?.querySelectorAll('.home-docs__nav-item') ?? [])].map((item) => ({
        text: item.textContent?.trim() ?? '',
        type: item.getAttribute('type') ?? '',
        tabIndex: item.tabIndex,
        current: item.getAttribute('aria-current'),
      })),
      current: example?.querySelector('.home-docs__nav-item[aria-current="page"]')?.textContent?.trim() ?? null,
      title: page?.querySelector('.home-docs__title')?.textContent?.trim() ?? '',
      height: example?.querySelector('.home-docs__sheet')?.getBoundingClientRect().height ?? 0,
    };
  })()`);
  assert.equal(shell.brand, true, 'the docs brand shows an icon');
  assert.equal(shell.searchTag, 'SPAN', 'the search mark is a plain span, not a field');
  assert.equal(shell.searchHidden, true, 'the search mark stays out of the accessibility tree');
  assert.equal(shell.searchText, '', 'the search mark carries no text');
  assert.equal(shell.searchParts, 0, 'the search mark holds no input, shortcut, or control');
  assert.equal(shell.buttons.length, 4, 'the TOC lists four pages');
  assert.deepEqual(
    shell.buttons.map((b) => [b.text, b.type, b.tabIndex]),
    [['Ipsum dolor', 'button', 0], ['Sit amet', 'button', 0], ['Consectetur', 'button', 0], ['Adipiscing', 'button', 0]],
    'each TOC entry is a keyboard-reachable button',
  );
  assert.equal(shell.current, 'Ipsum dolor', 'the first TOC entry is current');
  const titles = [shell.title];
  const heights = [shell.height];
  for (let step = 1; step < shell.buttons.length; step += 1) {
    const label = shell.buttons[step]?.text ?? '';
    await evaluate(`[...document.querySelectorAll('.home-docs__nav-item')][${step}].click()`);
    const next = await waitFor(async () => {
      const state = await evaluate<{ current: string | null; title: string; height: number }>(`(() => {
        const example = document.querySelector('[data-example="docs"]');
        const page = example?.querySelector('.home-docs__page:not([aria-hidden="true"])');
        return {
          current: example?.querySelector('.home-docs__nav-item[aria-current="page"]')?.textContent?.trim() ?? null,
          title: page?.querySelector('.home-docs__title')?.textContent?.trim() ?? '',
          height: example?.querySelector('.home-docs__sheet')?.getBoundingClientRect().height ?? 0,
        };
      })()`);
      return state.current === label ? state : null;
    }, 3000, `TOC selects ${label}`);
    assert.equal(next.current, label, `the active TOC entry follows the click to ${label}`);
    assert.notEqual(next.title, titles.at(-1), `the article title changes on ${label}`);
    titles.push(next.title);
    heights.push(next.height);
  }
  await evaluate(`[...document.querySelectorAll('.home-docs__nav-item')].at(-1).focus()`);
  await activePage().keyboard.press('Enter');
  const returned = await waitFor(async () => {
    const state = await evaluate<{ current: string | null; title: string }>(`(() => {
      const example = document.querySelector('[data-example="docs"]');
      const page = example?.querySelector('.home-docs__page:not([aria-hidden="true"])');
      return {
        current: example?.querySelector('.home-docs__nav-item[aria-current="page"]')?.textContent?.trim() ?? null,
        title: page?.querySelector('.home-docs__title')?.textContent?.trim() ?? '',
      };
    })()`);
    return state.current === 'Adipiscing' ? state : null;
  }, 3000, 'keyboard activation of the last TOC entry');
  assert.equal(returned.title, titles.at(-1), 'the last page stays shown after keyboard activation');
  assert.equal(Math.max(...heights) - Math.min(...heights), 0,
    `page switching keeps the sheet height exactly stable (${heights.map((h) => h.toFixed(2)).join('/')}px)`);
  await setViewport(390, 844);
  await navigate('/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  const mobile = await evaluate<{
    overflow: boolean;
    activeBefore: string | null;
    buttons: number;
    height: number;
  }>(`(() => {
    const example = document.querySelector('[data-example="docs"]');
    const sheet = example?.querySelector('.home-docs__sheet');
    return {
      overflow: Boolean(sheet && sheet.scrollWidth > sheet.clientWidth + 1),
      activeBefore: example?.querySelector('.home-docs__nav-item[aria-current="page"]')?.textContent?.trim() ?? null,
      buttons: example?.querySelectorAll('.home-docs__nav-item').length ?? 0,
      height: sheet?.getBoundingClientRect().height ?? 0,
    };
  })()`);
  assert.equal(mobile.buttons, 4, 'mobile keeps every TOC entry');
  assert.equal(mobile.overflow, false, 'mobile docs sheet has no horizontal overflow');
  const mobileHeights = [mobile.height];
  const mobileIds = [await evaluate<string>(`document.querySelector('.home-docs__page:not([aria-hidden="true"]) .home-docs__figure')?.getAttribute('data-docs-motif') ?? ''`)];
  const mobileTitles = [await evaluate<string>(`document.querySelector('.home-docs__page:not([aria-hidden="true"]) .home-docs__title')?.textContent?.trim() ?? ''`)];
  for (let step = 1; step < mobile.buttons; step += 1) {
    const label = shell.buttons[step]?.text ?? '';
    await evaluate(`[...document.querySelectorAll('.home-docs__nav-item')][${step}].click()`);
    const next = await waitFor(async () => {
      const state = await evaluate<{ current: string | null; title: string; height: number; diagram: string }>(`(() => {
        const example = document.querySelector('[data-example="docs"]');
        const page = example?.querySelector('.home-docs__page:not([aria-hidden="true"])');
        return {
          current: example?.querySelector('.home-docs__nav-item[aria-current="page"]')?.textContent?.trim() ?? null,
          title: page?.querySelector('.home-docs__title')?.textContent?.trim() ?? '',
          height: example?.querySelector('.home-docs__sheet')?.getBoundingClientRect().height ?? 0,
          diagram: page?.querySelector('.home-docs__figure')?.getAttribute('data-docs-motif') ?? '',
        };
      })()`);
      return state.current === label ? state : null;
    }, 3000, `mobile TOC selects ${label}`);
    assert.notEqual(next.title, mobileTitles.at(-1), `mobile article title changes on ${label}`);
    mobileTitles.push(next.title);
    mobileHeights.push(next.height);
    mobileIds.push(next.diagram);
  }
  assert.notEqual(mobileTitles[2], titles[0], 'mobile selects another docs page');
  assert.equal(new Set(mobileIds).size, 4, `mobile shows a distinct diagram per page (${mobileIds.join(', ')})`);
  assert.equal(Math.max(...mobileHeights) - Math.min(...mobileHeights), 0,
    `mobile page switching keeps the sheet height exactly stable (${mobileHeights.map((h) => h.toFixed(2)).join('/')}px)`);
  assert.deepEqual(errors, []);
});



test('home: the use-case deck and prototype respond to their controls', async () => {
  await setViewport(1440, 900);
  await navigate('/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  const deckSlide = `document.querySelector('[data-example="deck"] .home-deck__panel:not([aria-hidden="true"])')`;
  const deckCounter = `document.querySelector('[data-example="deck"] .home-deck__controls [data-component="Badge"]')`;
  const prototypeCard = `document.querySelector('[data-example="prototype"]')`;

  const firstSlide = await evaluate<string>(`${deckSlide}.textContent ?? ''`);
  await evaluate(`document.querySelector('[aria-label="Next slide"]').click()`);
  await waitFor(async () => {
    const text = await evaluate<string>(`${deckSlide}.textContent ?? ''`);
    return text !== firstSlide ? text : null;
  }, 3000, 'deck next slide');
  const counter = await evaluate<string>(`${deckCounter}.textContent ?? ''`);
  assert.match(counter, /2 \/ 3/, 'the deck counter follows the slide');

  const initial = await evaluate<{ boardHidden: boolean; detailHidden: boolean; rows: number; height: number; tiles: number[] }>(`(() => {
    const card = ${prototypeCard};
    return {
      boardHidden: card?.querySelector('.home-prototype__screen[aria-label="Board screen"]')?.getAttribute('aria-hidden') === 'true',
      detailHidden: card?.querySelector('.home-prototype__screen[aria-label="Detail screen"]')?.getAttribute('aria-hidden') === 'true',
      rows: card?.querySelectorAll('.home-prototype__task').length ?? 0,
      height: card?.getBoundingClientRect().height ?? 0,
      tiles: ['docs', 'deck', 'prototype'].map((kind) => document.querySelector(\`[data-example="\${kind}"]\`)?.getBoundingClientRect().height ?? 0),
    };
  })()`);
  assert.equal(initial.boardHidden, false, 'the prototype starts on the board');
  assert.equal(initial.detailHidden, true, 'the detail screen starts hidden');
  assert.equal(initial.rows, 3, 'the board lists every task');
  assert.ok(Math.max(...initial.tiles) - Math.min(...initial.tiles) < 1, 'the use-case tiles share one size');

  await evaluate(`[...document.querySelectorAll('[data-example="prototype"] .home-prototype__task')].find((b) => b.textContent?.includes('Sit amet consectetur')).click()`);
  const opened = await waitFor(async () => {
    const state = await evaluate<{ hidden: boolean; title: string; copy: string; focused: boolean; frameHeight: number }>(`(() => {
      const card = ${prototypeCard};
      const detail = card?.querySelector('.home-prototype__screen[aria-label="Detail screen"]');
      return {
        hidden: detail?.getAttribute('aria-hidden') === 'true',
        title: detail?.querySelector('.home-prototype__detail-title')?.textContent?.trim() ?? '',
        copy: detail?.querySelector('.home-prototype__detail-copy')?.textContent?.trim() ?? '',
        focused: document.activeElement?.classList.contains('home-prototype__back') ?? false,
        frameHeight: detail?.querySelector('.home-prototype__frame')?.getBoundingClientRect().height ?? 0,
      };
    })()`);
    return state.hidden === false && state.title === 'Sit amet consectetur' && state.focused ? state : null;
  }, 3000, 'prototype opens the selected task');
  assert.ok(opened.copy.length > 0, 'detail carries its copy');

  await evaluate(`document.querySelector('[data-example="prototype"] .home-prototype__toggle').click()`);
  await waitFor(async () => {
    const pressed = await evaluate<boolean>(`document.querySelector('[data-example="prototype"] .home-prototype__toggle')?.getAttribute('aria-pressed') === 'true'`);
    return pressed ? true : null;
  }, 3000, 'prototype toggles the task state');
  const toggleLabel = await evaluate<string>(`document.querySelector('[data-example="prototype"] .home-prototype__toggle')?.textContent?.trim() ?? ''`);
  assert.equal(toggleLabel, 'Amet consectetur', 'the toggle reflects the new state');
  const toggled = await evaluate<{ tileHeight: number; frameHeight: number }>(`(() => {
    const card = ${prototypeCard};
    const detail = card?.querySelector('.home-prototype__screen[aria-label="Detail screen"]');
    return {
      tileHeight: card?.getBoundingClientRect().height ?? 0,
      frameHeight: detail?.querySelector('.home-prototype__frame')?.getBoundingClientRect().height ?? 0,
    };
  })()`);
  assert.ok(Math.abs(toggled.tileHeight - initial.height) < 1, 'toggling keeps the tile height stable');
  assert.ok(Math.abs(toggled.frameHeight - opened.frameHeight) < 0.5, 'toggling keeps the detail frame height stable');

  await evaluate(`document.querySelector('[data-example="prototype"] .home-prototype__back').click()`);
  const returned = await waitFor(async () => {
    const state = await evaluate<{ open: boolean; row: string; focused: boolean; height: number }>(`(() => {
      const card = ${prototypeCard};
      const detail = card?.querySelector('.home-prototype__screen[aria-label="Detail screen"]');
      const row = [...(card?.querySelectorAll('.home-prototype__task') ?? [])].find((b) => b.textContent?.includes('Sit amet consectetur'));
      return {
        open: detail?.getAttribute('aria-hidden') === 'true',
        row: row?.textContent?.trim() ?? '',
        focused: Boolean(row && document.activeElement === row),
        height: card?.getBoundingClientRect().height ?? 0,
      };
    })()`);
    return state.open && state.row.includes('Ipsum') && state.focused ? state : null;
  }, 3000, 'prototype returns to the updated board');
  assert.ok(Math.abs(returned.height - initial.height) < 1, 'the prototype keeps one tile height across screens');

  const chrome = await evaluate<number>(`document.querySelectorAll('[data-example="prototype"] .home-prototype__bar, [data-example="prototype"] .home-prototype__foot, [data-example="prototype"] .home-prototype__frame-label').length`);
  assert.equal(chrome, 0, 'the prototype plate shows only the simulated screen');

  const icons = await evaluate<{ allIcon: boolean; before: boolean; after: boolean }>(`(() => {
    const plate = document.querySelector('[data-example="prototype"] .home-prototype');
    const svgs = [...(plate?.querySelectorAll('svg') ?? [])];
    const shown = (svg) => [...svg.querySelectorAll('use')]
      .filter((use) => getComputedStyle(use).display !== 'none')
      .map((use) => use.getAttribute('data-kit'));
    const current = document.documentElement.dataset.iconKit || 'phosphor';
    const before = svgs.map(shown);
    document.documentElement.dataset.iconKit = 'lucide';
    const after = svgs.map(shown);
    document.documentElement.dataset.iconKit = current;
    return {
      allIcon: svgs.length > 0 && svgs.every((svg) => svg.classList.contains('icon')),
      before: before.every((kits) => kits.length === 1 && kits[0] === current),
      after: after.every((kits) => kits.length === 1 && kits[0] === 'lucide'),
    };
  })()`);
  assert.equal(icons.allIcon, true, 'prototype icons use the shared icon class');
  assert.equal(icons.before, true, 'each prototype icon renders one glyph from the active kit');
  assert.equal(icons.after, true, 'switching the icon kit repaints every prototype icon');

  await setViewport(390, 844);
  await navigate('/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'mobile islands');
  const mobileInitial = await evaluate<{ tiles: number[]; height: number }>(`(() => {
    const card = ${prototypeCard};
    return {
      tiles: ['docs', 'deck', 'prototype'].map((kind) => document.querySelector(\`[data-example="\${kind}"]\`)?.getBoundingClientRect().height ?? 0),
      height: card?.getBoundingClientRect().height ?? 0,
    };
  })()`);
  assert.ok(Math.max(...mobileInitial.tiles) - Math.min(...mobileInitial.tiles) < 1, 'mobile use-case tiles share one size');
  await evaluate(`[...document.querySelectorAll('[data-example="prototype"] .home-prototype__task')].find((b) => b.textContent?.includes('Sit amet consectetur')).click()`);
  await waitFor(async () => {
    const open = await evaluate<boolean>(`document.querySelector('.home-prototype__screen[aria-label="Detail screen"]')?.getAttribute('aria-hidden') !== 'true'`);
    return open ? true : null;
  }, 3000, 'mobile prototype opens detail');
  await evaluate(`document.querySelector('[data-example="prototype"] .home-prototype__toggle').click()`);
  await waitFor(async () => {
    const state = await evaluate<{ pressed: boolean; height: number }>(`(() => {
      const card = ${prototypeCard};
      return {
        pressed: card?.querySelector('.home-prototype__toggle')?.getAttribute('aria-pressed') === 'true',
        height: card?.getBoundingClientRect().height ?? 0,
      };
    })()`);
    return state.pressed && Math.abs(state.height - mobileInitial.height) < 1 ? state : null;
  }, 3000, 'mobile prototype keeps one tile height through detail and toggle');
  assert.deepEqual(errors, []);
});



test('home: the deck holds its geometry while paging slides', async () => {
  const rects = `(() => {
    const card = document.querySelector('[data-example="deck"]');
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    return {
      card: box(card),
      stage: box(card?.querySelector('.home-example__stage')),
      plate: box(card?.querySelector('.home-deck__slide')),
      controls: box(card?.querySelector('.home-deck__controls')),
    };
  })()`;
  const activeText = `document.querySelector('[data-example="deck"] .home-deck__panel:not([aria-hidden="true"])')?.textContent ?? ''`;
  const layout = `(() => {
    const card = document.querySelector('[data-example="deck"]');
    const active = card?.querySelector('.home-deck__panel:not([aria-hidden="true"])');
    const plate = card?.querySelector('.home-deck__slide')?.getBoundingClientRect();
    const chart = active?.querySelector('.home-deck__chart');
    const art = chart?.getBoundingClientRect();
    const claim = active?.querySelector('.home-deck__claim')?.getBoundingClientRect();
    const canvas = chart?.querySelector('[role="img"]');
    const label = canvas?.getAttribute('aria-label')?.trim() ?? '';
    return {
      art: Boolean(art && art.width > 0 && art.height > 0),
      within: Boolean(art && plate && art.left >= plate.left - 1 && art.right <= plate.right + 1
        && art.top >= plate.top - 1 && art.bottom <= plate.bottom + 1),
      clear: Boolean(art && claim && art.top >= claim.bottom - 1),
      named: Boolean(label),
      label,
      size: art ? [Math.round(art.width), Math.round(art.height)] : null,
    };
  })()`;
  const kinds = ['Line graph', 'Bar chart', 'Pie chart'];
  try {
    for (const width of [1440, 390, 320]) {
      await setViewport(width, 900);
      await navigate('/');
      await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
      const first = await evaluate<Record<string, number[] | null>>(rects);
      assert.ok(first.card && first.stage && first.plate && first.controls, `${width}: deck parts render`);
      if (width === 1440) assert.ok(first.plate[2] > first.plate[3], '1440: the slide plate is landscape');
      let chartWidth: number | null = null;
      const assertChart = async (step: number): Promise<void> => {
        const probe = await evaluate<{
          art: boolean; within: boolean; clear: boolean; named: boolean; label: string; size: [number, number] | null;
        }>(layout);
        assert.equal(probe.art, true, `${width}: slide ${step} shows its chart`);
        assert.equal(probe.within, true, `${width}: slide ${step} keeps its chart inside the plate`);
        assert.equal(probe.clear, true, `${width}: slide ${step} keeps its chart clear of the claim`);
        assert.equal(probe.named, true, `${width}: slide ${step} names its chart`);
        assert.ok(probe.label.startsWith(kinds[step - 1] ?? ''), `${width}: slide ${step} names its chart kind`);
        const currentWidth = probe.size?.[0] ?? null;
        if (chartWidth === null) chartWidth = currentWidth;
        else assert.equal(currentWidth, chartWidth, `${width}: slide ${step} keeps the chart width`);
      };
      await assertChart(1);
      let previous = await evaluate<string>(activeText);
      for (let step = 2; step <= 3; step += 1) {
        await evaluate(`document.querySelector('[aria-label="Next slide"]').click()`);
        const current = await waitFor(async () => {
          const text = await evaluate<string>(activeText);
          return text !== previous ? text : null;
        }, 3000, `${width}: slide ${step}`);
        previous = current;
        const next = await evaluate<Record<string, number[] | null>>(rects);
        assert.deepEqual(next, first, `${width}: slide ${step} keeps the card, plate, and controls in place`);
        await assertChart(step);
        const exposed = await evaluate<number>(`document.querySelectorAll('[data-example="deck"] .home-deck__panel:not([aria-hidden="true"])').length`);
        assert.equal(exposed, 1, `${width}: one slide is exposed to the accessibility tree`);
      }
    }
  } finally {
    await setViewport(1440, 900);
  }
});
