/* One owner of "is this artifact current?". The stamp names the source that
   produced the client build, so preview, tests, and deploys refuse to serve or
   bless an artifact that is older than the tree. The fingerprint hashes every
   build input, so an uncommitted edit is as stale as an unmerged branch. */

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

export type ArtifactConfig = {
  root: string;
  dist: string;
  stamp: string;
  inputs: string[];
  outputPaths: () => string[];
};

export type ArtifactStamp = {
  v: 1;
  build: string;
  builtAt: string;
  fingerprint: string;
  routes: string[];
};

export type ArtifactStatus =
  | { ok: true; stamp: ArtifactStamp }
  | { ok: false; reason: 'missing' }
  | { ok: false; reason: 'stale'; stamp: ArtifactStamp; current: string }
  | { ok: false; reason: 'incomplete'; stamp: ArtifactStamp; missing: string[] };

function walk(root: string, rel: string): string[] {
  const full = join(root, rel);
  if (!existsSync(full)) return [];
  if (!statSync(full).isDirectory()) return [rel];
  return readdirSync(full, { withFileTypes: true })
    /* Build outputs are never inputs. A pack run rewrites package dist trees;
       counting them would stale the site artifact on every pack. */
    .filter((entry) => entry.name !== 'node_modules' && entry.name !== 'dist' && entry.name !== '.DS_Store')
    .flatMap((entry) => walk(root, join(rel, entry.name)));
}

const git = (root: string, args: string[]): string => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
};

export function createArtifact(config: ArtifactConfig) {
  const { root, dist, stamp: stampPath, inputs } = config;

  /* Deterministic over path and bytes, so a rebuild of the same tree is fresh
     and any edit marks the artifact stale. */
  const fingerprint = (): string => {
    const hash = createHash('sha256');
    for (const rel of inputs.flatMap((input) => walk(root, input)).sort()) {
      hash.update(rel).update('\0').update(readFileSync(join(root, rel))).update('\0');
    }
    return hash.digest('hex');
  };

  const expectedRoutes = (): string[] => config.outputPaths();

  /* The published identity: the commit a reader is looking at, starred while
     the tree carries uncommitted edits. It changes only on a commit, so a dev
     edit never rewrites the entry documents. */
  const buildId = (): string => {
    const commit = git(root, ['rev-parse', '--short', 'HEAD']) || 'unknown';
    return git(root, ['status', '--porcelain']) ? `${commit}*` : commit;
  };

  /* The one place the build stamp is minted. Prerender calls it after every
     route document exists, so the stamp never describes a partial build. */
  const write = (): ArtifactStamp => {
    const stamp: ArtifactStamp = {
      v: 1,
      build: buildId(),
      builtAt: new Date().toISOString(),
      fingerprint: fingerprint(),
      routes: expectedRoutes(),
    };
    writeFileSync(stampPath, `${JSON.stringify(stamp, null, 2)}\n`);
    return stamp;
  };

  const read = (): ArtifactStamp | null => {
    try {
      return JSON.parse(readFileSync(stampPath, 'utf8')) as ArtifactStamp;
    } catch {
      return null;
    }
  };

  /* Missing, stale, or partial. The caller decides whether to throw. */
  const status = ({ dist: target = dist }: { dist?: string } = {}): ArtifactStatus => {
    const stamp = read();
    if (!stamp) return { ok: false, reason: 'missing' };
    const current = fingerprint();
    if (stamp.fingerprint !== current) return { ok: false, reason: 'stale', stamp, current };
    const missing = expectedRoutes().filter((out) => !existsSync(join(target, out)));
    if (missing.length > 0) return { ok: false, reason: 'incomplete', stamp, missing };
    return { ok: true, stamp };
  };

  const describe = (result: ArtifactStatus): string => {
    const fix = 'run "npm run preview:fresh" (or "npm run build")';
    if (result.ok) return `artifact: ${result.stamp.build}`;
    if (result.reason === 'missing') return `artifact: no build stamp at ${relative(root, stampPath)}; ${fix}`;
    if (result.reason === 'stale') {
      return `artifact: dist/client is stale (built ${result.stamp.builtAt} from ${result.stamp.fingerprint.slice(0, 8)}, tree is ${result.current.slice(0, 8)}); ${fix}`;
    }
    return `artifact: build is incomplete, ${result.missing.length} route(s) missing (${result.missing.slice(0, 3).join(', ')}…); ${fix}`;
  };

  const verify = ({ dist: target = dist }: { dist?: string } = {}): ArtifactStamp => {
    const result = status({ dist: target });
    if (!result.ok) throw new Error(describe(result));
    return result.stamp;
  };

  const label = (stamp: ArtifactStamp): string =>
    `${stamp.build} · ${stamp.fingerprint.slice(0, 8)} · ${stamp.builtAt} · ${stamp.routes.length} routes`;

  return { fingerprint, expectedRoutes, buildId, write, read, status, describe, verify, label };
}
