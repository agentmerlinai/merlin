import { inlineRuns, linkRun, type Runs } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { callout, paragraph, prose, section, table } from '../runtime-helpers';

/* Tooling: host state and the surfaces over it. One writer (the API server)
   over one host-local SQLite database; REST, CLI, and MCP are adapters over
   that single write path, so harness presentation can vary while the verbs
   underneath cannot. */

/* sessionID is a harness field, not a repo symbol, so it takes an explicit
   code run; the backtick helper would trip the symbol claim gate. */
const OPENCODE_SHAPE: Runs = [
  ...inlineRuns('`general` and `explore` subagents beside `build` and `plan` primaries. Resume by `task_id` / '),
  { code: 'sessionID' },
  '. Current releases always run background.',
];

const HARNESS_ROWS = [
  ['Claude Code', { runs: inlineRuns('`Agent` — `description`, `prompt`, `subagent_type`, `run_in_background`') }, { runs: inlineRuns('`Explore`, `Plan`, and `general-purpose` built in. Foreground blocks; background returns `async_launched` and reports on completion. `SendMessage` resumes a finished agent with its history.') }],
  ['Codex', { runs: inlineRuns('`spawn_agent` — `task_name`, `message`, `agent_type`, `fork_turns`; `wait_agent`; `send_message` / `followup_task`; `interrupt_agent`') }, { runs: inlineRuns('Agents addressed by task name, such as `/root/task1`. Parallel threads under a configured cap. Built-in roles: `default`, `worker`, `explorer`.') }],
  ['OpenCode', { runs: inlineRuns('`task` — `description`, `prompt`, `subagent_type`; current releases: `subagent` — `agent`, `description`, `prompt`') }, { runs: OPENCODE_SHAPE }],
];

const SURFACE_ROWS = [
  ['REST API server', 'Sole writer', 'Management and automation; the contract every other surface consumes'],
  ['CLI', 'Via the API server', 'Operators and scripts; a thin client, no second write path'],
  ['MCP adapter', 'Via the API server', 'Harnesses at runtime; tools discovered over stdio locally or Streamable HTTP'],
];

export const runtimeTooling = defineNestedSurface({
  id: 'runtime-tooling',
  primaryAction: '/runtime/',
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
          eyebrow: 'Runtime · tooling',
          title: 'The host keeps state once. Everything else is an adapter.',
          lead: 'State lives in one host-local SQLite database, and exactly one process writes to it — the API server. The CLI and the MCP adapter reach that server, never the database, so any harness can drive Merlin reliably without a second write path to drift.',
        },
        children: [],
      },
      section('state', 'State', 'One writer. Atomic commits.', [
        prose('state-prose', [
          paragraph('Merlin runs on one host per agent, and its state fits that shape: a SQLite database on the host disk, in WAL mode. The API server is the only writer. It serializes every write through one process, so no two writers contend for the file, while WAL readers keep reading the last committed snapshot without blocking the writer. A transaction commits whole or not at all — a crash mid-write leaves the previous state, never a torn one.'),
          paragraph('There is no database server to install, secure, or keep alive beside the host: the API server speaks SQL to a file on its own disk. Durability is a named setting rather than a slogan — with `synchronous=FULL`, a committed transaction survives an operating-system crash and power loss, provided the filesystem honours flushes. What SQLite will not do is equally plain: one writer per database file, and WAL only between processes on the same host. Both constraints match a single-host runtime; neither is asked to stretch further.'),
        ]),
        callout('state-callout', 'One writer is the reliability mechanism.', [
          paragraph('Give the CLI or an MCP server direct access to the database and you have built a second writer — lock contention, divergent habits, and no single place where a write can be made atomic by construction. Funnelling every write through the API server is what makes the adapters safe to multiply.'),
        ]),
      ], 'Host-local SQLite: one writer, WAL readers, atomic commits, no database server to run.'),
      section('surfaces', 'Surfaces', 'Three adapters, one core.', [
        prose('surfaces-prose', [
          paragraph('The API server is the management surface: a REST API over the operations Merlin performs on its state — agents, snapshots, queue, routes. The CLI over it is a thin client for operators and scripts. The MCP adapter over it serves harnesses at runtime: a client discovers the tool set with `tools/list`, negotiates protocol version and capabilities at `initialize`, and invokes tools with JSON-Schema inputs, over stdio on the same machine or Streamable HTTP across the network.'),
          paragraph('Reliable communication is contractual, not hopeful. Idempotent methods and idempotency keys make a retried request safe instead of duplicated; health and readiness are reported separately, so a supervisor routes only to an instance that can actually serve; version is negotiated explicitly, so a mismatched client fails at handshake rather than mid-call. One core implementation sits under all three adapters, so behaviour cannot drift between the surface an operator uses and the surface a harness uses.'),
        ]),
        table('surfaces-table', 'Surface, writes, and audience', ['Surface', 'Writes', 'For'], SURFACE_ROWS),
      ], 'REST for management, the CLI for operators, MCP for harnesses — one core, three adapters.'),
      section('shaping', 'In your harness', 'Tool definitions shaped to the harness. Verbs unchanged.', [
        prose('shaping-prose', [
          paragraph('Harnesses delegate differently — in tool names, in fields, and in how waiting works. The MCP adapter meets each harness in its own vocabulary: a per-image profile chooses the server and tool names and descriptions the harness sees, so the tools in its prompt are shaped like the native calls. Presentation is profile-chosen; underneath, the broker verbs never change — `spawn`, `wait`, `message`, `stop` — and there is one spawn surface, never two.'),
          paragraph('That split is the point. A harness can be Pi, Claude Code, Codex, or a shell script with the CLI — each gets tool definitions it can call fluently, while Merlin keeps one delegation contract to implement, test, and secure. Harness registration belongs to Spawning; state sits behind the API server, and every surface over it stays thin.'),
          { kind: 'p', runs: ['For a proposed Rust agent loop that delegates child fan-out to this broker, see ', linkRun('/galahad/', 'Galahad SDK'), '. Galahad is MVP design only; no implementation exists yet.'] },
          { kind: 'p', runs: ['Per-harness registration, the blocked built-in spawner, and declared external environments: ', linkRun('/runtime/spawning/', 'Spawning'), '. Back to the ', linkRun('/runtime/', 'Runtime architecture'), ' — or into the numbers again in the ', linkRun('/runtime/routing/#queue-budget', 'Routing policy'), '.'] },
        ]),
        table('shaping-table', 'Native delegation surfaces per harness', ['Harness', 'Native delegation call', 'Shape and waiting'], HARNESS_ROWS),
      ], 'Names and descriptions adapt per profile; the broker verbs underneath never change.'),
    ],
  },
});

export default runtimeTooling;
