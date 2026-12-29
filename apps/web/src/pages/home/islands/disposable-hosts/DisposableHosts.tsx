import { ART_SCENE_MARKERS, ArtScene, Icon } from '@merlin/ui';
import { siteHref } from '../../../../data/site';
import { useReveal } from '../reveal';

/* Disposable hosts: one lifecycle track, not a tile row — lockers and compat
   sections already speak in bordered tiles. Four stations on a line: the
   agent runs, the cloud warns of reclaim, the host is gone, the same agent
   resumes. Below the track, one storage block holds the checkpoint pinned
   outside every host; hosts come and go above it, the block stays. The robot
   is identical at both ends: the agent moved, the host did not survive.
   Reclaim takes no red ink — red is reserved for breach in the lockers
   figure; here loss of the host is routine. The footnote keeps the lead
   price claim plain: list prices, pool-dependent — the full cost bound
   lives on Durability, the one home for it.
   Reveal plays once; reduced motion and no-JS show the final pose. */

const STEPS = [
  { id: 'runs', robot: true, label: 'Agent runs', detail: undefined },
  { id: 'warned', robot: false, label: 'Reclaim warned', detail: 'Two minutes to move safely' },
  { id: 'lost', robot: false, label: 'Host reclaimed', detail: undefined },
  { id: 'resumes', robot: true, label: 'Agent resumes', detail: undefined },
] as const;

const part = (name: string) => ({ [ART_SCENE_MARKERS.part]: name });

export function DisposableHosts() {
  const { ref: figure, phase } = useReveal<HTMLDivElement>();
  return (
    <div className="hosts-frame">
      <ArtScene
        id="disposable-hosts"
        label="Disposable hosts. One horizontal track with four stations. First, the agent robot: agent runs. Second, a marker: reclaim warned, two minutes on AWS, one hundred twenty seconds on GCP if configured. Third, an empty hollow marker: host reclaimed. Fourth, the identical robot: agent resumes on a new host. Below the track, one storage block labelled checkpoint, pinned on storage that outlives every host, holds the agent between hosts. The host was lost; the checkpoint and the agent were not."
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
          <div className="hosts__track" {...part('track')}>
            {STEPS.map((step) => (
              <div key={step.id} className={`hosts__step hosts__step--${step.id}`}>
                <span className="hosts__node">
                  {step.robot
                    ? <span className="hosts__agent"><Icon name="robot" /></span>
                    : <span className="hosts__dot" />}
                </span>
                <span className="hosts__step-label">{step.label}</span>
                {step.detail ? <span className="hosts__step-detail">{step.detail}</span> : null}
              </div>
            ))}
          </div>
          <div className="hosts__storage" {...part('storage')}>
            <span className="hosts__checkpoint"><Icon name="database" /></span>
            <span className="hosts__storage-label">Checkpoint pinned on storage that outlives every host</span>
          </div>
        </div>
      </ArtScene>
    </div>
  );
}
