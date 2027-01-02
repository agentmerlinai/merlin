import { defineNestedSurface, type NestedElement } from '@merlin/surface/source';
import { repo, spotListDiscountPercent } from '../../data/project.ts';
import { DOCUMENTS } from '../../docs/plan.ts';

/* Why: the homepage tells one story in five beats — an operator routing
   policy with catalog-backed policy scenarios, resilient hosts under a
   checkpoint that outlives them, zero standing secrets, and transparent
   compatibility with the reader's harness and Docker image — then opens and
   closes on the same GitHub-star and docs pair. It names no "Kubernetes" or
   "orchestrator": the reader gets the shape without the jargon. Detail lives
   on /runtime/; numbers come from the one catalog comparison and the shared
   Spot list constants in data/project.ts, so the home cannot drift from the
   routing policy or durability pages. */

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
                  title: 'Cheaper agents. Sealed sandboxes. Factory magic.',
                  lead: 'An agent factory runtime with an operator routing policy: declare provider, model, tier, and cache TTL in YAML. Survives lost Spot hosts. Zero standing secrets.',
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
          eyebrow: '01 · Lower cost per job',
          title: 'The right model and route. Your call.',
          lead: 'A generic harness tunes defaults for a generic workload. Your mix of main-loop turns, subagents, and reviews has its own shape. Tuning routing to that shape closes the gap between default spend and what the work costs.',
        },
        [
          { id: 'saving-figure', type: 'Mount', props: { island: 'cost-cut' }, children: [] },
        ],
      ),
      section(
        'durability',
        {
          eyebrow: '02 · Lose the host',
          title: 'Lose the host. Keep the agent.',
          lead: `Spot machines cost up to ${spotListDiscountPercent.aws}% less at list prices, and the cloud can take them back. With Merlin, a reclaim is a pause: another host resumes the agent with files and state intact. Waiting agents sit on disk, not in RAM.`,
        },
        [{ id: 'durability-figure', type: 'Mount', props: { island: 'disposable-hosts' }, children: [] }],
      ),
      section(
        'security',
        {
          eyebrow: '03 · Zero standing secrets',
          title: 'No live keys inside the agent.',
          lead: 'Behind one sandbox boundary, each agent runs in its own virtual machine with placeholders, not keys. The host adds real credentials only for approved services. A compromised agent has nothing to steal.',
        },
        [{ id: 'security-figure', type: 'Mount', props: { island: 'sealed-lockers' }, children: [] }],
      ),
      section(
        'compat',
        {
          eyebrow: '04 · Compatibility',
          title: 'Adopt it today, not next quarter.',
          lead: 'A harness-agnostic runtime for your existing stack: keep your harnesses, prompts, tools, images, and bills. Plug in your existing keys — nothing to rebuild.',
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
