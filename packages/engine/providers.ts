/* A provider is any executable that writes a protocol 1 bundle to its output
   path. The host supplies the command and path; the engine validates the
   bytes. No language plugin API or shared runtime is required. */

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import type { ProviderBundle, ProviderDescriptor } from '@merlin/contracts';
import { assertBundle } from './bundle.ts';

export function runProvider(provider: ProviderDescriptor, { cwd = process.cwd() }: { cwd?: string } = {}): ProviderBundle {
  execSync(provider.command, { cwd, stdio: 'inherit' });
  const out = isAbsolute(provider.out) ? provider.out : join(cwd, provider.out);
  const raw: unknown = JSON.parse(readFileSync(out, 'utf8'));
  return assertBundle(raw, `provider "${provider.id}"`);
}

export function runProviders(
  providers: readonly ProviderDescriptor[],
  { cwd = process.cwd() }: { cwd?: string } = {},
): ProviderBundle[] {
  return providers.map((provider) => runProvider(provider, { cwd }));
}
