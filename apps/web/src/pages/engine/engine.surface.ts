import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface, type NestedElement, type NestedSurfaceDefinition } from '@merlin/surface/source';
import { MODEL } from '../../docs/model.ts';

/* The docs engine's own reference pages. Every table is projected from the
   model envelope and the engine facts published by @merlin/contracts. No page
   restates a package path, a capability, or a language mechanism by hand. */

type TableRows = SurfaceComponentProps['Table']['rows'];
type TableColumns = SurfaceComponentProps['Table']['columns'];

const ENGINE = MODEL.facts['engine'];

const text = (id: string, value: string): NestedElement => ({
  id,
  type: 'Prose',
  props: { blocks: [{ kind: 'p', runs: [value] }] },
  children: [],
});

const table = (id: string, label: string, columns: TableColumns, rows: TableRows): NestedElement => ({
  id,
  type: 'Table',
  props: { label, columns, rows, surface: 'none' },
  children: [],
});

const section = (
  id: string,
  eyebrow: string,
  title: string,
  lead: string,
  children: readonly NestedElement[],
): NestedElement => ({
  id,
  type: 'Section',
  props: { id },
  children,
  slots: {
    header: [
      {
        id: `${id}-header`,
        type: 'Header',
        props: { level: 2, eyebrow, title, lead },
        children: [],
      },
    ],
  },
});

const closing = (title: string, lead: string): NestedElement => ({
  id: 'close',
  type: 'PageHeader',
  props: { id: 'close', level: 2, spacing: 'close', title, lead },
  children: [],
});

const page = (
  id: string,
  eyebrow: string,
  title: string,
  lead: string,
  sections: readonly NestedElement[],
  close: NestedElement,
): NestedSurfaceDefinition => ({
  id,
  frame: 'document',
  root: {
    id: 'page',
    type: 'PageFrame' as const,
    props: {},
    children: [
      {
        id: 'top',
        type: 'PageHeader' as const,
        props: { id: 'top', level: 1, spacing: 'hero', eyebrow, title, lead },
        children: [],
      },
      ...sections,
      close,
    ],
  },
});

const rootPage = defineNestedSurface(
  page(
    'engine',
    'Docs engine · protocol 1',
    'Docs stay correct because the build owns every fact.',
    'A docs page is data. A language provider extracts the facts, the engine merges and checks them, and a renderer emits static documents. No page copies a value that another file owns.',
    [
      {
        id: 'gap',
        type: 'Section',
        props: { id: 'gap' },
        children: [
          text(
            'gap-prose',
            'A docs site drifts when a page names a token, a command, or a component that changed. A prose review cannot catch every copy. The engine makes the page a checked projection: one owner per fact, a generated model, and gates that fail the build before a stale page ships.',
          ),
        ],
        slots: {
          header: [{
            id: 'gap-header',
            type: 'Header',
            props: {
              level: 2,
              eyebrow: '01 · The claim',
              title: 'Correct by construction, not by review.',
              lead: 'The page can explain intent. It cannot restate a value, a path, or an export that another owner controls.',
            },
            children: [],
          }],
        },
      },
      section('model', '02 · One model', 'One envelope, many owners.', 'Provider bundles carry namespaced facts. The engine merges them without letting two providers claim one namespace.', [
        table('model-table', 'Model owners', ['Layer', 'Owner', 'Output'], [
          ['Contract', { code: '@merlin/contracts' }, 'Schemas and capability vocabulary'],
          ['Engine', { code: '@merlin/engine' }, 'Validated model, merged claim index'],
          ['Provider', 'Each language adapter', 'One fact namespace, claims, and source refs'],
          ['Docs', { code: '@merlin/docs' }, 'Authored doctrine topics and the reverse impact index'],
          ['Renderer', 'Each site generator', 'Static documents and assets'],
        ]),
        {
          id: 'model-diagram',
          type: 'Diagram',
          props: { id: 'engine-pipeline' },
          children: [],
        },
      ]),
      section('gates', '03 · The gates', 'What a build proves.', 'Each gate fails loudly. None repairs a page silently.', [
        table('gates-table', 'Build gates', ['Gate', 'Proves'], [
          ['Schema', 'Every provider bundle and the merged model match the published schema'],
          ['Ownership', 'One provider owns each fact namespace'],
          ['Claims', 'Every named path, command, token, and symbol resolves'],
          ['Staleness', 'Generated artifacts equal their producers byte for byte'],
          ['Page conformance', 'Routes, headings, links, slots, layout, and accessibility hold'],
        ]),
      ]),
    ],
    closing('The page is a checked projection.', 'The docs describe the engine that generates them. The next pages specify the contracts, the provider boundary, and the renderer boundary.'),
  ),
);

const contractsPage = defineNestedSurface(
  page(
    'engine-contracts',
    'Docs engine · contracts',
    'One wire format between languages.',
    'A provider writes a JSON bundle. The engine validates it, merges its fact namespace and claim index, and publishes one model for every page and renderer.',
    [
      section('protocol', '01 · Protocol', 'Versioned, closed, and explicit.', 'The protocol number is one constant. An unknown capability or protocol version fails validation before merge.', [
        table('protocol-table', 'Protocol facts', ['Fact', 'Value'], [
          ['Protocol', String(ENGINE.protocol)],
          ['Capabilities', ENGINE.capabilities.join(', ')],
          ['Transport', ENGINE.transport.provider],
          ['Source refs', `${String(MODEL.refs.length)} across ${String(new Set(MODEL.refs.map((ref) => ref.provider)).size)} providers`],
          ['Topic links', String(MODEL.topicLinks.length)],
        ]),
        {
          id: 'protocol-example',
          type: 'CodeBlock',
          props: {
            language: 'json',
            title: 'Bundle source ref and topic link shape',
            code: JSON.stringify({
              sourceRefs: MODEL.refs.slice(0, 1),
              topicLinks: MODEL.topicLinks.slice(0, 1),
            }, null, 2),
          },
          children: [],
        },
      ]),
      section('schemas', '02 · Schemas', 'Schema is the contract.', 'TypeScript types are an authoring convenience. The JSON Schema file is the language-neutral source of truth.', [
        table('schemas-table', 'Published schemas', ['Schema', 'Owns'], [
          [{ code: 'packages/contracts/provider.schema.json' }, 'Provider bundle: identity, capabilities, facts, claims'],
          [{ code: 'packages/contracts/model.schema.json' }, 'Merged model envelope: providers, facts, provenance'],
          [{ code: 'apps/web/public/design-system/surfaces.json' }, 'Closed page vocabulary, page source schema, and page rules'],
        ]),
      ]),
      section('transport', '03 · Transport', 'Process plus JSON.', 'A provider is any executable that emits a valid bundle. The engine does not import the provider or parse its language.', [
        table('transport-table', 'Extension point', ['Seam', 'Contract'], [
          ['Provider', 'Subprocess emits a JSON bundle; `mergeBundles` validates and merges it'],
          ['Page', 'Authored data in JSON or a typed wrapper; validated against the published page schema'],
          ['Renderer', 'Consumes model, routes, and page sources; emits static documents'],
        ]),
      ]),
    ],
    closing('Contracts are the extension point.', 'A new language implements the provider contract once. It never edits the engine or the renderer.'),
  ),
);

const providersPage = defineNestedSurface(
  page(
    'engine-providers',
    'Docs engine · providers',
    'A language adapter extracts facts. It never ships the site.',
    'The provider boundary is a process and a JSON bundle. Extract symbols, commands, tokens, components, or page facts in the language that owns them, then let the engine validate and merge.',
    [
      section('boundary', '01 · The boundary', 'Extract, do not duplicate.', 'The provider reads its own project and projects facts into a named namespace. The engine owns the envelope, ownership checks, and claims.', [
        text('boundary-prose', 'A provider declares what it can extract, supplies its claim index, and names the fact owner it writes. Two providers cannot write the same owner. A provider that cannot resolve a symbol omits it rather than guessing.'),
      ]),
      section('capabilities', '02 · Capabilities', 'Seven closed capability names.', 'A provider states which fact families it can supply. Unknown names fail validation.', [
        table(
          'capabilities-table',
          'Provider capabilities',
          ['Capability', 'Does'],
          ENGINE.capabilities.map((capability) => [{ code: capability }, capabilityText(capability)]),
        ),
      ]),
      section('languages', '03 · Languages', 'Four target runtimes beyond TypeScript.', 'Each row states how a provider extracts facts and where its contract needs an explicit registry.', [
        table(
          'languages-table',
          'Language extraction matrix',
          ['Language', 'Status', 'Extraction', 'Limits'],
          ENGINE.languages.map((language) => [
            language.label,
            { code: language.status },
            language.extract,
            language.limits,
          ]),
        ),
        table(
          'language-commands-table',
          'Commands and component contracts',
          ['Language', 'Commands', 'Contracts'],
          ENGINE.languages.map((language) => [
            language.label,
            language.commands,
            language.contracts,
          ]),
        ),
      ]),
      section('active', '04 · Active providers', 'Who produced this model.', 'The model records the providers that ran for this build. The same list feeds the provenance and the claim index.', [
        table(
          'providers-table',
          'Active providers this build',
          ['Provider', 'Language', 'Capabilities', 'Fact owners'],
          MODEL.providers.map((provider) => [
            { code: provider.id },
            provider.language,
            [...provider.capabilities].join(', '),
            provider.owners.length === 0 ? 'claims only' : provider.owners.join(', '),
          ]),
        ),
      ]),
    ],
    closing('Add a language without touching the engine.', 'Write one adapter that emits protocol 1. The schema and the engine do the rest.'),
  ),
);

const renderersPage = defineNestedSurface(
  page(
    'engine-renderers',
    'Docs engine · renderers',
    'A renderer consumes the model. It does not discover facts.',
    'The React and Vite site is the reference adapter. Any generator can render the same routes, model, and closed page vocabulary when it passes the same law.',
    [
      section('inputs', '01 · Inputs', 'Four inputs, no hidden registry.', 'A renderer reads the generated model, the route manifest, validated page sources, and the closed vocabulary. It never imports a source registry.', [
        table(
          'inputs-table',
          'Renderer inputs',
          ['Input', 'Owns'],
          ENGINE.renderer.inputs.map((input) => [{ code: input }, inputText(input)]),
        ),
      ]),
      section('law', '02 · Conformance', 'The same law for every renderer.', 'A renderer keeps the correctness claim only when the built output passes every gate.', [
        table(
          'law-table',
          'Renderer conformance law',
          ['Law', 'Gate'],
          ENGINE.renderer.law.map((law, index) => [String(index + 1), law]),
        ),
      ]),
      section('limits', '03 · Limits', 'What the engine cannot prove for a renderer.', 'A renderer that bypasses the conformance suite keeps its HTML. It loses the claim that the pages are always correct.', [
        text('limits-prose', 'Static typing cannot prove contrast, overflow, or visual rhythm. A non-React renderer must supply viewport, layout, accessibility, and visual baselines against its own output. The engine still checks model validity, artifact freshness, and claims.'),
      ]),
    ],
    closing('The model is portable. The proof stays local.', 'A renderer that consumes the model and passes the law is a first-class adapter. The React site is one of them.'),
  ),
);

const referencePage = defineNestedSurface(
  page(
    'engine-reference',
    'Docs engine · reference',
    'This repository is the reference implementation.',
    'The package map, model envelope, and artifact provenance on this site come from the same model every page renders.',
    [
      section('packages', '01 · Packages', 'Who owns what.', 'A package boundary names one owner. The engine and contracts stay free of design-system and renderer imports.', [
        table(
          'packages-table',
          'Engine package map',
          ['Package', 'Path', 'Owns'],
          ENGINE.packages.map((entry) => [
            { code: entry.name },
            { code: entry.path },
            entry.owns,
          ]),
        ),
      ]),
      section('envelope', '02 · Model envelope', 'What the model publishes.', 'The generated model carries its protocol, providers, namespaced facts, and provenance. Pages read facts; they never read a source registry.', [
        table('envelope-table', 'Model envelope fields', ['Field', 'Meaning'], [
          [{ code: 'schemaVersion' }, `Model version ${String(MODEL.schemaVersion)}`],
          [{ code: 'protocol' }, `Provider protocol ${String(MODEL.protocol)}`],
          [{ code: 'providers' }, `${String(MODEL.providers.length)} active providers`],
          [{ code: 'facts' }, Object.keys(MODEL.facts).join(', ')],
          [{ code: 'refs' }, `${String(MODEL.refs.length)} source references from code to facts`],
          [{ code: 'topicLinks' }, `${String(MODEL.topicLinks.length)} direct fact-to-topic links`],
          [{ code: 'provenance' }, `${String(MODEL.provenance.length)} generated artifacts`],
        ]),
      ]),
      section('provenance', '03 · Provenance', 'Every artifact names its producer.', 'The pipeline records one row per generated file. A stale file is a gate failure, not a deploy surprise.', [
        table(
          'provenance-table',
          'Representative artifact provenance',
          ['Artifact', 'Producer', 'Inputs'],
          [...MODEL.provenance.slice(0, 8), ...MODEL.provenance.slice(-2)].map((entry) => [
            { code: entry.path },
            { code: entry.producer },
            entry.inputs.join(', '),
          ]),
        ),
      ]),
    ],
    closing('The system documents itself.', 'These pages are generated from the model they describe. A refactor that breaks a path, a capability, or a claim fails the same build.'),
  ),
);

function capabilityText(capability: string): string {
  switch (capability) {
    case 'facts':
      return 'Supplier of one namespaced fact object';
    case 'symbols':
      return 'Exported names used by claim checks';
    case 'commands':
      return 'Verified command invocations and their verbs';
    case 'tokens':
      return 'Declared token names used by claim checks';
    case 'components':
      return 'Closed UI component contracts and props';
    case 'surfaces':
      return 'Validated page sources and route bindings';
    case 'pages':
      return 'Page data and rendered route facts';
    default:
      return 'Unknown capability';
  }
}

function inputText(input: string): string {
  switch (input) {
    case 'model.json':
      return 'Namespaced facts, providers, refs, and provenance';
    case 'doc-impact.json':
      return 'Reverse index from source refs and facts to doctrine topics';
    case 'routes.json':
      return 'The one route manifest';
    case 'surface page sources':
      return 'Authored page data validated before render';
    case 'closed component vocabulary':
      return 'The allowed element types, props, slots, and rules';
    default:
      return 'Renderer input';
  }
}

export const engine = rootPage;
export const engineContracts = contractsPage;
export const engineProviders = providersPage;
export const engineRenderers = renderersPage;
export const engineReference = referencePage;

export const engineSurfaces = [engine, engineContracts, engineProviders, engineRenderers, engineReference] as const;
export const surfaces = engineSurfaces;
export default engine;
