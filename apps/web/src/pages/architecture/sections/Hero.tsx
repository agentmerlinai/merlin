import { Badge, Button } from '@merlin/ui';
import { Icon } from '../../../components/Icon';
import { architecture } from '../../../data/architecture';
import { repo } from '../../../data/project';
import { siteHref } from '../../../data/site';
import { ARCHITECTURE_CHAPTERS as contents } from '../meta.mjs';

const stats = [
  { value: String(architecture.specCount), label: 'PRs' },
  { value: String(architecture.milestones.length), label: 'milestones' },
  { value: architecture.locTotal.toLocaleString('en-US'), label: 'LOC' },
  { value: `${architecture.testShare}%`, label: 'test share' },
  { value: String(architecture.kinds.rows.length), label: 'kinds' },
];

export function Hero() {
  return (
    <>
      <section className="arch-hero">
        <div className="wrap arch-hero-grid">
          <div className="arch-hero-copy">
            <p className="eyebrow">
              <Icon name="cube" className="icon" />
              Inside Merlin’s architecture · {architecture.packageName}
            </p>
            <p className="arch-status">
              <Badge variant="accent" dot>{architecture.status}</Badge>
            </p>
            <h1>One boundary. Every model.</h1>
            <p className="hero-sub">
              One stable contract for chat, classifier, embedding, and rerank; identity,
              protocol, and policy each get one home.
            </p>
            <ul className="arch-stats" aria-label="Project size">
              {stats.map((stat) => (
                <li key={stat.label}>
                  <strong>{stat.value}</strong>
                  <span> {stat.label}</span>
                </li>
              ))}
            </ul>
            <div className="arch-links">
              <Button asChild variant="action">
                <a href={repo.blob(architecture.docs.design)}>
                  Read the design doc
                  <Icon name="arrow-right" />
                </a>
              </Button>
              <Button asChild variant="outline">
                <a href={siteHref('/architecture/roadmap/')}>
                  Read the roadmap
                  <Icon name="arrow-right" />
                </a>
              </Button>
            </div>
          </div>

          <aside className="surface-panel arch-package" aria-label="Package layers">
            <div className="arch-package-head">
              <p className="eyebrow">
                <Icon name="cube" className="icon" />
                {architecture.packageName}
              </p>
              <p>Three layers inside one package. The host keeps its own policy.</p>
            </div>
            <ol className="arch-package-layers">
              {architecture.layers.rows.slice(0, 3).map(([name, owns]) => (
                <li className="surface-plate" key={name}>
                  <strong>{name}</strong>
                  <span>{owns}</span>
                </li>
              ))}
            </ol>
            <div className="arch-package-foot">
              <Badge variant="success" dot>
                no @merlin/* imports
              </Badge>
            </div>
          </aside>
        </div>
      </section>

      <nav className="surface-well arch-toc" aria-label="On this page">
        <ol>
          {contents.map((item) => (
            <li key={item.id}>
              <a href={`#${item.id}`}>
                <Icon name={item.icon} className="icon arch-toc-icon" />
                <span className="arch-toc-num">{item.index}</span>
                {item.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}
