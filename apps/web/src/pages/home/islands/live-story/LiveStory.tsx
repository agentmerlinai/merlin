import { Illustration, compileIllustration } from '@merlin/ui';
import { LIVE_STORY } from './model';

/* The live-page story is one compiled scene, not an interactive workbench. */
export function LiveStory() {
  return (
    <div className="home-live">
      <Illustration drawing={compileIllustration(LIVE_STORY)} />
    </div>
  );
}
