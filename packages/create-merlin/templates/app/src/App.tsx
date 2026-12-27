import { Badge, Button, Card, Prose } from '@merlin/ui';

export default function App() {
  return (
    <main className="shell">
      <Badge>Merlin</Badge>
      <h1>Build with one design system.</h1>
      <Prose>
        <p>
          This app reads the Merlin token sheet and composes the kit. Change a token in
          the theme package, then every page follows.
        </p>
      </Prose>
      <Card>
        <Card.Header title="Next" eyebrow="Start here" />
        <Prose>
          <p>Add a page, compose a surface, or point the app at your own theme config.</p>
        </Prose>
        <Button>Continue</Button>
      </Card>
    </main>
  );
}
