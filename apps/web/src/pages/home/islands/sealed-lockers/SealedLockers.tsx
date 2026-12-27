import { ART_SCENE_MARKERS, ArtScene, Icon } from '@merlin/ui';
import { siteHref } from '../../../../data/site';

/* Planned sandbox fleet: a dense grid of identical one-agent
   sandboxes; keys live outside and are injected over the wire. Each tile
   draws two walls, outer micro VM and inner Docker container, and wears a
   gold lock. Sandbox 13 (row 2, col 5) is the compromised cell: the canonical
   robot turns red and wears angry brows, its container wall turns red while
   the purple micro VM wall holds: it cannot escape. Corruption is
   a treatment, not a new character. Static art, no motion. */

const BREACH_INDEX = 12;
const SANDBOXES = Array.from({ length: 24 }, (_, index) => ({
  id: index,
  breach: index === BREACH_INDEX,
}));
const part = (name: string) => ({ [ART_SCENE_MARKERS.part]: name });

export function SealedLockers() {
  return (
    <div className="lockers-frame">
      <ArtScene
        id="sealed-lockers"
        label="Merlin's planned sandbox fleet. Twenty-four identical small sandboxes stand in a grid; each holds one agent inside two nested walls, an outer micro VM wall and an inner Docker container wall, and wears a gold lock. Above the grid, Merlin's key sits outside every sandbox, and a wire carries the label: keys live outside, auto-injected over the wire. One sandbox, right of center, is compromised: its agent is red with angry brows and its inner container wall turns red, while the outer purple micro VM wall holds. The other sandboxes stay uniform and untouched."
        framed={false}
        footer={(
          <p className="lockers__note">
            <a href={siteHref('/runtime/isolation/#sealed-room')}>Inside the sandbox →</a>
          </p>
        )}
      >
        <div className="lockers" aria-hidden="true">
          <div className="lockers__custody" {...part('custody')}>
            <span className="lockers__key"><Icon name="key" /></span>
            <span className="lockers__label">Keys live outside</span>
            <span className="lockers__wire" />
            <span className="lockers__label">Auto-injected over the wire</span>
          </div>
          <div className="lockers__cells" {...part('cells')}>
            {SANDBOXES.map((sandbox) => (
              <div key={sandbox.id} className={sandbox.breach ? 'lockers__sandbox lockers__sandbox--breach' : 'lockers__sandbox'}>
                <span className="lockers__lock"><Icon name="lock" /></span>
                {sandbox.breach ? (
                  <span className="lockers__agent lockers__agent--breach">
                    <span className="lockers__rogue">
                      <Icon name="robot" />
                      <span className="lockers__rogue-brow lockers__rogue-brow--left" />
                      <span className="lockers__rogue-brow lockers__rogue-brow--right" />
                    </span>
                  </span>
                ) : (
                  <span className="lockers__agent">
                    <Icon name="robot" />
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </ArtScene>
    </div>
  );
}
