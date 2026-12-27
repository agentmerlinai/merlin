import { defineNestedSurface, type NestedElement } from '@merlin/surface/source';
import { repo } from '../../data/project.ts';
import { DOCUMENTS } from '../../docs/plan.ts';

/* Why: the homepage tells one story in four beats — the fleet frame, the
   batch discount, the quartermaster's lockers, and transparent compatibility
   with the reader's harness and Docker image — then opens and closes on the
   same GitHub-star and docs pair. It names no "Kubernetes" or "orchestrator":
   the reader gets the shape without the jargon. Detail lives on /runtime/; numbers come from the one
   cost model so the home cannot drift from the cost-model page. */

const header = (
  id: string,
  level: 1 | 2 | 3,
  copy: { eyebrow?: string; title: string; lead?: string },
): NestedElement => ({
  id,
  type: 'Header',
  props: { level, ...copy, measure: 'reading' },
  children: [],
});

const section = (
  id: string,
  copy: { eyebrow?: string; title: string; lead?: string },
  body: NestedElement[],
): NestedElement => ({
  id,
  type: 'Section',
  props: { id },
  children: body,
  slots: { header: [header(`${id}-header`, 2, copy)] },
});

/* One pair for both slots: header and footer send the reader to the same
   two doors, so the story cannot drift between its opening and its close.
   The docs door names the first root document from the plan order, the same
   derivation the retired hub redirect uses. */
const docsDoor = DOCUMENTS[0]?.path;
if (!docsDoor) throw new Error('home surface: the plan names no first document');
const actions = (id: string): NestedElement => ({
  id,
  type: 'CTAGroup',
  props: {
    primary: { label: 'Star on GitHub', href: repo.star, icon: 'github' },
    secondary: { label: 'Read the docs', href: docsDoor },
  },
  children: [],
});

export const home = defineNestedSurface({
  id: 'home',
  primaryAction: docsDoor,
  root: {
    id: 'page',
    type: 'PageFrame',
    props: {},
    children: [
      {
        id: 'top',
        type: 'Hero',
        props: { id: 'top', emphasis: 'visual' },
        children: [],
        slots: {
          copy: [
            {
              id: 'top-copy',
              type: 'Stack',
              props: {},
              children: [
                header('top-header', 1, {
                  title: 'Keep your stack. Cut the bill. Cage the agent.',
                  lead: 'Your tools. Your images. Safer agents, smaller bill — nothing to rebuild.',
                }),
                actions('top-actions'),
              ],
            },
          ],
          visual: [{ id: 'top-source', type: 'Mount', props: { island: 'mark-orbit' }, children: [] }],
        },
      },
      section(
        'batch',
        {
          eyebrow: '01 · Lower inference costs',
          title: 'Pay less when work can wait.',
          lead: 'Merlin will automatically choose between live and batch inference for each model call. It will weigh urgency, pricing, and cache reuse to select the route expected to cost less.',
        },
        [{ id: 'saving-figure', type: 'Mount', props: { island: 'cost-cut' }, children: [] }],
      ),
      section(
        'security',
        {
          eyebrow: '02 · Isolated agents',
          title: 'Keep each agent contained.',
          lead: 'Merlin will run each agent in its own microVM, with a separate kernel and private writable storage. Your keys will stay outside the agent’s environment.',
        },
        [{ id: 'security-figure', type: 'Mount', props: { island: 'sealed-lockers' }, children: [] }],
      ),
      section(
        'compat',
        {
          eyebrow: '03 · Compatibility',
          title: 'Keep the tools you already use.',
          lead: 'Bring your agent harnesses and container images. Merlin is designed to run them in isolated environments and route compatible model requests without changing your image.',
        },
        [{ id: 'compat-figure', type: 'Mount', props: { island: 'compat-wall' }, children: [] }],
      ),
      {
        id: 'close',
        type: 'PageHeader',
        props: {
          id: 'close',
          level: 2,
          spacing: 'close',
          eyebrow: 'Open source',
          title: 'Built in the open.',
          lead: 'Explore the code and the plans behind Merlin. Follow its development, share feedback, and contribute on GitHub.',
          measure: 'reading',
        },
        children: [
          actions('close-actions'),
        ],
        slots: {
          aside: [{ id: 'close-mark', type: 'Mount', props: { island: 'close-mark' }, children: [] }],
        },
      },
    ],
  },
});

export default home;
