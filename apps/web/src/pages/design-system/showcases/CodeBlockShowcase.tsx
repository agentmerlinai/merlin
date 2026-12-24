import { CodeSample } from '../../../surfaces/CodeSample.tsx';

const SOURCE = `// one surface, one typed tree
export const pricing = defineSurface({
  id: 'pricing',
  source: page('hero', 'plans', 'close'),
});`;

const WIDE_SOURCE = `export const pipeline = defineSurface({ id: 'pipeline', source: page('hero', 'plans', 'close'), metadata: { owner: 'growth', region: 'eu-west', audit: true }, hooks: ['copy', 'analytics', 'experiment'] });`;

const ABSTRACT_SOURCE = `function lorem() {
  if (ipsum) {
    while (x) {
      return;
    }
  }
}`;

export const codeBlockShowcase = {
  id: 'code-block',
  title: 'CodeBlock',
  description: 'A quiet well for code and configuration. Token spans carry the syntax roles.',
  render: () => (
    <div className="ds-stack">
      <CodeSample source={SOURCE} language="typescript" title="pricing.surface.ts" />
      <CodeSample source={WIDE_SOURCE} language="typescript" title="pipeline.surface.ts" />
      <CodeSample source={ABSTRACT_SOURCE} language="typescript" title="pricing.surface.ts" presentation="abstract" lineNumbers />
    </div>
  ),
};
