/* A state graph with two labelled exits and two return ties. The kind names
   a state machine; the loop flag closes each cycle. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'doc-states',
  kind: 'state',
  direction: 'DOWN',
  size: 'sm',
  alt: 'Idle advances to queued and running. A retry decision either returns to running or stops at failed.',
  caption: 'State diagrams use the same closed vocabulary; a loop tie closes a cycle.',
  nodes: [
    { id: 'idle', title: 'Idle', shape: 'stadium', role: 'human' },
    { id: 'queued', title: 'Queued', meta: 'waiting', icon: 'clock-countdown', role: 'control' },
    { id: 'running', title: 'Running', meta: 'active', icon: 'arrow-clockwise', role: 'control' },
    { id: 'retry', title: 'Retry?', shape: 'diamond', role: 'human' },
    { id: 'failed', title: 'Failed', shape: 'stadium', role: 'human' },
  ],
  edges: [
    { from: 'idle', to: 'queued' },
    { from: 'queued', to: 'running' },
    { from: 'running', to: 'retry' },
    { from: 'retry', to: 'running', label: 'retry', loop: true, channel: 'dashed', tone: 'accent' },
    { from: 'retry', to: 'failed', label: 'stop', arrow: 'none' },
  ],
};

export default spec;
