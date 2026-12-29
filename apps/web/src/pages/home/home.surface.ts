import { defineNestedSurface, type NestedElement } from '@merlin/surface/source';
import { repo, spotListDiscountPercent } from '../../data/project.ts';
import { DOCUMENTS } from '../../docs/plan.ts';

/* Why: the homepage tells one story in five beats — deadline slack spent
   on batch pricing and fleet density, disposable hosts under a checkpoint
   that outlives them, zero standing secrets, and transparent compatibility
   with the reader's harness and Docker image — then opens and closes on the
   same GitHub-star and docs pair. It names no "Kubernetes" or "orchestrator":
   the reader gets the shape without the jargon. Detail lives on /runtime/; numbers come from the one
   cost model and the shared Spot list constants in data/project.ts, so the home
   cannot drift from the routing & cost or durability pages. */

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
                  title: 'Turn deadline slack into lower cost per job.',
                  lead: 'Merlin is the control plane for non-interactive agent factories: deferrable inference at Batch prices, fleets larger than RAM on hosts you can afford to lose, and live credentials kept outside the sandbox — your harnesses and images unchanged.',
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
          title: 'Spend deadline slack, not live rates.',
          lead: 'Non-interactive work tolerates hours, not seconds. Merlin routes each deferrable call to the Batch API — up to 50% cheaper — and multiplexes the frozen sessions behind it, so one host carries a fleet larger than its RAM. Urgency, pricing, and cache warmth decide the route.',
        },
        [{ id: 'saving-figure', type: 'Mount', props: { island: 'cost-cut' }, children: [] }],
      ),
      section(
        'durability',
        {
          eyebrow: '02 · Disposable hosts',
          title: 'Lose the host. Keep the agent.',
          lead: `Run factories on Spot — up to ${spotListDiscountPercent.aws}% off.* When a host is reclaimed, Merlin resumes the agent elsewhere: no re-runs, no lost turns.`,
        },
        [{ id: 'durability-figure', type: 'Mount', props: { island: 'disposable-hosts' }, children: [] }],
      ),
      section(
        'security',
        {
          eyebrow: '03 · Zero standing secrets',
          title: 'No live keys inside the agent.',
          lead: 'Factory agents run unattended and tool-using, so they carry no live credential. Each runs in its own microVM — own kernel, private writable storage — and the host swaps real keys in on the wire.',
        },
        [{ id: 'security-figure', type: 'Mount', props: { island: 'sealed-lockers' }, children: [] }],
      ),
      section(
        'compat',
        {
          eyebrow: '04 · Compatibility',
          title: 'Your harness sees a live API.',
          lead: 'Bring your agent harnesses and container images unchanged. Merlin runs them in isolated environments and routes compatible model requests underneath — format and timing preserved, nothing to rebuild.',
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
