import { ART_SCENE_MARKERS, ArtScene, Icon } from '@merlin/ui';
import { siteHref } from '../../../../data/site';
import { useReveal } from '../reveal';

/* Disposable hosts: live handoff. Two side-by-side host bays sit above one
   shared Merlin band carrying the pinned checkpoint. The left bay is the
   reclaimed host — dashed, six empty seats. The right bay is the new host —
   solid wash, two robots landed and four seats open. Four robots arc across
   the stream between them with motion trails, over a conduit whose dashes
   drift left to right while shown. Total robots = 4 in flight + 2 landed = 6:
   one fleet, no duplicates. Reclaim takes no red ink — red is breach-only in
   the lockers figure. Reveal plays once; reduced motion and no-JS render the
   static mid-crossing pose. */

const AGENTS = 6;
const LANDED = 2;
const FLYING = AGENTS - LANDED;
const part = (name: string) => ({ [ART_SCENE_MARKERS.part]: name });

export function DisposableHosts() {
  const { ref: figure, phase } = useReveal<HTMLDivElement>();
  return (
    <div className="hosts-frame">
      <ArtScene
        id="disposable-hosts"
        label="Lose the host, keep the agent. Two hosts sit side by side above one shared Merlin band. On the left, a dashed reclaimed host holds six empty seats. Four robots travel left to right across the horizontal span mid-flight, with motion trails. Two robots have landed on the solid new host on the right, with four open seats waiting. Beneath both hosts, the Merlin band holds the pinned checkpoint. Merlin, the checkpoint, and every agent stayed; only the host changed."
        framed={false}
        footer={(
          <>
            <p className="hosts__note">
              <a href={siteHref('/runtime/durability/#interruptible')}>Crash the host. Keep the agent. →</a>
            </p>
            <p className="hosts__fine">
              *Provider list prices, many types — cheaper pools, bigger savings. And reclaim is a pause, not lost work.
            </p>
          </>
        )}
      >
        <div ref={figure} className="hosts" data-phase={phase} aria-hidden="true">
          <div className="hosts__crossing" {...part('hosts')}>
            <div className="hosts__side">
              <div className="hosts__bay hosts__bay--reclaimed">
                <span className="hosts__bay-label">Host reclaimed</span>
                <div className="hosts__seats">
                  {Array.from({ length: AGENTS }, (_, index) => (
                    <span key={index} className="hosts__slot" />
                  ))}
                </div>
              </div>
              <span className="hosts__strut" />
            </div>
            <div className="hosts__stream" {...part('fleet')}>
              <div className="hosts__beam">
                <div className="hosts__dashes" />
              </div>
              <span className="hosts__arrow"><Icon name="arrow-right" /></span>
              <div className="hosts__flight">
                {Array.from({ length: FLYING }, (_, index) => (
                  <span key={index} className="hosts__flyer"><Icon name="robot" /></span>
                ))}
              </div>
            </div>
            <div className="hosts__side">
              <div className="hosts__bay hosts__bay--new">
                <span className="hosts__bay-label">New host</span>
                <div className="hosts__seats">
                  {Array.from({ length: AGENTS }, (_, index) => (
                    <span key={index} className="hosts__slot">
                      {index < LANDED ? <Icon name="robot" /> : null}
                    </span>
                  ))}
                </div>
              </div>
              <span className="hosts__strut" />
            </div>
          </div>
          <div className="hosts__merlin" {...part('merlin')}>
            <span className="hosts__merlin-label">Merlin</span>
            <span className="hosts__checkpoint">
              <Icon name="database" />
              <span>Checkpoint pinned</span>
            </span>
          </div>
        </div>
      </ArtScene>
    </div>
  );
}
