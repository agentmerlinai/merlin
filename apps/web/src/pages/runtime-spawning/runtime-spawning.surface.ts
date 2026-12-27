import { inlineRuns, linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { paragraph, prose, section, table } from '../runtime-helpers';

/* Decision 3: spawning. Built-in spawners are threads and cannot freeze or
   bill separately, so the image disables them and every spawn becomes a
   turn-job through the host broker. */

export const runtimeSpawning = defineNestedSurface({
  id: 'runtime-spawning',
  primaryAction: '/runtime/lifecycle-hooks/',
  frame: 'document',
  root: {
    id: 'page',
    type: 'PageFrame',
    props: {},
    children: [
      {
        id: 'top',
        type: 'PageHeader',
        props: {
          id: 'top',
          level: 1,
          spacing: 'hero',
          eyebrow: 'Runtime · spawning',
          title: 'One VM per agent. Agents still spawn agents.',
          lead: 'Decision: a built-in sub-agent is a thread in the parent loop — one memory space, one freeze unit, no slot of its own. Any child that must freeze, resume, or bill separately gets its own VM.',
        },
        children: [],
      },
      section('spawning', 'The spawner', 'Built-in spawner off. Orchestrator tools on.', [
        prose('spawning-prose', [
          paragraph('The image disables the built-in spawner and registers the orchestrator’s MCP tools instead, allowed by name. Same entrypoint. Only delegation leaves the process.'),
        ]),
        table('agents-harness-table', 'Harness compatibility: built-in spawner off, orchestrator tools in', ['Harness', 'Built-in spawner off', 'Orchestrator tools in'], [
          ['Claude Code', { runs: inlineRuns('A deny rule removes the `Agent` tool from the model’s context in every permission mode; a depth setting stops nesting.') }, 'Image-side MCP registration, loaded exclusively in headless runs; orchestrator tools allowed by name.'],
          ['Codex', { runs: inlineRuns('`agents.enabled` off, both `multi_agent` features off, pinned where a repo config cannot re-enable them.') }, { runs: inlineRuns('`[mcp_servers]` entry in the image config, required — a missing broker fails startup closed.') }],
          ['Pi and shell harnesses', 'No core spawner to remove: ship no sub-agent package, exclude the tool if one was installed.', { runs: inlineRuns('`mcp.json` registration — or the CLI twin over the same guest socket.') }],
        ]),
        prose('spawning-prose-2', [
          paragraph('Fail-closed: if the orchestrator tools cannot load, the harness stops at startup — no fallback to built-in threads. The image build must prove the tool list: no built-in spawner, orchestrator tools answer. Presentation is profile-chosen per image (server and tool names; `spawn` / `wait` or one sync delegate); broker verbs never change, and there is one spawn surface, never two.'),
        ]),
        { id: 'agents-spawn', type: 'Mount', props: { island: 'runtime-spawn-illustration' }, children: [] },
      ]),
      section('external', 'External environments', 'Declared in the profile. Prepared by hook, never hosted here.', [
        prose('agents-external-prose', [
          paragraph('An image profile may declare external environments the agent needs — shared by a family, or private to one agent. Merlin hosts none of them and knows nothing of what runs inside them. As the managed agent lifecycle changes, the API server fires lifecycle hooks at the declared endpoints: prepare, pause, resume, drain, teardown. The environment’s owner acts in its own systems and reports status back; a turn-job is claimable only once the environment reports prepared. A child inherits the declarations and may only narrow them — the same narrow-only rule as secrets.'),
        ]),
        prose('spawning-hooks-link', [
          { kind: 'p', runs: ['The full contract: ', linkRun('/runtime/lifecycle-hooks/', 'Lifecycle hooks'), '.'] },
        ]),
        {
          id: 'agents-steps',
          type: 'NumberedList',
          props: {
            label: 'What the figure does not show',
            items: [
              'One channel. The in-guest proxy forwards the call over the control port (vsock; virtio-socket on macOS, one fixed port per service). Freeze resets the transport: the daemon reconnects and replays unacked calls under the same idempotency key. The host authenticates by VM instance.',
              'Budgets and deadlock. The broker caps depth, live nodes, parallel branches, and deadline; over budget, spawn rejects. A blocking wait freezes the parent and frees its slot — a parent holding the last slot while its child needs one would wait forever (see Queueing).',
              'The child. A fresh boot from the sealed image by default, or a fork of the parent snapshot and home disk under a new identity where the profile says so. Its own VM, kernel, private home disk, and slot; the read-only root stays shared.',
              'Secrets and join. Secret names are inherited and narrow-only: a child may drop names, never widen them; the host still swaps on the wire (see Isolation). The broker stores the exit record before freeing the slot, then resumes the parent: status inline, large artifacts by reference.',
            ],
          },
          children: [],
        },
        prose('spawning-next', [
          { kind: 'p', runs: ['What a freed slot does next — and what caps the running set — is decided in ', linkRun('/runtime/queueing/', 'Queueing'), '.'] },
        ]),
      ]),
    ],
  },
});

export default runtimeSpawning;
