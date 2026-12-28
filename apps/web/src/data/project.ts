/* One project, one address. Every link to the repo and to the team resolves
   here, so a rename lands once and no page can point at a stale fork. */
const url = 'https://github.com/agentmerlinai/merlin';

export const repo = {
  url,
  star: url,
  fork: `${url}/fork`,
  /* One address for every repository link. A page never spells the host. */
  blob: (path: string) => `${url}/blob/main/${path}`,
  tree: (path: string) => `${url}/tree/main/${path}`,
} as const;

/* The team address is the site: the story and the ending both send the reader
   there, so one URL serves both. The stage is stated in the ending's own
   sentence, next to the invitation it qualifies. */
/* External references a page may link. Addresses live here, like the repo's,
   so a move lands once. */
export const freeHandUrl = 'https://github.com/microsoft/FreeHand';
export const piDurableUrl = 'https://github.com/earendil-works/pi/tree/main/packages/durable';
export const copilotDocsUrl = 'https://docs.github.com/en/copilot/concepts/agents/cloud-agent/about-cloud-agent';
export const firecrackerSnapshotUrl = 'https://github.com/firecracker-microvm/firecracker/blob/main/docs/snapshotting/snapshot-support.md';
export const firecrackerGettingStartedUrl = 'https://github.com/firecracker-microvm/firecracker/blob/main/docs/getting-started.md';
export const firecrackerCloneNetworkUrl = 'https://github.com/firecracker-microvm/firecracker/blob/main/docs/snapshotting/network-for-clones.md';

export const project = {
  teamUrl: 'https://goatdb.dev',
  /* One authorship line, owned by the site footer. */
  copyright: '© 2026 Agent Merlin',
  license: { label: 'MIT License', href: repo.blob('LICENSE') },
} as const;
