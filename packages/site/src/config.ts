/* The site contract. A consumer supplies its own IA, page kinds, section lists,
   and artifact paths. The engine never reads a consumer's files or hardcodes a
   consumer's directory. */

import type { Model, Provenance } from '@merlin/engine';
import type { ReadOrderEntry } from '@merlin/provider-merlin';

export type PageKind = {
  entry: string;
  styles: string[];
  ssr?: boolean;
};

export type RouteParams = Record<string, string>;

export type Route = {
  id: string;
  nav: { label: string; parent: string | null } | null;
  path: string;
  out: string;
  kind: string;
  params?: RouteParams;
  entry: string;
  styles: string[];
  ssr?: boolean;
  title: string;
  description: string;
  canonical: string;
  lead?: string;
};

export type SectionRef = { id: string; label: string };

export type Home = {
  id: string;
  path: string;
  kind: string;
  title: string;
  description: string;
};

export type Journey = {
  id: string;
  label: string;
  note: string;
  steps: string[];
};

export type Tier = {
  id: string;
  label: string;
  lead: string;
  detail: string;
  href: string;
};

export type ReferenceDomain = {
  id: string;
  label: string;
  lead: string;
  href: string;
  sections: SectionRef[];
};

export type DocumentNode = {
  id: string;
  label: string;
  lead: string;
  path: string;
  kind: string;
  title: string;
  description: string;
  children?: DocumentNode[];
  tiers?: Tier[];
  base?: string;
  domains?: ReferenceDomain[];
};

export type Docs = DocumentNode & { children: DocumentNode[] };

/* A route plan is authored data plus one projection. The projection is the
   only consumer-specific part: the engine cannot know which sections a
   consumer's page kinds render. */
export type RoutePlan = {
  origin: string;
  siteName: string;
  home: Home;
  docs: Docs;
  journeys: Journey[];
  kinds: Record<string, PageKind>;
  sections: (route: Route, model: Model) => readonly SectionRef[];
};

/* Every generated file the site owns. A path is repo-relative. */
export type ArtifactTargets = {
  theme: string;
  kitManifest: string;
  componentStyles: string;
  model: string;
  publicModel: string;
  docImpact: string;
  publicDocImpact: string;
  routes: string;
  docsIndex: string;
  agentPackage: string;
  agentPublic: string;
};

/* Provenance inputs, grouped by the artifact family they feed. */
export type SourceInputs = {
  theme: string[];
  ui: string[];
  analysis: string[];
  model: string[];
  agent: string[];
  routes: string[];
};

export type ClaimDirs = {
  sourceDirs?: string[];
  copyDirs?: string[];
  tokenDirs?: string[];
};

export type SiteConfig = {
  root: string;
  /* Repo-relative root of the kit source. The pipeline must not assume this
     layout: a consumer can keep the kit anywhere. */
  uiSource: string;
  targets: ArtifactTargets;
  inputs: SourceInputs;
  plan: RoutePlan;
  surfaces: { dir: string; publicDir: string };
  diagrams: { specDir: string; outDir: string };
  system?: { readOrder?: ReadOrderEntry[] };
  claims?: ClaimDirs;
  /* App-owned artifacts that derive from the merged model but are not part of
     the generic renderer plan (e.g. a docs-site impact index). */
  extraArtifacts?: (model: Model) => { files: Map<string, string>; outputs: Provenance[] };
};

/* Identity keeps the config type-checked at the call site without adding a
   schema runtime to every build. */
export const defineSite = (config: SiteConfig): SiteConfig => config;
