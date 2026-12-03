/* The one typed view of the generated model. Pages import this module, never
   a theme or kit registry. The raw import keeps TypeScript from inferring a
   literal type for a 100 KB JSON document. */

import raw from '@merlin/docs-model/model.json?raw';
import type { Theme } from '@merlin/theme/tokens';

export type Axis = {
  key: string;
  label: string;
  group: string;
  path: string;
  values: string;
  validator: string;
  doc: string;
  example: string;
};

export type Prop = {
  name: string;
  type: string;
  optional: boolean;
  description: string;
};

export type ComponentDocs = {
  when?: string;
  instead?: string;
  related?: string[];
};

export type Part = {
  name: string;
  props: Prop[];
  variants: Record<string, string[]>;
  defaults: Record<string, unknown>;
  required: string[];
  inherits: string[];
};

export type ComponentEntry = {
  name: string;
  contract: {
    a11y: { roles: string[]; keyboard: string[]; nameFrom: string };
    behavior: string[];
    docs?: ComponentDocs;
  };
  props: Prop[];
  variants: Record<string, string[]>;
  defaults: Record<string, unknown>;
  required: string[];
  inherits: string[];
  parts: Part[];
  seams: { public: string[]; private: string[] };
  asChild: boolean;
  sheet: string | null;
};

export type Rule = {
  statement: string;
  bound?: string;
  roles?: { role: string; property: string; tokens: string }[];
  floor?: number;
};

export type Pack = { id: string; label: string; config: Record<string, unknown> };
export type IconKit = { id: string; label: string; sprite: string; shapeRendering?: string };

export type Fonts = {
  families: { id: string; label: string; category: string; license: string }[];
  categories: Record<string, string>;
  roles: string[];
  codeRoles: string[];
  presets: {
    id: string;
    label: string;
    note?: string;
    fonts: Record<string, string>;
    code: Record<string, string>;
  }[];
};

export type Seam = {
  need: string;
  seam: string;
  where: string;
  guard: string;
  scope?: 'token';
};

export type System = {
  precedence: { level: string; setBy: string; example: string; why: string }[];
  seams: Seam[];
  runtime: { title: string; body: string }[];
  rails: [string, string][];
  limits: { lead: string; body: string }[];
  flow: { title: string; body: string }[];
  writers: { route: string; writes: string; scope: string }[];
  guarantees: { title: string; body: string }[];
  readOrder: { path: string; why: string }[];
  stance: { lead: string; body: string }[];
  samples: { tokens: string[]; roles: string[]; typeRoles: string[] };
};

export type Provenance = { path: string; producer: string; inputs: string[] };

export type Model = {
  schemaVersion: number;
  provenance: Provenance[];
  theme: Theme;
  axes: {
    config: Axis[];
    groups: string[];
    runtime: Record<string, string>;
    layers: string[];
    density: { min: number; max: number; default: number } | Record<string, unknown>;
  };
  rules: Record<string, Rule>;
  packs: Pack[];
  defaultPack: string;
  icons: { canonical: string[] };
  fonts: Fonts;
  iconKits: IconKit[];
  radius: {
    keys: string[];
    styles: Record<string, { label: string; scale: Record<string, string>; dot?: string }>;
    styleKeys: string[];
    defaultStyle: string;
  };
  components: ComponentEntry[];
  grid: {
    className: string;
    spanClass: string;
    columns: number;
    gapToken: string;
    stackBelow: string;
    breakpoints: Record<string, string>;
    responsive: Record<string, { columns?: number; gutter?: string }>;
  };
  repo: { scripts: Record<string, string> };
  system: System;
};

export const MODEL = JSON.parse(raw) as Model;
