import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PACK_KEYS, THEME_PACKS } from '../../packages/theme/packs/index.ts';
import { resolvePackConfig } from '../../packages/theme/pack.ts';
import { computeTheme, MIN_DISTINCTION } from '../../packages/theme/tokens.ts';
import { contrastRatio, deltaEOk } from '../../packages/theme/oklch.ts';

/* One diagram, every pack. The pack arrives at runtime (`data-brand`), so the
   theme route baselines never see it. This spec paints the computed pack on the
   live document and crops to the figure, which is the composition that carries
   meaning. The second shot removes hue: the channel must still explain the
   tones, so a reader who cannot separate the colours still reads the drawing.

   The contract test reads the painted composition instead of a source rule: a
   node's fill must be seen against the band (or frame) it sits on, and a quiet
   edge may be decorative only while the fill carries the boundary. A container
   is neutral by construction, so it can never outrank the tiles inside it. A
   notation shape is a tile too: the same fill, edge, and rung, with the cast in
   the filter form its contour can read. */

/* Each figure lives on the page that owns its argument. The pack contract
   follows the figure, so a split routes the same three drawings without
   copying them onto one page. */
const ROUTES = ['/process/', '/process/design/', '/process/execution/', '/process/precommit-review/', '/process/pr-review/'];

const packVars = (id: string, mode: 'light' | 'dark' = 'light'): Array<[string, string]> => {
  const pack = THEME_PACKS[id];
  if (!pack) throw new Error(`pack-diagram: unknown pack "${id}"`);
  const theme = computeTheme(resolvePackConfig(pack).config);
  return Object.entries({
    ...theme.primitives,
    ...(mode === 'dark' ? theme.semanticDark : theme.semanticLight),
  });
};

const paint = async (page: Page, route: string, id: string, mode: 'light' | 'dark' = 'light'): Promise<void> => {
  const response = await page.goto(route, { waitUntil: 'networkidle' });
  expect(response?.status()).toBe(200);
  await page.evaluate(([entries, theme]) => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    for (const [key, value] of entries) root.style.setProperty(key, value);
  }, [packVars(id, mode), mode] as const);
  /* A custom-property change invalidates dependent paint asynchronously, and
     the recalc is per subtree: waiting on one node proves only that node. Wait
     for every tile the contract reads — the band's edge, every card's cast, and
     every contour's filter — in the frame the switch paints. */
  await page.waitForFunction(() => {
    const frames = [...document.querySelectorAll('[data-diagram-reading]')]
      .filter((candidate) => candidate.getBoundingClientRect().width > 0);
    if (frames.length === 0) return false;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--border-default);box-shadow:var(--elevation-3);filter:var(--elevation-3-cast)';
    document.body.append(probe);
    const style = getComputedStyle(probe);
    const edge = style.color;
    const shadow = style.boxShadow;
    const cast = style.filter;
    probe.remove();
    const band = frames[0]?.querySelector('svg [data-diagram-group] rect');
    if (band instanceof SVGRectElement && getComputedStyle(band).stroke !== edge) return false;
    const tiles = frames.flatMap((frame) => [
      ...frame.querySelectorAll('[data-surface-role="panel"]'),
      ...frame.querySelectorAll('[data-diagram-node] [data-component="Shape"]'),
    ]);
    return tiles.every((tile) => {
      const computed = getComputedStyle(tile);
      return tile instanceof SVGGraphicsElement ? computed.filter === cast : computed.boxShadow === shadow;
    });
  });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForLoadState('networkidle');
  /* The switch paints one reading per figure: the widest that fits the drawing
     slot in landscape and the narrowest in portrait. Hidden frames are
     display:none, so the figure crop is already the one drawing. Never force a
     frame here: a pack whose type widens the drawing may choose another compiled
     reading at this slot, and hiding the painted frame would crop nothing. */
};

const figureIds = async (page: Page): Promise<string[]> => {
  const ids = await page.locator('[data-diagram-figure]').evaluateAll((figures) =>
    figures.map((figure) => figure.getAttribute('data-diagram-figure') ?? ''));
  expect(ids.length).toBeGreaterThan(0);
  return ids;
};

/* A computed colour is rgb(); the theme solves in hex. Normalise once so the
   contract compares values, not spellings. */
const hex = (value: string): string => {
  const match = /^rgba?\(([^)]+)\)$/i.exec(value.trim());
  if (!match) return value.trim().toLowerCase();
  const [r, g, b] = (match[1] as string).split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number);
  return `#${[r, g, b].map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;
};

type Probe = {
  nodes: Array<{
    id: string;
    shape: string;
    classes: string;
    background: string;
    border: string;
    borderStyle: string;
    surface: string;
    bandStroke: string | null;
    shadow: string;
    filter: string;
    bottomGap: number;
  }>;
  frameShadow: string;
  tokens: { borderDefault: string; elevation3: string; elevation3Cast: string };
};

/* A cast is a length from the box edge; the largest layer says how much room
   it needs downward. The colour is irrelevant here, so only px values are
   read. */
const shadowReach = (shadow: string): number => {
  if (shadow === 'none') return 0;
  let down = 0;
  for (const layer of shadow.split(/,(?![^(]*\))/)) {
    const lengths = [...layer.matchAll(/(-?\d*\.?\d+)px/g)].map((match) => Number(match[1]));
    const [y = 0, blur = 0, spread = 0] = lengths.slice(1, 4);
    down = Math.max(down, y + blur + spread);
  }
  return down;
};

/* A filter nests its own parentheses (the shadow's colour), so each
   `drop-shadow(...)` is matched by depth, then read like a shadow layer. */
const castReach = (filter: string): number => {
  let down = 0;
  for (let at = filter.indexOf('drop-shadow('); at !== -1; at = filter.indexOf('drop-shadow(', at + 1)) {
    let depth = 1;
    let end = at + 'drop-shadow('.length;
    for (; end < filter.length && depth > 0; end += 1) {
      if (filter[end] === '(') depth += 1;
      else if (filter[end] === ')') depth -= 1;
    }
    const lengths = [...filter.slice(at, end).matchAll(/(-?\d*\.?\d+)px/g)].map((match) => Number(match[1]));
    const [y = 0, blur = 0] = lengths.slice(1, 3);
    down = Math.max(down, y + blur);
  }
  return down;
};

const readFigure = async (page: Page, id: string): Promise<Probe> =>
  page.locator(`[data-diagram-figure="${id}"]`).evaluate((figure) => {
    /* Read the reading the page painted. The switch hides the other frame, so a
       zero-width frame is not the composition on screen. */
    const frame = [...figure.querySelectorAll('[data-diagram-reading]')]
      .find((candidate) => candidate.getBoundingClientRect().width > 0) as HTMLElement | undefined;
    if (frame === undefined) throw new Error('pack-diagram: no painted frame');
    const canvas = frame.firstElementChild as HTMLElement;
    const frameFill = getComputedStyle(canvas).backgroundColor;
    const bands = [...frame.querySelectorAll('svg [data-diagram-group] rect')].map((rect) => {
      const box = rect.getBoundingClientRect();
      return { box, fill: getComputedStyle(rect).fill, stroke: getComputedStyle(rect).stroke };
    });
    /* The frame's scrollport clips paint; the gap is the room a cast has. */
    const canvasBox = canvas.getBoundingClientRect();
    const nodes = [...frame.querySelectorAll('[data-diagram-node]')].map((el) => {
      const id = el.getAttribute('data-diagram-node') ?? '';
      const shape = el.getAttribute('data-diagram-shape') ?? 'card';
      /* A card paints in HTML; a notation shape paints in its node contour.
         Read the object that paints, so the contract judges the drawing rather
         than the markup. */
      const painted = shape === 'card'
        ? el.querySelector('[data-component="Card"]')
        : el.querySelector('[data-component="Shape"]');
      if (painted === null) throw new Error(`pack-diagram: ${id} paints nothing`);
      const style = getComputedStyle(painted);
      const box = el.getBoundingClientRect();
      const centerX = box.x + box.width / 2;
      const centerY = box.y + box.height / 2;
      const band = bands.find(({ box: rect }) =>
        centerX >= rect.x && centerX <= rect.x + rect.width
        && centerY >= rect.y && centerY <= rect.y + rect.height);
      const isCard = shape === 'card';
      return {
        id,
        shape,
        classes: painted.getAttribute('class') ?? '',
        background: isCard ? style.backgroundColor : style.fill,
        border: isCard ? style.borderTopColor : style.stroke,
        borderStyle: isCard ? style.borderTopStyle : (style.strokeDasharray === 'none' ? 'solid' : 'dashed'),
        surface: (band?.fill ?? frameFill) as string,
        bandStroke: band ? (band.stroke as string) : null,
        shadow: isCard ? style.boxShadow : 'none',
        filter: isCard ? 'none' : style.filter,
        bottomGap: canvasBox.bottom - box.bottom,
      };
    });
    /* Compare against the live token, not a source string: the probe is the
       same custom property and the browser normalises both the same way. */
    const probe = document.createElement('div');
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    probe.style.boxShadow = 'var(--elevation-3)';
    probe.style.filter = 'var(--elevation-3-cast)';
    document.body.append(probe);
    const elevation3 = getComputedStyle(probe).boxShadow;
    const elevation3Cast = getComputedStyle(probe).filter;
    probe.remove();
    return {
      nodes,
      frameShadow: getComputedStyle(canvas).boxShadow,
      tokens: {
        borderDefault: getComputedStyle(document.documentElement).getPropertyValue('--border-default').trim(),
        elevation3,
        elevation3Cast,
      },
    };
  });

const assertComposition = (probe: Probe, id: string, figureId: string): void => {
  expect(probe.frameShadow, `${id}/${figureId}: the frame is flat`).toBe('none');
  for (const node of probe.nodes) {
    const label = `${id}/${figureId}/${node.id}`;
    const card = node.shape === 'card';
    const strong = /strong/.test(node.classes);
    const quiet = /quiet/.test(node.classes);
    expect(strong !== quiet, `${label}: one emphasis`).toBe(true);
    expect(card ? /surface-panel/.test(node.classes) : /shapeSurface/.test(node.classes),
      `${label}: one tile surface`).toBe(true);

    const fill = hex(node.background);
    const edge = hex(node.border);
    /* The band is the container the kit owns; a node on the frame is a
       page composition, so the band pair is the one the drawing promises. */
    if (node.bandStroke !== null) {
      const surface = hex(node.surface);
      const distance = deltaEOk(fill, surface);
      expect(distance, `${label}: the band resolves to a colour`).not.toBeNull();
      const carried = (distance ?? 0) >= MIN_DISTINCTION || contrastRatio(edge, fill) >= 3;
      expect(carried, `${label}: fill ${fill} on ${surface} (${String(distance)}) has no carrier`).toBe(true);
      expect(hex(node.bandStroke), `${label}: a band wears the neutral outline`).toBe(hex(probe.tokens.borderDefault));
    }

    /* One tile layer, one cast: a card and a contour wear the same panel
       elevation, each in the form its medium can read. */
    if (card) {
      expect(node.shadow, `${label}: every tile wears the panel cast`).toBe(probe.tokens.elevation3);
      /* A cast is paint, not layout: the frame must reserve enough of its
         scrollport that the drawing's own bounds never crop it. */
      expect(shadowReach(node.shadow), `${label}: the frame crops the cast`)
        .toBeLessThanOrEqual(node.bottomGap + 1);
    } else {
      expect(node.filter, `${label}: a contour wears the panel cast`).toBe(probe.tokens.elevation3Cast);
      expect(castReach(node.filter), `${label}: the frame crops the cast`)
        .toBeLessThanOrEqual(node.bottomGap + 1);
    }

    if (strong) {
      expect(contrastRatio(edge, fill), `${label}: the loud edge must hold 3:1`).toBeGreaterThanOrEqual(3);
    }
    if (quiet && node.borderStyle === 'dashed') {
      expect(contrastRatio(edge, fill), `${label}: the quiet dash is the channel carrier`).toBeGreaterThanOrEqual(3);
    }
  }
};

for (const id of PACK_KEYS) {
  test(`${id}: the drawing carries the tone pair`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    for (const route of ROUTES) {
      await paint(page, route, id);
      for (const figureId of await figureIds(page)) {
        const name = figureId === 'process-premise' ? `pack-diagram-${id}` : `pack-diagram-${id}-${figureId}`;
        await expect(page.locator(`[data-diagram-figure="${figureId}"]`)).toHaveScreenshot(`${name}.png`);
      }
    }
  });

  test(`${id}: the pair survives without hue`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    for (const route of ROUTES) {
      await paint(page, route, id);
      await page.addStyleTag({ content: '[data-diagram-figure]{filter:grayscale(1)}' });
      for (const figureId of await figureIds(page)) {
        const name = figureId === 'process-premise'
          ? `pack-diagram-${id}-gray`
          : `pack-diagram-${id}-${figureId}-gray`;
        await expect(page.locator(`[data-diagram-figure="${figureId}"]`)).toHaveScreenshot(`${name}.png`);
      }
    }
  });

  test(`${id}: every drawn composition holds the weight contract`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    for (const route of ROUTES) {
      await paint(page, route, id);
      for (const figureId of await figureIds(page)) {
        assertComposition(await readFigure(page, figureId), id, figureId);
      }
    }
  });

  test(`${id}: the shadow carrier holds in dark`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
    for (const route of ROUTES) {
      await paint(page, route, id, 'dark');
      for (const figureId of await figureIds(page)) {
        assertComposition(await readFigure(page, figureId), id, figureId);
      }
    }
  });
}
