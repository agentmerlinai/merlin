/* One bounded caller validate, drawn twice in sequence so the cap is a place in
   the drawing, not a loop back edge: a second failure reaches the exhausted
   terminal instead of resubmitting again. Every diamond exit is labelled. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'galahad-contract-gate',
  kind: 'flow',
  direction: 'DOWN',
  size: 'md',
  alt: 'A model classifier proposes an untrusted Value. Galahad runs the caller-supplied validate over caller context: on pass the payload goes to calling code, on fail the caller\'s issues return as a Rejected tool result and a repair prompt restates the violations plus the still-valid facts the caller context owns. The model resubmits as pass two of two and the same caller validate runs again: on pass the payload goes to calling code, on fail the bounded cap of two passes is exhausted and the run ends without a third proposal. There is no open-ended loop; Galahad vouches only that the caller\'s validate passed — calling code decides use.',
  caption: 'Galahad runs your validate. Your code decides what the payload means.',
  nodes: [
    { id: 'propose', title: 'Model proposes', meta: 'Value · untrusted', icon: 'chat-circle', role: 'classifier' },
    { id: 'validate', title: 'Caller validate?', shape: 'diamond', icon: 'shield-check', role: 'control' },
    { id: 'trusted', title: 'Payload to caller', shape: 'stadium', icon: 'check-circle', role: 'control' },
    { id: 'repair', title: 'Repair prompt', meta: 'Rejected · valid facts', icon: 'pencil-simple', role: 'control' },
    { id: 'resubmit', title: 'Model resubmits', meta: 'pass 2 of 2', icon: 'chat-circle', role: 'classifier' },
    { id: 'validate2', title: 'Caller validate?', shape: 'diamond', icon: 'shield-check', role: 'control' },
    { id: 'exhausted', title: 'Exhausted', shape: 'stadium', icon: 'x', role: 'control' },
  ],
  edges: [
    { from: 'propose', to: 'validate' },
    { from: 'validate', to: 'trusted', label: 'pass' },
    { from: 'validate', to: 'repair', label: 'fail · Rejected' },
    { from: 'repair', to: 'resubmit', label: 'repair prompt' },
    { from: 'resubmit', to: 'validate2' },
    { from: 'validate2', to: 'trusted', label: 'pass' },
    { from: 'validate2', to: 'exhausted', label: 'fail · cap 2' },
  ],
};

export default spec;
