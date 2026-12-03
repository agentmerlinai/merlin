export type DataTable = {
  columns: string[];
  rows: string[][];
};

export type Spec = {
  id: string;
  title: string;
  concern: string;
  code: number;
  tests: number;
  loc: number;
  needs: string[];
  proof: string[];
  checks: string[];
  goal: string;
  missing: string;
  next: string[];
  path: string;
};

export type Lane = {
  letter: string;
  name: string;
  note: string;
  specs: Spec[];
};

export type Milestone = {
  order: number;
  name: string;
  entryNeeds: string;
  entryNeedsIds: string[];
  exit: string;
  lanes: Lane[];
  specs: Spec[];
  proof: { kind: string; count: number }[];
  checks: number;
  code: number;
  tests: number;
  loc: number;
  unlocks: { order: number; ids: string[] } | null;
};

export type ArchitectureData = {
  packageName: string;
  specCount: number;
  codeTotal: number;
  testTotal: number;
  testShare: number;
  locTotal: number;
  averageLoc: number;
  milestones: Milestone[];
  status: string;
  gaps: string[];
  forces: DataTable;
  principles: string[];
  inScope: string[];
  outOfScope: string[];
  runtimeMatrix: DataTable;
  layers: DataTable;
  dependencyRules: string[];
  packageLayout: DataTable;
  runtimeFlow: string[];
  kinds: DataTable;
  caches: DataTable;
  invariants: DataTable;
  constraints: DataTable;
  testing: string[];
  rejected: DataTable;
  success: string[];
  prRules: string[];
  specTemplate: string[];
  docs: { design: string; specs: string };
};

export function buildArchitectureData(input: {
  design: string;
  overview: string;
  specs: Record<string, string>;
}): ArchitectureData;
