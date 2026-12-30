import { ArtScene } from '@merlin/ui';
import { useReveal } from '../reveal';

/* Closing bookend, inverse of the hero: hero orbiters sweep forever and the
   whole mark rocks; here one orbiter lands, the hat alone tips, the rings
   align, and the emblem rests still (see .close-mark in styles.css). Parts
   compose inline like the hero so the hat group animates on its own; the
   shared reveal keeps the final pose as the no-JS/reduced-motion state. */
const ORNAMENTS = ['star-1', 'crescent-1', 'star-2', 'crescent-2', 'star-3'] as const;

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
              <svg className="orbit__mark" viewBox="0 0 64 64" aria-hidden="true">
                <g className="close-mark__hat">
                  <g transform="translate(64,0) scale(-1,1)">
                    <use href="#merlin-mark-hat-brim" />
                    <use href="#merlin-mark-hat-cone" />
                  </g>
                </g>
                <g className="close-mark__m"><use href="#merlin-mark-m" /></g>
                {ORNAMENTS.map((name) => (
                  <g key={name} className={`close-mark__ornament close-mark__ornament--${name}`}>
                    <use href={`#merlin-mark-${name}`} />
                  </g>
                ))}
              </svg>
            </div>
          </div>
        </ArtScene>
      </div>
    </div>
  );
}
