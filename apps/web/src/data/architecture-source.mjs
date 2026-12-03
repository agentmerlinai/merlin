/* Build-time reader for the provider-abstraction documents. The docs stay the
   only source: this module turns their tables and lists into page data and
   fails on any shape drift. It performs no I/O, so the Vite `?raw` loader and
   the data test feed it the same text. */

const DESIGN = 'Provider-Abstraction.md';
const SPECS = 'specs/provider-abstraction';

/* The closed vocabulary every spec uses in its `Proof` line. The overview
   defines each kind; a new kind lands there or fails here. */
export const PROOF_KINDS = ['unit', 'protocol', 'property', 'guard'];

const clean = (value) =>
  value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*|__/g, '')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function sections(markdown) {
  const map = new Map();
  let current = null;
  for (const line of markdown.split('\n')) {
    const heading = /^#{2,3}\s+(.*)$/.exec(line);
    if (heading) {
      current = heading[1].trim();
      map.set(current, []);
    } else if (current) {
      map.get(current).push(line);
    }
  }
  return map;
}

function body(map, prefix) {
  for (const [heading, lines] of map) {
    if (heading.startsWith(prefix)) return lines.join('\n');
  }
  throw new Error(`missing document section "${prefix}"`);
}

function table(markdown, cleanCells = true) {
  const lines = markdown.split('\n');
  const start = lines.findIndex((line) => line.trim().startsWith('|'));
  if (start === -1) throw new Error('missing table');
  const rows = [];
  for (let index = start; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line.startsWith('|')) break;
    const cells = line.replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
    rows.push(cleanCells ? cells.map(clean) : cells);
  }
  if (rows.length < 2) throw new Error('table has no body');
  const columns = rows[0];
  for (const row of rows.slice(2)) {
    if (row.length !== columns.length) throw new Error('ragged table row');
  }
  return { columns, rows: rows.slice(2) };
}

function numbered(markdown) {
  const items = [];
  let current = null;
  for (const line of markdown.split('\n')) {
    const item = /^\s*\d+\.\s+(.*)$/.exec(line);
    if (item) {
      if (current) items.push(current);
      current = item[1];
    } else if (current && line.trim()) {
      current += ` ${line.trim()}`;
    } else if (current) {
      items.push(current);
      current = null;
    }
  }
  if (current) items.push(current);
  return items.map(clean);
}

function bullets(markdown) {
  const items = [];
  let current = null;
  for (const line of markdown.split('\n')) {
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item) {
      if (current) items.push(current);
      current = item[1];
    } else if (current && line.trim() && /^\s{2,}/.test(line)) {
      current += ` ${line.trim()}`;
    } else if (current) {
      items.push(current);
      current = null;
    }
  }
  if (current) items.push(current);
  return items.map(clean);
}

function afterLabel(markdown, label) {
  const at = markdown.indexOf(label);
  if (at === -1) throw new Error(`missing label "${label}"`);
  return markdown.slice(at + label.length);
}

function needsOf(markdown) {
  const line = /^\*\*Needs:\*\*\s*(.*)$/m.exec(markdown);
  if (!line) throw new Error('missing Needs line');
  if (/^none$/i.test(line[1].trim())) return [];
  const ids = [];
  for (const part of line[1].split(',').map((value) => value.trim())) {
    const linked = [...part.matchAll(/\[([A-I]\d+)\]\(/g)].map((match) => match[1]);
    if (linked.length === 2 && /\bto\b/.test(part)) {
      const [from, to] = linked;
      for (let n = Number(from.slice(1)); n <= Number(to.slice(1)); n += 1) ids.push(`${from[0]}${n}`);
    } else if (linked.length > 0) {
      ids.push(...linked);
    } else {
      throw new Error(`unlinked dependency "${part}"`);
    }
  }
  return ids;
}

/* `Proof` opens the Tests section so the roadmap can name the evidence kind
   without reading prose. One or two kinds name a mixed strategy; the order is
   canonical so a spec diff stays quiet. */
function proofOf(markdown) {
  const line = /^\*\*Proof:\*\*\s*(.+)$/m.exec(body(sections(markdown), 'Tests'));
  if (!line) throw new Error('missing **Proof:** line in Tests');
  const kinds = clean(line[1]).split(',').map((value) => value.trim());
  if (kinds.length < 1 || kinds.length > 2) throw new Error('Proof: name one or two kinds');
  for (const kind of kinds) {
    if (!PROOF_KINDS.includes(kind)) throw new Error(`Proof: unknown kind "${kind}"`);
  }
  if (new Set(kinds).size !== kinds.length) throw new Error('Proof: duplicate kind');
  const canonical = [...kinds].sort((a, b) => PROOF_KINDS.indexOf(a) - PROOF_KINDS.indexOf(b));
  if (kinds.join() !== canonical.join()) throw new Error('Proof: kinds out of canonical order');
  return kinds;
}

/* The Tests prose is the check list a reviewer reads. One sentence is one
   check; the roadmap renders them, so the spec states behaviour, not intent.
   Backticks survive so a symbol renders as code, not as prose. */
function checksOf(markdown) {
  const section = body(sections(markdown), 'Tests')
    .replace(/^\*\*Proof:\*\*.*$/m, '')
    .replace(/\*\*Size note:\*\*[\s\S]*$/, '');
  const prose = section
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*|__/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const checks = prose.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (checks.length === 0) throw new Error('missing test checks');
  return checks;
}

function goalOf(markdown) {
  const section = /^## Goal\s*\n([\s\S]*?)(?=\n## )/m.exec(markdown);
  if (!section) throw new Error('missing Goal section');
  const paragraph = section[1].trim().split(/\n\s*\n/)[0];
  return clean(paragraph);
}

const OWNER_SENTENCE = /\b(?:adds?|owns?)\b/i;

/* `Out of scope` states the deferred surface, then the owners that close it:
   "Cache, prompt retention. F3, G1, H1 to H4 add them." That closing sentence
   is the roadmap's forward link. An owner list may cite an earlier spec for
   context; the caller keeps only the owners that land later. */
function outOfScopeOf(markdown) {
  const sentences = clean(body(sections(markdown), 'Out of scope'))
    .split(/(?<=\.)\s+/)
    .filter(Boolean);
  const last = sentences.length - 1;
  if (!OWNER_SENTENCE.test(sentences[last])) return { missing: sentences.join(' '), next: [] };
  if (sentences.slice(0, last).some((sentence) => OWNER_SENTENCE.test(sentence))) {
    throw new Error('Out of scope: the owner sentence must be last');
  }
  const missing = sentences.slice(0, last).join(' ');
  if (!missing) throw new Error('Out of scope: the owner sentence names no gap');
  const owners = /^(.*?)\s+(?:adds?|owns?)\b/i.exec(sentences[last])?.[1];
  if (!owners) throw new Error('Out of scope: unparsed owner sentence');
  const next = [];
  for (const part of owners.split(/\s*(?:,|\band\b)\s*/).filter(Boolean)) {
    const range = /^([A-I])(\d+)\s+to\s+(?:[A-I])?(\d+)$/.exec(part);
    if (range) {
      for (let n = Number(range[2]); n <= Number(range[3]); n += 1) next.push(`${range[1]}${n}`);
    } else if (/^[A-I]\d+$/.test(part)) {
      next.push(part);
    } else {
      throw new Error(`Out of scope: unparsed owner "${part}"`);
    }
  }
  return { missing, next };
}

function expandSpecs(cell) {
  const ids = [];
  for (const part of cell.split(',').map((value) => value.trim())) {
    const range = /^([A-I])(\d+)–(?:[A-I])?(\d+)$/.exec(part);
    if (range) {
      for (let n = Number(range[2]); n <= Number(range[3]); n += 1) ids.push(`${range[1]}${n}`);
    } else if (/^[A-I]\d+$/.test(part)) {
      ids.push(part);
    } else {
      throw new Error(`unknown milestone spec "${part}"`);
    }
  }
  return ids;
}

function lineCount(value, label) {
  const text = clean(value);
  if (!text) throw new Error(`${label}: missing line count`);
  const count = Number(text);
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`${label}: invalid line count "${value}"`);
  }
  return count;
}

function readLedger(overview) {
  const rows = table(body(sections(overview), 'Ledger'), false).rows;
  const byId = new Map();
  const order = [];
  const totals = new Map();
  for (const [first, concern, codeCell, testCell] of rows) {
    const code = lineCount(codeCell, `ledger ${clean(first)} code`);
    const tests = lineCount(testCell, `ledger ${clean(first)} tests`);
    const group = /^\*\*([A-I])\s/.exec(first);
    if (group) {
      totals.set(group[1], { code, tests });
      continue;
    }
    const id = /^([A-I]\d+)/.exec(clean(first))?.[1];
    const file = /\(([^)]+\.md)\)/.exec(first)?.[1];
    if (!id || !file) throw new Error(`bad ledger row "${first}"`);
    byId.set(id, { id, concern: clean(concern), code, tests, loc: code + tests, file });
    order.push(id);
  }
  return { byId, order, totals };
}

function readSpecs(specs, ledger) {
  const byId = new Map();
  const rank = new Map(ledger.order.map((id, index) => [id, index]));
  for (const id of ledger.order) {
    const entry = ledger.byId.get(id);
    const key = Object.keys(specs).find((path) => path.endsWith(`/${entry.file}`));
    if (!key) throw new Error(`missing spec file ${entry.file}`);
    const markdown = specs[key];
    const title = new RegExp(`^#\\s+${id}\\s+(.*)$`, 'm').exec(markdown)?.[1];
    if (!title) throw new Error(`${entry.file}: missing title`);
    const { missing, next } = outOfScopeOf(markdown);
    for (const owner of next) {
      if (!ledger.byId.has(owner)) throw new Error(`${entry.file}: unknown owner ${owner}`);
    }
    byId.set(id, {
      id,
      concern: entry.concern,
      code: entry.code,
      tests: entry.tests,
      loc: entry.loc,
      title: clean(title),
      needs: needsOf(markdown),
      proof: proofOf(markdown),
      checks: checksOf(markdown),
      goal: goalOf(markdown),
      missing,
      next: next.filter((owner) => rank.get(owner) > rank.get(id)),
      path: `${SPECS}/${entry.file}`,
    });
  }
  return byId;
}

function readOrderNotes(overview) {
  const notes = new Map();
  const block = afterLabel(overview, 'Internal order:').split('\n## ')[0];
  for (const item of bullets(block)) {
    const match = /^([A-I]):\s*(.*)$/.exec(item);
    if (match) notes.set(match[1], match[2]);
  }
  return notes;
}

function readMilestones(overview, specs, ledger, orderNotes, exits) {
  const rows = table(body(sections(overview), 'Milestones')).rows;
  const list = rows.map(([order, name, specsCell, entryNeeds]) => {
    const ids = expandSpecs(specsCell);
    const entryNeedsIds = /^none$/i.test(entryNeeds) ? [] : expandSpecs(entryNeeds);
    const letters = [...new Set(ids.map((id) => id[0]))];
    const names = name.includes('∥') ? name.split('∥').map((value) => value.trim()) : [name];
    const lanes = letters.map((letter, index) => ({
      letter,
      name: names[index] ?? names[0],
      note: orderNotes.get(letter) ?? '',
      specs: ids.filter((id) => id[0] === letter).map((id) => specs.get(id)),
    }));
    const list = ids.map((id) => {
      const spec = specs.get(id);
      if (!spec) throw new Error(`milestone ${order}: unknown spec ${id}`);
      return spec;
    });
    const code = list.reduce((sum, spec) => sum + spec.code, 0);
    const tests = list.reduce((sum, spec) => sum + spec.tests, 0);
    const proof = PROOF_KINDS
      .map((kind) => ({ kind, count: list.filter((spec) => spec.proof.includes(kind)).length }))
      .filter((entry) => entry.count > 0);
    const checks = list.reduce((sum, spec) => sum + spec.checks.length, 0);
    const loc = code + tests;
    const ledgerCode = letters.reduce((sum, letter) => sum + (ledger.totals.get(letter)?.code ?? 0), 0);
    const ledgerTests = letters.reduce((sum, letter) => sum + (ledger.totals.get(letter)?.tests ?? 0), 0);
    if (code !== ledgerCode) throw new Error(`milestone ${order}: ${code} code != ledger ${ledgerCode}`);
    if (tests !== ledgerTests) throw new Error(`milestone ${order}: ${tests} tests != ledger ${ledgerTests}`);
    return {
      order: Number(order),
      name,
      entryNeeds,
      entryNeedsIds,
      exit: exits.get(Number(order)) ?? '',
      lanes,
      specs: list,
      proof,
      checks,
      code,
      tests,
      loc,
      unlocks: null,
    };
  });
  /* A milestone's part of the next one's entry needs is the handover the
     reader sees: the rest already landed in earlier milestones. */
  list.forEach((milestone, index) => {
    const next = list[index + 1];
    if (!next) return;
    const ids = next.entryNeedsIds.filter((id) =>
      milestone.specs.some((spec) => spec.id === id)
    );
    if (ids.length === 0) {
      throw new Error(`milestone ${milestone.order}: hands nothing to milestone ${next.order}`);
    }
    milestone.unlocks = { order: next.order, ids };
  });
  return list;
}

function readExits(design) {
  const rows = table(body(sections(design), '16. Milestones')).rows;
  return new Map(rows.map(([order, , exit]) => {
    if (!exit) throw new Error(`milestone ${order}: missing exit criteria`);
    return [Number(order), exit];
  }));
}

function readSpecTemplate(overview) {
  const line = /Every spec file holds these sections, in this order:\s*(.*?)\./.exec(overview);
  if (!line) throw new Error('missing spec template');
  return line[1].split('·').map(clean).filter(Boolean);
}

/* The document states its own stage. The page badges that line, so a revision
   bump lands on the page or fails here, never as stale copy. */
function readStatus(markdown) {
  const match = /^\*\*Status:\*\*\s*(.+)$/m.exec(markdown);
  if (!match) throw new Error('design doc: missing **Status:** line');
  return match[1].trim();
}

function readDocData(design, overview) {
  const doc = sections(design);
  const scope = table(body(doc, '4. Scope'));
  const success = bullets(afterLabel(body(doc, '1. Summary'), '**What success looks like:**'));
  return {
    status: readStatus(design),
    gaps: numbered(body(doc, '2.1 The gap')),
    forces: table(body(doc, '2.2 Forces and trade-offs')),
    principles: numbered(body(doc, '3. Design principles')),
    inScope: scope.rows.map(([inside]) => inside),
    outOfScope: scope.rows.map(([, outside]) => outside),
    runtimeMatrix: table(body(doc, '4.3 Runtime matrix')),
    layers: table(body(doc, '5.1 Layer responsibilities')),
    dependencyRules: numbered(body(doc, '5.2 Dependency rules')),
    packageLayout: table(body(doc, '5.3 Package layout')),
    runtimeFlow: numbered(body(doc, '5.4 Runtime flow')),
    kinds: table(body(doc, '6.1 Model kinds')),
    caches: table(body(doc, '8. Caching')),
    invariants: table(body(doc, '13. Invariants')),
    constraints: table(body(doc, '14. Constraints')),
    testing: bullets(body(doc, '15. Testing')),
    rejected: table(body(doc, 'Appendix D: Rejected alternatives')),
    success,
    prRules: numbered(body(sections(overview), 'PR rules')),
    specTemplate: readSpecTemplate(overview),
    docs: { design: DESIGN, specs: SPECS },
  };
}

export function buildArchitectureData({ design, overview, specs }) {
  const ledger = readLedger(overview);
  const specById = readSpecs(specs, ledger);
  const milestones = readMilestones(
    overview,
    specById,
    ledger,
    readOrderNotes(overview),
    readExits(design)
  );
  const planned = milestones.flatMap((milestone) => milestone.specs.map((spec) => spec.id));
  if (planned.length !== ledger.order.length) {
    throw new Error(`milestones list ${planned.length} specs; ledger lists ${ledger.order.length}`);
  }
  for (const id of ledger.order) {
    if (!planned.includes(id)) throw new Error(`spec ${id} has no milestone`);
    const spec = specById.get(id);
    for (const need of spec.needs) {
      if (!specById.has(need)) throw new Error(`${id} needs unknown spec ${need}`);
    }
  }
  const codeTotal = ledger.order.reduce((sum, id) => sum + specById.get(id).code, 0);
  const testTotal = ledger.order.reduce((sum, id) => sum + specById.get(id).tests, 0);
  const locTotal = codeTotal + testTotal;
  if (ledger.order.length !== 44) throw new Error(`expected 44 specs, found ${ledger.order.length}`);
  if (locTotal !== 14550) throw new Error(`expected 14,550 LOC, found ${locTotal}`);
  return {
    packageName: '@merlin/ai',
    specCount: ledger.order.length,
    codeTotal,
    testTotal,
    testShare: Math.round((testTotal / locTotal) * 100),
    locTotal,
    averageLoc: Math.round(locTotal / ledger.order.length),
    milestones,
    ...readDocData(design, overview),
  };
}
