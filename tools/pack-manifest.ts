/* The publish manifest is a pure projection of the workspace manifest. Keeping
   it separate makes the target mapping testable without writing tarballs. */

const SOURCE = /\.(?:ts|tsx)$/;

export type ExportTarget = string | { types: string; default: string };

export type PackageManifest = {
  name: string;
  version: string;
  description?: string;
  license?: string;
  engines?: Record<string, string>;
  exports?: Record<string, string>;
  bin?: Record<string, string>;
  files?: string[];
  sideEffects?: boolean | string[];
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, unknown>;
};

/* The workspace package is source-first. A publish target is dist-first. One
   mapper keeps the two from drifting. */
export function mapTarget(target: string): ExportTarget {
  if (target.includes('*')) return target.replace(/^\.\//, './dist/');
  if (SOURCE.test(target)) {
    const base = target.replace(/^\.\//, '').replace(SOURCE, '');
    return { types: `./dist/${base}.d.ts`, default: `./dist/${base}.js` };
  }
  return target.replace(/^\.\//, './dist/');
}

/* A side-effect entry names a source file in the workspace. In the tarball the
   same module lives under dist, so the hint must point there or bundlers drop
   the import. */
const mapSideEffect = (pattern: string): string =>
  pattern.startsWith('./src/') && SOURCE.test(pattern)
    ? `./dist/${pattern.slice(2).replace(SOURCE, '')}.js`
    : pattern;

export function publishManifest(manifest: PackageManifest): Record<string, unknown> {
  const exports = Object.fromEntries(
    Object.entries(manifest.exports ?? {}).map(([key, target]) => [key, mapTarget(target)]),
  );
  const dot = manifest.exports?.['.'];
  const entry = typeof dot === 'string' ? mapTarget(dot) : undefined;
  const entryFields = entry && typeof entry === 'object'
    ? { main: entry.default, types: entry.types }
    : {};
  const dependencies = Object.fromEntries(
    Object.entries(manifest.dependencies ?? {}).map(([name, version]) => [
      name,
      name.startsWith('@merlin/') && version === '*' ? manifest.version : version,
    ]),
  );
  const bin = manifest.bin
    ? Object.fromEntries(
        Object.entries(manifest.bin).map(([name, target]) => [
          name,
          target.replace(/^\.\/src\//, './dist/').replace(/\.ts$/, '.js'),
        ]),
      )
    : undefined;
  const sideEffects = Array.isArray(manifest.sideEffects)
    ? manifest.sideEffects.map(mapSideEffect)
    : manifest.sideEffects;
  return {
    name: manifest.name,
    version: manifest.version,
    type: 'module',
    private: false,
    description: manifest.description,
    license: manifest.license,
    engines: manifest.engines ?? { node: '>=22.12' },
    exports,
    ...entryFields,
    files: manifest.files ?? ['dist'],
    ...(bin ? { bin } : {}),
    sideEffects,
    dependencies: Object.keys(dependencies).length > 0 ? dependencies : undefined,
    peerDependencies: manifest.peerDependencies,
    peerDependenciesMeta: manifest.peerDependenciesMeta,
    publishConfig: { access: 'public' },
  };
}
