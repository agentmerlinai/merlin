export type Output = { path: string; producer: string; inputs: string[] };

export type BuiltArtifacts = {
  files: Map<string, string>;
  outputs: Output[];
  model: unknown;
  theme: unknown;
  manifest: unknown;
};

export function buildArtifacts(options?: { root?: string }): BuiltArtifacts;
export function checkArtifacts(files: Map<string, string>, options?: { root?: string }): string[];
export function writeArtifacts(
  files: Map<string, string>,
  options?: { root?: string; outDir?: string },
): string[];
export function outputPaths(): string[];
