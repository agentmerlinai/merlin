import { linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { callout, paragraph, prose, section, table } from '../runtime-helpers';

/* Lifecycle hooks. Merlin manages the agent lifecycle and nothing beyond
   it: external environments are declared in the profile, driven by async
   hooks from the API server, and owned end to end by the operator.
   Merlin holds no knowledge of what runs inside them — no platform, no
   resource model, no second API. The queueing page owns what a prepared
   environment unblocks; this page owns the hook itself. */

export const runtimeLifecycleHooks = defineNestedSurface({
  id: 'runtime-lifecycle-hooks',
  primaryAction: '/runtime/queueing/',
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
          eyebrow: 'Runtime · lifecycle hooks',
          title: 'Merlin fires the hook. Your systems do the rest.',
          lead: 'Decision: Merlin manages the agent lifecycle — and nothing beyond it. External environments are declared in the image profile and driven by lifecycle hooks from the API server. Merlin hosts none of them, provisions none of them, and knows nothing of what runs inside them.',
        },
        children: [],
      },
      section('decision', 'The decision', 'Declared in the profile. Owned by you.', [
        prose('decision-prose', [
          paragraph('An agent often needs more than its VM: a service, a dataset, a device, a machine that must already be running when the turn starts. The profile declares each such environment by name, hook endpoint, and scope — private to one agent, or shared by a family. That declaration is the whole of Merlin’s knowledge. There is no platform type, no resource model, and no provisioning API on Merlin’s side: the endpoint is yours, the systems behind it are yours, and what a hook triggers there is entirely your decision.'),
          paragraph('A child agent inherits the declarations and may only narrow them — drop an environment, tighten its scope — never widen them. The same narrow-only rule as secrets. Merlin sends intent per lifecycle transition; your endpoint turns intent into action in your own systems, by whatever means you choose.'),
        ]),
        { id: 'decision-figure', type: 'Diagram', props: { id: 'batch-lifecycle-hooks' }, children: [] },
      ]),
      section('contract', 'The hook contract', 'Async delivery. Idempotent handling. Status back.', [
        prose('contract-prose', [
          paragraph('Hooks fire out of band. The API server never waits inside a lifecycle transition: it records the desired state, delivers the hook, and advances only when your status callback reports that state reached. Delivery is at-least-once with retries, so the receiver must be idempotent — a repeated hook for the same key is a no-op success, never a second environment.'),
        ]),
        table('contract-table', 'What a hook carries, and what comes back', ['Field', 'Meaning'], [
          ['Event', '`prepare`, `pause`, `resume`, `drain`, or `teardown` — the lifecycle transition Merlin just took.'],
          ['Environment', 'Declaration name and scope: this agent only, or the family that shares it.'],
          ['References', 'The agents relying on the environment now, so a shared environment can count live users itself.'],
          ['Generation + idempotency key', 'Every desired-state change bumps the generation. The key makes retries safe: same key, same effect, once.'],
          ['Status callback', 'Reported state, generation it answers, an endpoint handle if the agent must reach the environment, and a reason on failure.'],
        ]),
        callout('contract-callout', 'Desired state is Merlin’s. Reported state is yours.', [
          paragraph('Merlin writes only the desired state. Your callback writes the reported state. A callback answering an older generation is stale and changes nothing — the environment reads as not ready until a current-generation report lands. Merlin never guesses readiness from a timeout.'),
        ]),
      ]),
      section('states', 'Prepare, pause, resume', 'Each transition, its hook, its wait.', [
        table('states-table', 'Lifecycle transition → hook → callback', ['Transition', 'Merlin sends', 'Merlin waits for'], [
          ['Agent declared', '`prepare`', 'Reported `prepared` at the current generation. Until then the turn-job is not claimable.'],
          ['Agent freezes at a turn boundary', '`pause`', 'Reported `paused`. A family-shared environment is paused only when its last live agent freezes or finishes.'],
          ['Agent resumes', '`resume`', 'Reported `resumed` (or `prepared`) before the turn proceeds.'],
          ['Agent finishes, or the run ends', '`drain`, then `teardown`', 'Reported `gone`. The agent record closes only then.'],
        ]),
        prose('states-prose', [
          paragraph('Pause and resume move with the agent’s own freeze cycle: a frozen agent’s private environment pauses with it and resumes with it, so neither side pays for the other’s wait. What pause means inside your systems — freeze, suspend, scale to zero, stop — is your choice. Merlin asks for the state, never for the mechanism.'),
        ]),
      ]),
      section('drain', 'Drain and teardown', 'Stop taking work. Finish. Confirm gone.', [
        prose('drain-prose', [
          paragraph('Drain is the bounded goodbye: your endpoint stops assigning new work to the environment, lets in-flight work finish or flush what it must, and reports `drained`. Teardown follows. Merlin sends teardown only after drain reports, or after the profile’s drain deadline passes — and records which happened. Your systems decide how long a drain may run; Merlin decides how long it will wait, and a breached deadline is a visible failure, never a silent kill.'),
          paragraph('Teardown completes on your confirmation, not on Merlin’s say-so. Send `gone` when nothing remains — no instance, no volume, no lease. Until that report lands, the environment sits in Terminating and the agent record stays open. If a confirmation never arrives, the naming and tags on your side are the sweep key: every resource your endpoint creates carries the environment’s idempotency key, so an orphan sweep finds and removes what a lost teardown left behind.'),
        ]),
      ], 'Your endpoint owns the goodbye. Merlin owns the record of it.'),
      section('failure', 'Where it breaks', 'Stuck is a state Merlin shows, not hides.', [
        prose('failure-prose', [
          paragraph('A hook can time out after succeeding, or fail before anything happened. Merlin resolves neither by guessing: it retries delivery under the same idempotency key and waits for status. Your endpoint answers the safe way — look up the environment by key before creating anything, and treat “already there, matching declaration” as success.'),
          paragraph('An endpoint that is down stalls only what depends on it. Agents needing the environment stay queued or paused, reported as waiting on that environment; agents that never declared it run unaffected. A paused environment that never resumes blocks its agents on the next claim, visibly, with your last reported reason attached. Retention is likewise yours: how long a paused environment may sit before you drop it is your policy, and Merlin learns of it only through the callbacks you send.'),
        ]),
        prose('failure-next', [
          { kind: 'p', runs: ['What a prepared environment unblocks — the queue, the claim, and the slot — is the next decision: ', linkRun('/runtime/queueing/', 'Queueing'), '.'] },
        ]),
      ]),
    ],
  },
});

export default runtimeLifecycleHooks;
