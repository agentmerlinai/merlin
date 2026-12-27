/* The tool-level substitution as one chain. The image blocks the harness's
   built-in spawn tool at the tool list (retired figure, drawn strike), puts
   profile-named orchestrator tools in its place, and the model call crosses
   the control channel to the host broker, which spins up a full VM per child. */

import { Illustration, compileIllustration, type IllustrationSpec } from '@merlin/ui';

const spec: IllustrationSpec = {
  id: 'runtime-spawn',
  layout: 'focus',
  alt: 'Tool-level substitution. A harness lists its built-in spawn tool. The image blocks that tool: a deny rule, the spawner switched off, or no sub-agent package. In its place sit orchestrator MCP tools, named by an image profile. When the model calls one, the in-guest proxy forwards the call over the control channel to the host broker, which spins up a full VM for the child sub-agent.',
  caption: 'Built-in spawn tool blocked. Orchestrator tools in its place. Each call spins up a full VM.',
  figures: [
    { id: 'harness', figure: 'artifact', title: 'Harness', meta: 'built-in spawn tool listed', icon: 'robot', tone: 'contrast' },
    { id: 'native-blocked', figure: 'artifact', title: 'Native tool blocked', meta: 'deny · spawner off · no package', icon: 'x', tone: 'tertiary', state: 'retired' },
    { id: 'proxy-tools', figure: 'support', title: 'Proxy tools', meta: 'MCP · profile names · delegate', icon: 'plug', tone: 'accent', badge: 'spawn / wait or sync' },
    { id: 'broker', figure: 'support', title: 'Host broker', meta: 'control port · budgets checked', icon: 'cpu', tone: 'contrast' },
    { id: 'child-vm', figure: 'hero', title: 'Sub-agent VM', meta: 'full VM · own slot · own disk', icon: 'monitor', tone: 'primary', badge: 'One VM per child' },
  ],
  links: [
    { from: 'harness', to: 'native-blocked', label: 'tool removed at build', kind: 'path', tone: 'ink' },
    { from: 'native-blocked', to: 'proxy-tools', label: 'replaced by', kind: 'wave', tone: 'primary' },
    { from: 'proxy-tools', to: 'broker', label: 'call crosses control channel', detail: 'in-guest proxy · fixed port', kind: 'curly', tone: 'ink' },
    { from: 'broker', to: 'child-vm', label: 'spins up', detail: 'fresh boot by default', kind: 'wave', tone: 'accent' },
  ],
};

export function SpawnIllustration() {
  return <Illustration drawing={compileIllustration(spec)} />;
}
