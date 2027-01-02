/* Chart geometry law (chart.geometry in packages/theme/rules.ts). Static
   chart rules bind colour and encoding, not painted geometry, so a lawful
   sheet can still paint a tick outside its gutter or a sliver brick with a
   full corner radius. This probe reads painted boxes and declared domain
   values only — never inline styles or pct attributes of the code under
   test: ticks inside their track with centres on the clamped linear scale
   position, gridlines on the same scale, categories centred on their
   marks, value labels inside the stage/label band and clear of ticks and
   marks, thin marks under a thin-band radius with a patterned fill window,
   one uniform box-shadow edge per plot, and art copy slots inside the
   canvas content box (mirroring art.copy). An SVG chart with no
   [data-chart-plot] paints no DOM geometry and yields no failures. */

export interface ChartViolation {
  rule:
    | 'chart.tick-outside-plot'
    | 'chart.tick-centre'
    | 'chart.category-centre'
    | 'chart.category-count'
    | 'chart.value-label-outside-plot'
    | 'chart.value-label-over-tick'
    | 'chart.thin-band'
    | 'chart.edge-treatment'
    | 'chart.scale-linear'
    | 'chart.tick-overlap'
    | 'chart.mark-outside-track'
    | 'chart.copy-edge'
    | 'chart.zero-anchor'
    | 'chart.zero-step';
  plot: number;
  detail: string;
}

export const CHART_PROBE = `(() => {
  const out = [];
  const TOL = 1;
  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top, right: r.right, bottom: r.bottom, left: r.left, width: r.width, height: r.height };
  };
  const visible = (el) => {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const r = rectOf(el);
    return r.width > 0 && r.height > 0;
  };
  const textOf = (el) => (el.textContent || '').trim().slice(0, 40);
  const centreX = (box) => (box.left + box.right) / 2;
  const centreY = (box) => (box.top + box.bottom) / 2;
  const overlapOf = (a, b) => ({
    x: Math.min(a.right, b.right) - Math.max(a.left, b.left),
    y: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
  });
  const hits = (a, b) => { const o = overlapOf(a, b); return o.x > 0.5 && o.y > 0.5; };
  const inside = (box, outer) =>
    box.top >= outer.top - TOL && box.bottom <= outer.bottom + TOL &&
    box.left >= outer.left - TOL && box.right <= outer.right + TOL;
  /* Declared lengths are calc() strings in custom properties; measure a
     hidden probe box instead of parsing them. */
  const resolvePx = (host, token) => {
    const probeEl = document.createElement('div');
    probeEl.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;height:var(' + token + ');width:1px';
    host.appendChild(probeEl);
    const height = probeEl.getBoundingClientRect().height;
    probeEl.remove();
    return Number.isFinite(height) ? height : 0;
  };
  const verticalRadius = (style, box) => {
    const parts = String(style.borderTopLeftRadius || '0px').trim().split(/\\s+/);
    const token = parts.length > 1 ? parts[1] : parts[0];
    if (token.endsWith('%')) return (parseFloat(token) / 100) * box.height;
    const value = parseFloat(token);
    return Number.isFinite(value) ? value : NaN;
  };
  const numberAttr = (el, name) => {
    const raw = el.getAttribute(name);
    if (raw === null || raw.trim() === '') return NaN;
    const value = Number(raw);
    return Number.isFinite(value) ? value : NaN;
  };
  const tickValueOf = (el) => numberAttr(el, 'data-chart-tick-value');
  /* figure -> first plot inside it, for the once-per-figure copy check. */
  const figures = [];
  const plots = [...document.querySelectorAll('[data-chart-plot]')].filter(visible);
  plots.forEach((plotEl, plotIndex) => {
    const plot = rectOf(plotEl);
    const fail = (rule, detail) => out.push({ rule, plot: plotIndex, detail });
    const rootEl = plotEl.closest('[data-chart]') ?? plotEl.closest('figure') ??
      plotEl.parentElement?.parentElement ?? plotEl.parentElement ?? plotEl;
    if (!figures.some((entry) => entry.fig === rootEl)) figures.push({ fig: rootEl, plotEl, plotIndex });
    const ownsChart = rootEl.getAttribute('data-chart') !== null;
    const scoped = (selector) => [...rootEl.querySelectorAll(selector)].filter((el) => {
      const ownerPlot = el.closest('[data-chart-plot]');
      if (ownerPlot && ownerPlot !== plotEl) return false;
      if (ownsChart && el.closest('[data-chart]') !== rootEl) return false;
      return true;
    });
    const tokenCache = new Map();
    const tokenPx = (token) => {
      if (!tokenCache.has(token)) tokenCache.set(token, resolvePx(plotEl.isConnected ? plotEl : rootEl, token));
      return tokenCache.get(token);
    };
    const domainMin = numberAttr(plotEl, 'data-chart-domain-min');
    const domainMax = numberAttr(plotEl, 'data-chart-domain-max');
    const domainOk = Number.isFinite(domainMin) && Number.isFinite(domainMax) && domainMax > domainMin && domainMin <= 0 && domainMax >= 0;
    if (!domainOk) fail('chart.scale-linear', 'plot has no finite signed data-chart-domain-min/max spanning zero');
    const domainSpan = domainOk ? domainMax - domainMin : 1;
    const valueY = (value) => plot.bottom - ((value - domainMin) / domainSpan) * plot.height;
    const orientationAttr = plotEl.getAttribute('data-chart-orientation');
    const orientationOk = orientationAttr === 'horizontal' || orientationAttr === 'vertical';
    if (!orientationOk) {
      fail('chart.scale-linear', 'data-chart-orientation is not vertical or horizontal');
      return;
    }
    const orientation = orientationAttr;
    const marks = [...plotEl.querySelectorAll('[data-chart-mark]')].filter(visible);
    const markBoxes = marks.map((el) => ({ el, box: rectOf(el) }));
    const bandOf = (el) => {
      const kind = el.getAttribute('data-chart-band-kind');
      if (kind !== 'total' && kind !== 'delta') return null;
      const from = numberAttr(el, 'data-chart-from');
      const to = numberAttr(el, 'data-chart-to');
      if (!Number.isFinite(from) || !Number.isFinite(to)) return { kind, from: NaN, to: NaN };
      return { kind, from, to };
    };
    const isZeroMeta = (meta) => meta !== null && meta.kind === 'delta' && meta.from === meta.to;
    const zeroMarks = new Set(marks.filter((el) => isZeroMeta(bandOf(el))));
    const ticks = scoped('[data-chart-tick]').filter(visible);
    const tickBoxes = ticks.map((el) => ({ el, box: rectOf(el), value: tickValueOf(el) }));

    const checkTickOverlap = () => {
      for (let i = 0; i < tickBoxes.length; i++) {
        for (let j = i + 1; j < tickBoxes.length; j++) {
          if (hits(tickBoxes[i].box, tickBoxes[j].box)) {
            fail('chart.tick-overlap', 'ticks "' + textOf(tickBoxes[i].el) + '" and "' + textOf(tickBoxes[j].el) + '" overlap');
          }
        }
      }
    };
    /* Equal value steps must paint equal pixel steps. Only unclamped
       ticks (centre on the scale position) carry a true pitch. */
    const checkEvenPitch = (exact) => {
      const sorted = exact.filter((tick) => Number.isFinite(tick.value))
        .sort((a, b) => a.value - b.value);
      for (let i = 1; i + 1 < sorted.length; i++) {
        const stepA = sorted[i + 1].value - sorted[i].value;
        const stepB = sorted[i].value - sorted[i - 1].value;
        if (!(stepA > 0) || !(stepB > 0)) continue;
        const pitchA = Math.abs(exactPos(sorted[i + 1]) - exactPos(sorted[i])) / stepA;
        const pitchB = Math.abs(exactPos(sorted[i]) - exactPos(sorted[i - 1])) / stepB;
        if (Number.isFinite(pitchA) && Number.isFinite(pitchB) && Math.abs(pitchA - pitchB) * stepA > TOL) {
          fail('chart.scale-linear', 'equal tick steps paint unequal pixel steps near tick "' + textOf(sorted[i].el) + '"');
        }
      }
    };
    let exactPos = (tick) => centreY(tick.box);

    const checkThinAndEdge = () => {
      const pitchPx = tokenPx('--graphics-pattern-pitch');
      if (!(pitchPx > 0)) fail('chart.thin-band', '--graphics-pattern-pitch did not resolve to a positive length');
      const shadows = new Set();
      const regular = marks.filter((el) => !zeroMarks.has(el));
      regular.forEach((el, i) => {
        const box = rectOf(el);
        const style = getComputedStyle(el);
        shadows.add(String(style.boxShadow || 'none'));
        if (box.height < 3) return;
        const fillEl = el.querySelector('[data-chart-fill]');
        /* A sliver thinner than one pitch still shows pattern in its window:
           require a visible non-none fill covering half its height or one
           pitch (whichever is smaller), never a collapsed or hidden layer. */
        const fillOk = Boolean(fillEl) && visible(fillEl) && getComputedStyle(fillEl).backgroundImage !== 'none';
        const fillHeight = fillEl ? rectOf(fillEl).height : 0;
        if (box.height < 24) {
          const radius = verticalRadius(style, box);
          if (!Number.isFinite(radius) || radius > box.height / 4 + 0.5) {
            fail('chart.thin-band', 'mark ' + String(i + 1) + ' paints ' + box.height.toFixed(1) + 'px tall with a ' +
              (Number.isFinite(radius) ? radius.toFixed(1) : 'unreadable') + 'px vertical corner radius (max ' + (box.height / 4 + 0.5).toFixed(1) + 'px)');
          }
          if (!fillOk || !(fillHeight >= Math.min(pitchPx, box.height / 2) - 0.5)) {
            fail('chart.thin-band', 'mark ' + String(i + 1) + ' has no visible pattern fill window (height ' + fillHeight.toFixed(1) + 'px)');
          }
        } else if (!fillOk) {
          fail('chart.thin-band', 'mark ' + String(i + 1) + ' has no visible pattern fill window');
        }
      });
      if (regular.length > 0 && (shadows.size !== 1 || [...shadows][0] === 'none')) {
        fail('chart.edge-treatment', 'marks carry ' + String(shadows.size) + ' distinct box-shadow edges (' + [...shadows].join(' | ') + '); one uniform non-none edge per plot');
      }
    };

    const checkColumnGeometry = () => {
      if (!domainOk) return;
      const banded = markBoxes.filter((entry) => bandOf(entry.el) !== null);
      if (banded.length === 0) return;
      const zeroY = valueY(0);
      const minMarkPx = tokenPx('--graphics-chart-min-mark');
      for (const entry of banded) {
        const meta = bandOf(entry.el);
        if (!Number.isFinite(meta.from) || !Number.isFinite(meta.to)) {
          fail('chart.zero-anchor', 'band mark has unreadable data-chart-from/to');
          continue;
        }
        if (meta.from !== 0) {
          fail('chart.zero-anchor', 'column spans from ' + String(meta.from) + ' instead of the zero axis');
          continue;
        }
        if (meta.to === 0) {
          if (entry.box.height >= minMarkPx - 0.5) {
            fail('chart.zero-step', 'zero delta paints ' + entry.box.height.toFixed(1) + 'px tall instead of a thin tick');
          }
          if (Math.abs(centreY(entry.box) - zeroY) > TOL) {
            fail('chart.zero-step', 'zero tick centre is ' + Math.abs(centreY(entry.box) - zeroY).toFixed(1) + 'px off the zero axis');
          }
          const regularWidths = markBoxes.filter((other) => other.el !== entry.el && !zeroMarks.has(other.el))
            .map((other) => other.box.width).sort((a, b) => a - b);
          const medianWidth = regularWidths.length > 0 ? regularWidths[Math.floor(regularWidths.length / 2)] : entry.box.width;
          if (Math.abs(entry.box.width - medianWidth) > TOL) {
            fail('chart.zero-step', 'zero tick width ' + entry.box.width.toFixed(1) + 'px does not span its column slot (' + medianWidth.toFixed(1) + 'px)');
          }
        } else if (meta.to > 0) {
          const targetTop = valueY(meta.to);
          if (Math.abs(entry.box.bottom - zeroY) > TOL) {
            fail('chart.zero-anchor', 'positive column bottom is ' + Math.abs(entry.box.bottom - zeroY).toFixed(1) + 'px off the zero axis');
          }
          if (entry.box.top > targetTop + TOL) {
            fail('chart.zero-anchor', 'positive column stops short of its value ' + String(meta.to));
          }
          if (targetTop - entry.box.top > minMarkPx + TOL) {
            fail('chart.zero-anchor', 'positive column expands past its minimum mark for value ' + String(meta.to));
          }
        } else {
          const targetBottom = valueY(meta.to);
          if (Math.abs(entry.box.top - zeroY) > TOL) {
            fail('chart.zero-anchor', 'negative column top is ' + Math.abs(entry.box.top - zeroY).toFixed(1) + 'px off the zero axis');
          }
          if (entry.box.bottom < targetBottom - TOL) {
            fail('chart.zero-anchor', 'negative column stops short of its value ' + String(meta.to));
          }
          if (entry.box.bottom - targetBottom > minMarkPx + TOL) {
            fail('chart.zero-anchor', 'negative column expands past its minimum mark for value ' + String(meta.to));
          }
        }
      }
    };

    const gridlines = [...plotEl.querySelectorAll('[data-chart-gridline]')].filter(visible);

    if (orientation === 'vertical') {
      const plotBlockPx = tokenPx('--graphics-chart-plot-block');
      if (!(Math.abs(plot.height - plotBlockPx) <= TOL)) {
        fail('chart.scale-linear', 'plot height ' + plot.height.toFixed(1) + 'px differs from --graphics-chart-plot-block (' + plotBlockPx.toFixed(1) + 'px)');
      }
      const stageEl = plotEl.parentElement;
      const stage = stageEl ? rectOf(stageEl) : plot;
      if (stageEl && Math.abs(plot.width - stage.width) > TOL) {
        fail('chart.scale-linear', 'plot width ' + plot.width.toFixed(1) + 'px does not fill its stage width ' + stage.width.toFixed(1) + 'px');
      }
      if (domainOk) {
        for (const el of gridlines) {
          const value = tickValueOf(el);
          if (!Number.isFinite(value)) { fail('chart.scale-linear', 'gridline has no finite data-chart-tick-value'); continue; }
          const expected = valueY(value);
          if (Math.abs(centreY(rectOf(el)) - expected) > TOL) {
            fail('chart.scale-linear', 'gridline for ' + String(value) + ' sits ' + Math.abs(centreY(rectOf(el)) - expected).toFixed(1) + 'px off the linear scale');
          }
        }
      }
      const gutterChecked = new Set();
      const exact = [];
      for (const { el, box, value } of tickBoxes) {
        const trackEl = el.parentElement;
        const track = trackEl ? rectOf(trackEl) : plot;
        if (!inside(box, track)) {
          fail('chart.tick-outside-plot', 'tick "' + textOf(el) + '" paints outside its gutter track');
        }
        if (trackEl && !gutterChecked.has(trackEl)) {
          gutterChecked.add(trackEl);
          if (Math.abs(track.top - plot.top) > TOL || Math.abs(track.bottom - plot.bottom) > TOL) {
            fail('chart.tick-outside-plot', 'gutter track is misaligned with the plot (top/bottom differ)');
          }
        }
        if (!domainOk || !Number.isFinite(value)) {
          fail('chart.tick-centre', 'tick "' + textOf(el) + '" has no finite data-chart-tick-value');
          continue;
        }
        const scaleY = valueY(value);
        const expectedTop = Math.min(Math.max(track.top, scaleY - box.height / 2), track.bottom - box.height);
        if (Math.abs(box.top - expectedTop) > TOL || Math.abs(centreY(box) - scaleY) > box.height / 2 + TOL) {
          fail('chart.tick-centre', 'tick "' + textOf(el) + '" top is ' + Math.abs(box.top - expectedTop).toFixed(1) + 'px from its clamped scale position');
        }
        if (Math.abs(centreY(box) - scaleY) <= TOL) exact.push({ el, box, value });
      }
      exactPos = (tick) => centreY(tick.box);
      if (domainOk) checkEvenPitch(exact);
      checkTickOverlap();
      checkColumnGeometry();

      const categories = scoped('[data-chart-category]').filter(visible);
      if ((categories.length > 0 || marks.length > 0) && categories.length !== marks.length) {
        fail('chart.category-count', String(categories.length) + ' categories for ' + String(marks.length) + ' marks');
      }
      const sortedMarks = [...markBoxes].sort((a, b) => a.box.left - b.box.left);
      const sortedCats = [...categories].sort((a, b) => rectOf(a).left - rectOf(b).left);
      sortedCats.forEach((el, i) => {
        const mark = sortedMarks[i];
        if (!mark) return;
        if (Math.abs(centreX(rectOf(el)) - centreX(mark.box)) > TOL) {
          fail('chart.category-centre', 'category "' + textOf(el) + '" centre is ' + Math.abs(centreX(rectOf(el)) - centreX(mark.box)).toFixed(1) + 'px from mark ' + String(i + 1) + ' centre');
        }
      });
      for (const { el, box } of markBoxes) {
        if (!inside(box, plot)) {
          fail('chart.mark-outside-track', 'mark "' + textOf(el) + '" paints outside the plot bounds');
        }
      }
      const gapTightPx = tokenPx('--graphics-gap-tight');
      const labelBandPx = tokenPx('--graphics-chart-label-band');
      if (!(gapTightPx > 0) || !(labelBandPx > 0)) {
        fail('chart.value-label-outside-plot', 'label gap or label band token did not resolve to a positive length');
      }
      const labels = [...plotEl.querySelectorAll('[data-chart-value-label]')].filter(visible)
        .map((el) => ({ el, box: rectOf(el) }));
      for (const label of labels) {
        if (!inside(label.box, stage)) {
          fail('chart.value-label-outside-plot', 'value label "' + textOf(label.el) + '" paints outside the stage box');
        }
        let own = null;
        let ownDist = Infinity;
        for (const mark of markBoxes) {
          const dist = Math.abs(centreX(label.box) - centreX(mark.box));
          if (dist < ownDist) { ownDist = dist; own = mark; }
        }
        if (own) {
          if (ownDist > TOL) {
            fail('chart.value-label-outside-plot', 'value label "' + textOf(label.el) + '" centre is ' + ownDist.toFixed(1) + 'px from its mark centre');
          }
          const ownMeta = bandOf(own.el);
          const gap = ownMeta !== null && ownMeta.to < 0
            ? label.box.top - own.box.bottom
            : own.box.top - label.box.bottom;
          if (gap < gapTightPx - TOL || gap > labelBandPx + TOL) {
            fail('chart.value-label-outside-plot', 'value label "' + textOf(label.el) + '" is detached from its mark (gap ' + gap.toFixed(1) + 'px)');
          }
        }
        for (const tick of tickBoxes) {
          if (hits(label.box, tick.box)) {
            fail('chart.value-label-over-tick', 'value label "' + textOf(label.el) + '" overlaps tick "' + textOf(tick.el) + '"');
          }
        }
        for (const mark of markBoxes) {
          if (own && mark.el === own.el) continue;
          if (hits(label.box, mark.box)) {
            fail('chart.value-label-over-tick', 'value label "' + textOf(label.el) + '" overlaps another mark');
          }
        }
      }
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          if (hits(labels[i].box, labels[j].box)) {
            fail('chart.value-label-over-tick', 'value labels "' + textOf(labels[i].el) + '" and "' + textOf(labels[j].el) + '" overlap');
          }
        }
      }
    } else {
      const firstTrackEl = marks.length > 0 ? marks[0].parentElement : null;
      const barTrack = firstTrackEl ? rectOf(firstTrackEl) : null;
      const checkedTracks = new Set();
      for (const { el, box } of markBoxes) {
        const trackEl = el.parentElement;
        const track = trackEl ? rectOf(trackEl) : box;
        if (!inside(box, track)) {
          fail('chart.mark-outside-track', 'mark "' + textOf(el) + '" paints outside its track');
        }
        if (barTrack && trackEl && !checkedTracks.has(trackEl)) {
          checkedTracks.add(trackEl);
          if (Math.abs(track.left - barTrack.left) > TOL || Math.abs(track.right - barTrack.right) > TOL) {
            fail('chart.scale-linear', 'bar track does not share the common track inline span');
          }
        }
      }
      const valueX = (value) => barTrack ? barTrack.left + ((value - domainMin) / domainSpan) * barTrack.width : 0;
      if (domainOk && barTrack) {
        for (const el of gridlines) {
          const value = tickValueOf(el);
          if (!Number.isFinite(value)) { fail('chart.scale-linear', 'gridline has no finite data-chart-tick-value'); continue; }
          const expected = valueX(value);
          if (Math.abs(centreX(rectOf(el)) - expected) > TOL) {
            fail('chart.scale-linear', 'gridline for ' + String(value) + ' sits ' + Math.abs(centreX(rectOf(el)) - expected).toFixed(1) + 'px off the linear scale');
          }
        }
      }
      const exact = [];
      for (const { el, box, value } of tickBoxes) {
        const cellEl = el.parentElement;
        const cell = cellEl ? rectOf(cellEl) : plot;
        if (!inside(box, cell)) {
          fail('chart.tick-outside-plot', 'tick "' + textOf(el) + '" paints outside its tick cell');
        }
        if (barTrack && (Math.abs(cell.left - barTrack.left) > TOL || Math.abs(cell.right - barTrack.right) > TOL)) {
          fail('chart.scale-linear', 'tick cell does not share the bar track span for tick "' + textOf(el) + '"');
        }
        if (!domainOk || !barTrack || !Number.isFinite(value)) {
          fail('chart.tick-centre', 'tick "' + textOf(el) + '" has no finite data-chart-tick-value or no bar track');
          continue;
        }
        const expectedX = valueX(value);
        let okCentre;
        if (value === 0) okCentre = Math.abs(box.left - cell.left) <= TOL;
        else if (value >= domainMax) okCentre = Math.abs(box.right - cell.right) <= TOL;
        else okCentre = Math.abs(centreX(box) - expectedX) <= TOL;
        if (!okCentre || Math.abs(centreX(box) - expectedX) > box.width / 2 + TOL) {
          fail('chart.tick-centre', 'tick "' + textOf(el) + '" is off its clamped scale position (expected inline ' + expectedX.toFixed(1) + ')');
        }
        if (Math.abs(centreX(box) - expectedX) <= TOL) exact.push({ el, box, value });
      }
      exactPos = (tick) => centreX(tick.box);
      if (domainOk) checkEvenPitch(exact);
      checkTickOverlap();

      const categories = scoped('[data-chart-category]').filter(visible);
      if ((categories.length > 0 || marks.length > 0) && categories.length !== marks.length) {
        fail('chart.category-count', String(categories.length) + ' categories for ' + String(marks.length) + ' marks');
      }
      const sortedMarks = [...markBoxes].sort((a, b) => a.box.top - b.box.top);
      const sortedCats = [...categories].sort((a, b) => rectOf(a).top - rectOf(b).top);
      sortedCats.forEach((el, i) => {
        const mark = sortedMarks[i];
        if (!mark) return;
        const catBox = rectOf(el);
        const trackLeft = mark.el.parentElement ? rectOf(mark.el.parentElement).left : mark.box.left;
        if (Math.abs(centreY(catBox) - centreY(mark.box)) > TOL || catBox.right > trackLeft + TOL) {
          fail('chart.category-centre', 'category "' + textOf(el) + '" is not centred on mark ' + String(i + 1) + ' row before its track');
        }
      });
      const labels = [...plotEl.querySelectorAll('[data-chart-value-label]')].filter(visible)
        .map((el) => ({ el, box: rectOf(el) }));
      for (const label of labels) {
        if (!inside(label.box, plot)) {
          fail('chart.value-label-outside-plot', 'value label "' + textOf(label.el) + '" paints outside the plot');
        }
        let own = null;
        let ownDist = Infinity;
        for (const mark of markBoxes) {
          const dist = Math.abs(centreY(label.box) - centreY(mark.box));
          if (dist < ownDist) { ownDist = dist; own = mark; }
        }
        if (own) {
          if (ownDist > TOL) {
            fail('chart.value-label-outside-plot', 'value label "' + textOf(label.el) + '" centre is ' + ownDist.toFixed(1) + 'px from its mark row centre');
          }
          const trackRight = own.el.parentElement ? rectOf(own.el.parentElement).right : own.box.right;
          if (label.box.left < trackRight - TOL) {
            fail('chart.value-label-outside-plot', 'value label "' + textOf(label.el) + '" overlaps the track inline span');
          }
        }
        for (const tick of tickBoxes) {
          if (hits(label.box, tick.box)) {
            fail('chart.value-label-over-tick', 'value label "' + textOf(label.el) + '" overlaps tick "' + textOf(tick.el) + '"');
          }
        }
        for (const mark of markBoxes) {
          if (hits(label.box, mark.box)) {
            fail('chart.value-label-over-tick', 'value label "' + textOf(label.el) + '" overlaps a mark');
          }
        }
      }
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          if (hits(labels[i].box, labels[j].box)) {
            fail('chart.value-label-over-tick', 'value labels "' + textOf(labels[i].el) + '" and "' + textOf(labels[j].el) + '" overlap');
          }
        }
      }
    }
    checkThinAndEdge();
  });
  /* Copy slots mirror art.copy: the slot box must sit inside the canvas
     content box (canvas box minus border and padding) on both sides. */
  for (const { fig, plotEl, plotIndex } of figures) {
    const canvas = plotEl.closest('[role="img"]') ?? fig.querySelector('[role="img"]');
    if (!canvas) continue;
    const figureEl = canvas.closest('figure') ?? fig;
    const copy = [...figureEl.querySelectorAll('[data-art-copy]')]
      .find((el) => (el.closest('figure') === figureEl || el.closest('[data-chart]') === fig) && visible(el));
    if (!copy) continue;
    const canvasStyle = getComputedStyle(canvas);
    const canvasBox = rectOf(canvas);
    const contentLeft = canvasBox.left + (parseFloat(canvasStyle.borderLeftWidth) || 0) + (parseFloat(canvasStyle.paddingLeft) || 0);
    const contentRight = canvasBox.right - (parseFloat(canvasStyle.borderRightWidth) || 0) - (parseFloat(canvasStyle.paddingRight) || 0);
    if (!Number.isFinite(contentLeft) || !Number.isFinite(contentRight)) continue;
    for (const slot of [...copy.querySelectorAll('[data-art-slot]')].filter(visible)) {
      const box = rectOf(slot);
      if (box.left < contentLeft - TOL || box.right > contentRight + TOL) {
        out.push({
          rule: 'chart.copy-edge',
          plot: plotIndex,
          detail: 'copy slot "' + (slot.getAttribute('data-art-slot') || 'copy') + '" paints outside the canvas content box',
        });
      }
    }
  }
  return out;
})()`;

export function formatChartViolation(found: ChartViolation, at: string): string {
  return `${at}: chart #${String(found.plot + 1)} ${found.rule}: ${found.detail}`;
}
