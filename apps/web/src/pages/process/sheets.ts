import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import type { NestedElement } from '@merlin/surface/source';

/* The sheets the process pages share. Design states what an artifact must carry;
   execution states what a gate must answer; the review gates state the rules every
   pass applies. The recipe lives once, so the pages cannot drift into different
   sheet shapes. */

/* The two artifacts the design phase produces. Each list is the artifact's
   required fields, in the order the spec reads: the last row is the gate. */
export const MILESTONE_FIELDS: SurfaceComponentProps['DefinitionList']['items'] = [
  { term: 'Adds', detail: 'the value and behaviors it delivers, not the files it touches', icon: 'puzzle-piece' },
  { term: 'Defers', detail: 'what moves to an earlier or later milestone, named explicitly', icon: 'clock-countdown' },
  { term: 'Attach', detail: 'the architecture, protocol, and design docs in scope', icon: 'file-text' },
  { term: 'Depends on', detail: 'what must land first; what can run in parallel', icon: 'plug' },
  { term: 'Acceptance', detail: 'a command or a number decides it, not a judgment call', icon: 'check-circle' },
];

export const MICRO_FIELDS: SurfaceComponentProps['DefinitionList']['items'] = [
  { term: 'Coherence', detail: 'one unit of work; no glue code to force the split', icon: 'cube' },
  { term: 'Scope', detail: 'what it adds, removes, and defers to another PR or milestone', icon: 'frame-corners' },
  { term: 'Budget', detail: 'spec ≤2k tokens, preferably 1k; PR ≤1k LOC, preferably 500', icon: 'coins' },
  { term: 'Estimate', detail: 'up front, from commit history and code shape', icon: 'scroll' },
  { term: 'Order', detail: 'what runs concurrently; what must wait', icon: 'arrows-horizontal' },
  { term: 'Acceptance', detail: 'a human and an agent check the same evidence', icon: 'check-circle' },
];

/* The execution phase has two human gates. Each sheet states what the human
   brings to the gate, not how to code: the spec is tested against main, the
   report against the PR's scope. */
export const SPEC_GATE_FIELDS: SurfaceComponentProps['DefinitionList']['items'] = [
  { term: 'Where', detail: 'on latest main, before the worktree exists' },
  { term: 'Question', detail: 'does the spec still describe the code as it is?' },
  { term: 'Fix', detail: 'inaccuracies and errors — the smallest correction that restores truth' },
  { term: 'Hold', detail: 'the length stays the same; the rest of the spec is untouched' },
  { term: 'Close', detail: 'when repeated grills stop finding drift' },
];

export const REPORT_GATE_FIELDS: SurfaceComponentProps['DefinitionList']['items'] = [
  { term: 'Where', detail: 'on the PR, after the review swarm' },
  { term: 'Question', detail: 'does the report make sense, and is every finding in scope?' },
  { term: 'Decide', detail: 'which findings are in scope; out-of-scope fixes are refused' },
  { term: 'Loop', detail: 'fix from step 4; usually 2–7 rounds' },
  { term: 'Exit', detail: 'update the cost stats and merge' },
];

/* The tag names how often the gate applies; the optional icon states the
   trigger without adding a second label. */
export const sheet = (
  id: string,
  title: string,
  badge: { label: string; icon?: SurfaceComponentProps['Badge']['icon'] },
  label: string,
  items: SurfaceComponentProps['DefinitionList']['items'],
): NestedElement => ({
  id: `${id}-sheet`,
  type: 'Stack',
  props: {},
  children: [
    {
      id: `${id}-head`,
      type: 'Cluster',
      props: { gap: 'tight' },
      children: [
        { id: `${id}-title`, type: 'Prose', props: { blocks: [{ kind: 'h3', text: title }] }, children: [] },
        { id: `${id}-tag`, type: 'Badge', props: { variant: 'plate', ...badge }, children: [] },
      ],
    },
    { id, type: 'DefinitionList', props: { label, variant: 'field', items }, children: [] },
  ],
});

/* Paired sheets are independent records, not columns of one table. Give each
   its own column: mutual rows do not share tracks, so their rules need not
   align. Use a Table when records share fields that need comparison. */
export const sheetGrid = (id: string, sheets: readonly NestedElement[]): NestedElement => ({
  id,
  type: 'Grid',
  props: { columns: 2 },
  children: [...sheets],
});
