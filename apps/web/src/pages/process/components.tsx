import type { SurfaceComponents } from '@merlin/surface';
import { Badge } from '@merlin/ui';
import { components as base } from '../../surfaces/registry';
import { ChunkHoundMark } from '../../components/ChunkHoundMark';
import { GroundingIllustration } from './GroundingIllustration';
import { HarnessIllustration } from './HarnessIllustration';
import { RoutingIllustration } from './RoutingIllustration';

function GroundingPartner() {
  return (
    <div className="grounding-partner">
      <ChunkHoundMark />
      <Badge variant="primary">Enabling infrastructure</Badge>
    </div>
  );
}

/* Why: this surface mounts the ChunkHound infrastructure lockup and grounding
   illustration without adding product-specific components to the shared kit.
   Other mounts keep the app host. */
export const processComponents: SurfaceComponents = {
  ...base,
  Mount: (context) => {
    if (context.props.island === 'grounding-partner') return <GroundingPartner />;
    if (context.props.island === 'grounding-illustration') return <GroundingIllustration />;
    if (context.props.island === 'routing-illustration') return <RoutingIllustration />;
    if (context.props.island === 'harness-illustration') return <HarnessIllustration />;
    return base.Mount(context);
  },
};
