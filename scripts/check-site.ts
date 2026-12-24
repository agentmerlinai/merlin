/* Verify what the world can actually load. Every route in the manifest must
   answer 200, render its page, and name the build that the local artifact
   mints. A deploy that silently ships an old or partial site fails here. */
import { readArtifact } from './artifact.ts';
import { routes } from '../apps/web/routes.ts';

const BASE = (process.argv[2] ?? 'https://agentmerlin.ai').replace(/\/$/, '');
const PAGE_ATTEMPTS = 3;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

type PageAttempt = { status?: number; html?: string; built?: string; error?: string };

const stamp = readArtifact();
if (!stamp) {
  console.error('site: no dist/artifact.json; run "npm run build" first');
  process.exit(1);
}
const build = stamp.build;

/* The CDN can serve the previous deploy for a short while. A page counts as
   live only when it answers with this build, so the retry waits for that. */
async function fetchPage(url: string): Promise<PageAttempt | undefined> {
  let last: PageAttempt | undefined;
  for (let attempt = 0; attempt < PAGE_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, { headers: { 'cache-control': 'no-cache' } });
      const html = await response.text();
      const built = /name="merlin-build" content="([^"]*)"/.exec(html)?.[1];
      last = { status: response.status, html, built };
      if (response.status === 200 && built === build) return last;
    } catch (error) {
      last = { error: error instanceof Error ? error.message : String(error) };
    }
    await sleep(2000 * (attempt + 1));
  }
  return last;
}

/* One canary absorbs CDN propagation before the sweep: twenty-eight slow
   retries would turn a late deploy into a twenty-minute job. */
if ((await fetchPage(`${BASE}/`))?.built !== stamp.build) {
  console.error(`site: ${BASE} does not serve build ${stamp.build} yet`);
  process.exit(1);
}

const failures: string[] = [];
for (const route of routes.filter((item) => item.ssr !== false)) {
  const url = BASE + route.path;
  const page = await fetchPage(url);
  if (page?.status !== 200) {
    failures.push(`${route.id}: ${url} answered ${page?.status ?? page?.error}`);
    continue;
  }
  if (!page.html?.includes(`data-page="${route.id}"`)) {
    failures.push(`${route.id}: ${url} rendered another page`);
    continue;
  }
  if (page.built !== stamp.build) {
    failures.push(`${route.id}: ${url} serves build ${page.built ?? 'unknown'}, artifact is ${stamp.build}`);
  }
}

if (failures.length) {
  console.error(`site: ${failures.length} route(s) are not this build (${stamp.build})`);
  for (const failure of failures) console.error(`  ${failure}`);
  process.exit(1);
}
console.log(`site: ${BASE} serves ${stamp.build} on every route`);
