/* The provider protocol is the language boundary. A provider extracts facts
   from one project and emits a JSON bundle; the engine never reads that
   project's source. The JSON Schema beside this file is the published wire
   contract, and these types name the same shape for TypeScript consumers. */

export const PROTOCOL_VERSION = 1 as const;

export const CAPABILITIES = [
  'facts',
  'symbols',
  'commands',
  'tokens',
  'components',
  'surfaces',
  'pages',
] as const;

export type Capability = (typeof CAPABILITIES)[number];

export type ProviderIdentity = {
  readonly id: string;
  readonly language: string;
  readonly version?: string;
};

export type ProviderSource = {
  readonly path: string;
  readonly role?: string;
};

export type ProviderClaims = {
  readonly symbols?: readonly string[];
  readonly commands?: readonly string[];
  readonly commandVerbs?: readonly string[];
  readonly tokens?: readonly string[];
};

export type ProviderSourceRef = {
  readonly id: string;
  readonly owner: string;
  readonly fact?: string;
  readonly path: string;
  readonly symbol?: string;
  readonly hash?: string;
  readonly contract?: string;
};

export type ProviderTopicLink = {
  readonly id: string;
  readonly topic: string;
  readonly owner?: string;
  readonly fact?: string;
  readonly path?: string;
  readonly contract?: string;
};

export type ProviderBundle = {
  readonly protocol: typeof PROTOCOL_VERSION;
  readonly provider: ProviderIdentity;
  readonly capabilities: readonly Capability[];
  readonly sources?: readonly ProviderSource[];
  readonly facts: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly claims?: ProviderClaims;
  readonly sourceRefs?: readonly ProviderSourceRef[];
  readonly topicLinks?: readonly ProviderTopicLink[];
};

export type ProviderDescriptor = {
  readonly id: string;
  readonly command: string;
  readonly out: string;
};

export type ProviderConfig = {
  readonly providers: readonly ProviderDescriptor[];
};

type LanguageEntry = {
  readonly id: string;
  readonly label: string;
  readonly status: 'implemented' | 'pilot-contract' | 'planned';
  readonly extract: string;
  readonly commands: string;
  readonly contracts: string;
  readonly limits: string;
};

/* The language matrix is authored once, rendered by the docs page from the
   model, and checked by provider fixtures. It states extraction mechanisms,
   not promises that an adapter is already shipped. */
export const LANGUAGES: readonly LanguageEntry[] = [
  {
    id: 'typescript',
    label: 'TypeScript',
    status: 'implemented',
    extract: 'TypeScript compiler API for exported components and props; regex export scan for claim symbols.',
    commands: '`package.json` scripts become `npm run <name>` command facts.',
    contracts: 'Component `contract.json` plus parsed props, variants, parts, and CSS seams.',
    limits: 'CSS declarations supply token names; a runtime-only token needs a declared value.',
  },
  {
    id: 'python',
    label: 'Python',
    status: 'pilot-contract',
    extract: '`ast` and `inspect.signature`; package metadata and entry points; dataclass or Pydantic models for contracts.',
    commands: 'Project scripts, console entry points, and module invocations declared by the adapter.',
    contracts: 'Dataclass or Pydantic field tables become component props; component registry is explicit.',
    limits: 'Decorators and dynamic attributes are invisible to static parsing; runtime introspection needs an importable environment.',
  },
  {
    id: 'go',
    label: 'Go',
    status: 'pilot-contract',
    extract: '`go list -json` or `go/packages` plus AST walking for exported identifiers and struct fields.',
    commands: 'Make targets, `go test`, and `go run` invocations declared by the adapter.',
    contracts: 'Struct tags or an explicit component registry; no decorator syntax exists.',
    limits: 'Generics and build constraints can hide fields unless the adapter selects the active build context.',
  },
  {
    id: 'rust',
    label: 'Rust',
    status: 'planned',
    extract: '`cargo metadata` plus `rustdoc --output-format json` or a build-script registry.',
    commands: 'Cargo aliases and workspace binaries declared by the adapter.',
    contracts: 'A generated registry or macro marks components; attributes supply prop metadata.',
    limits: '`cfg` selection and trait resolution need a concrete target; doc JSON coverage varies by toolchain.',
  },
  {
    id: 'java',
    label: 'Java',
    status: 'planned',
    extract: 'Annotation processor output or reflection; a doclet supplies public type facts.',
    commands: 'Maven or Gradle goals declared by the adapter.',
    contracts: 'Annotations on component classes supply prop metadata; compile-time processor is preferred over runtime reflection.',
    limits: 'Build tool differences and classpath scanning must be pinned by the adapter per project.',
  },
];

/* Engine and renderer facts are product facts, not provider output. The model
   publishes them under `facts.engine` so the docs pages read one source. */
export const ENGINE_FACTS = {
  protocol: PROTOCOL_VERSION,
  capabilities: CAPABILITIES,
  languages: LANGUAGES,
  packages: [
    { name: '@merlin/contracts', path: 'packages/contracts', owns: 'Protocol schemas, capability vocabulary, language matrix.' },
    { name: '@merlin/engine', path: 'packages/engine', owns: 'Bundle validation and merge, model envelope, claim scan, artifact write and check.' },
    { name: '@merlin/provider-ts', path: 'packages/provider-ts', owns: 'TypeScript component manifest and TypeScript claim facts.' },
    { name: '@merlin/provider-merlin', path: 'packages/provider-merlin', owns: 'Merlin design-system facts, emitters, and the reference model bundle.' },
    { name: '@merlin/site', path: 'packages/site', owns: 'Reference React and Vite renderer adapter: routes, prerender, dev server.' },
    { name: '@merlin/surface', path: 'packages/surface', owns: 'Closed page vocabulary, neutral page schema, compiler, and React renderer.' },
    { name: '@merlin/docs', path: 'packages/docs', owns: 'Doctrine topics, fact bindings, page composition, and the docs impact index.' },
    { name: '@merlin/provider-workflows', path: 'packages/provider-workflows', owns: 'External workflow facts, source references, and authored workflow docs extraction.' },
  ],
  renderer: {
    inputs: ['model.json', 'doc-impact.json', 'routes.json', 'surface page sources', 'closed component vocabulary'],
    law: [
      'Every manifest route renders one document.',
      'One level-1 heading and ordered headings on every page.',
      'Internal links resolve to manifest routes.',
      'Required slots are filled and the page source validates against the published schema.',
      'Claims in prose resolve against the provider index.',
      'Bound doctrine facts resolve and affected doctrine topics are reviewed.',
      'No page-local component recipe duplicates the design system.',
      'Layout, accessibility, and visual law run against built output.',
    ],
  },
  transport: {
    provider: 'Subprocess writes a JSON bundle; engine validates it with the schema.',
    page: 'Authored data in JSON or a typed wrapper; validated against the published page schema.',
    renderer: 'Build consumes model, routes, and page data; emits static documents.',
  },
} as const;
