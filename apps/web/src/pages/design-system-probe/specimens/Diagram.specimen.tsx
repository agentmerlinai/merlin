import { Diagram } from '@merlin/ui';
import homePipeline from '../../../diagrams/generated/home-pipeline';

/* Geometry is compiler output, never a hand-written prop. The probe reuses
   the home pipeline so the specimen stays honest to the diagram registry. */
export default function DiagramSpecimen() {
  return <Diagram diagram={homePipeline} caption="A typed surface lowers to a static page." />;
}
