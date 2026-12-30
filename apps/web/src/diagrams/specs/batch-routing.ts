/* The wire-gap Decision-A pipeline on the wire. Model stays fixed. Wire features
   condition a baked gap survival model; every candidate route + write TTL is
   priced on turn 1 and rolled out under one common base policy mu over physical
   cache-pool wall lives. A pool-switch charge plus margin gate against the best
   candidate on the incumbent pool decides whether a pool change is justified.
   Pure dollar objective: no warmer, no latency shadow price, no deadline penalty. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'batch-routing',
  kind: 'flow',
  direction: 'DOWN',
  size: 'md',
  alt: 'A model request arrives on the wire; the model never changes. Merlin reads three pause facts: user or tool trigger, previous pause band, and typical pause band. Each physical cache pool carries its remaining life, and each route plus cache write TTL option is priced on turn one. All options are then simulated for twelve future turns under one shared reference playbook (base policy mu), plus a capped tail. A switch gate compares the global cheapest option against the best option on the current pool: switch pools only if it wins by more than the margin after the switch charge. Only this turn commits; the next request re-solves from scratch. Pure dollar objective.',
  caption: 'What happens per request: price options on their pools, simulate one shared playbook ahead, commit this turn only. Switch pools only when savings clear the switch charge plus margin.',
  nodes: [
    { id: 'wire', title: 'Request on wire', meta: 'Model unchanged', icon: 'lightning', role: 'product' },
    { id: 'feat', title: 'Read the pause', meta: '3 simple bands', icon: 'database', role: 'control' },
    { id: 'pools', title: 'Price each option', meta: 'Pool life & cost', icon: 'hard-drive', role: 'control' },
    { id: 'mu', title: 'Simulate ahead', meta: '12 turns · μ 6t', icon: 'clock-countdown', role: 'control' },
    { id: 'gate', title: 'Switch gate', shape: 'diamond', icon: 'git-fork', role: 'control' },
    { id: 'stay', title: 'Stay on pool', meta: 'Best on pool', icon: 'shield-check', role: 'product' },
    { id: 'move', title: 'Switch pool', meta: 'Commit turn 1', icon: 'arrows-horizontal', role: 'product' },
  ],
  edges: [
    { from: 'wire', to: 'feat' },
    { from: 'feat', to: 'pools' },
    { from: 'pools', to: 'mu' },
    { from: 'mu', to: 'gate' },
    { from: 'gate', to: 'stay', label: 'below margin' },
    { from: 'gate', to: 'move', label: 'clears margin' },
  ],
};

export default spec;
