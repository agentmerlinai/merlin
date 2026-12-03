import { DocsShell } from '../../components/DocsShell';
import { siteHref } from '../../data/site';
import { Agreement } from '../architecture/sections/Agreement';
import { Roadmap } from '../architecture/sections/Roadmap';

/* Delivery is a separate task from the proposal: what ships, in what order,
   and the evidence each pull request carries. The numbering continues from the
   proposal, so the two routes read as one document split at a natural seam. */
export default function ArchitectureRoadmapPage() {
  return (
    <DocsShell current="architecture-roadmap">
      <section className="arch-hero">
        <div className="wrap">
          <p className="eyebrow">Model abstraction / Roadmap</p>
          <h1>Every milestone, one green build.</h1>
          <p className="hero-sub">
            What ships, in what order, and the proof each pull request carries.
            The proposal states the decision; this page tracks its delivery.
          </p>
          <p className="arch-back"><a href={siteHref('/architecture/')}>← Back to the proposal</a></p>
        </div>
      </section>

      <Roadmap />
      <Agreement />
    </DocsShell>
  );
}
