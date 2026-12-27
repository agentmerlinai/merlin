import { Card, Prose, Surface } from '@merlin/ui';

const links = ['Introduction', 'Install', 'Tokens', 'Components'];

export default function App() {
  return (
    <div className="docs">
      <Surface asChild surface="panel">
        <aside className="docs-nav">
        <strong>__PROJECT_NAME__</strong>
        <nav>
          {links.map((label, index) => (
            <a key={label} href={index === 0 ? '#intro' : `#${label.toLowerCase()}`}>
              {label}
            </a>
          ))}
        </nav>
        </aside>
      </Surface>
      <main className="docs-main">
        <section id="intro">
          <h1>Documentation</h1>
          <Prose>
            <p>
              A docs page reads the same tokens and kit as the product. Add content, keep the
              theme, and let the system own the visual language.
            </p>
            <h2 id="install">Install</h2>
            <p>Install the packages, import the theme sheet, and compose the kit.</p>
            <h2 id="tokens">Tokens</h2>
            <p>Every value has one owner. A page never writes a raw colour or a spacing length.</p>
            <h2 id="components">Components</h2>
            <p>Start from the kit; do not reopen a recipe it already owns.</p>
          </Prose>
        </section>
        <Card>
          <Card.Header title="Next" eyebrow="Extend" />
          <Prose>
            <p>Change a theme axis, add a new page, or add a surface compiler step.</p>
          </Prose>
        </Card>
      </main>
    </div>
  );
}
