import { Illustration } from '@merlin/ui';
import { PROBE_DRAWING } from './illustration-fixture';

/* The drawing is a compiled contract, never a hand-written prop. The specimen
   reuses the shared probe scene so the render is honest to the compiler. */
export default function IllustrationSpecimen() {
  return <Illustration drawing={PROBE_DRAWING} />;
}
