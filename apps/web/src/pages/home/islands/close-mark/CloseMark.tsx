import { ArtScene } from '@merlin/ui';
import { BrandMarkParts } from '../../../../components/BrandMark';
import { useReveal } from '../reveal';

/* Closing bookend, inverse of the hero: hero orbiters sweep forever and the
   whole mark rocks; here one orbiter lands, the hat alone tips, the rings
   align, and the emblem rests still (see .close-mark in styles.css). The hat
   keeps its own group so it animates alone; the shared reveal keeps the
   final pose as the no-JS/reduced-motion state. */

export function CloseMark() {
  /* Settle-gated: the farewell plays after scrolling stops, not mid-pass. */
  const { ref, phase } = useReveal<HTMLDivElement>(0.35, { settle: true });
  return (
    <div ref={ref} className="close-mark" data-phase={phase}>
      <div className="orbit-frame">
        <ArtScene label="Merlin mark framed by two aligned orbit rings with a landed orbiter dot above its hat" framed={false}>
          <div className="orbit">
            <span className="orbit__core-glow" aria-hidden="true" />
            <span className="orbit__ring orbit__ring--outer" aria-hidden="true" />
            <span className="orbit__ring orbit__ring--inner" aria-hidden="true" />
            <span className="orbit__unit orbit__unit--batch close-mark__dot" aria-hidden="true" />
            <div className="orbit__core" aria-hidden="true">
              <BrandMarkParts
                className="orbit__mark"
                hatClassName="close-mark__hat"
                mClassName="close-mark__m"
                ornamentClassName="close-mark__ornament"
              />
            </div>
          </div>
        </ArtScene>
      </div>
    </div>
  );
}
