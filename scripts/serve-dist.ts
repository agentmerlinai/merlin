import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIST, artifactLabel, verifyArtifact } from './artifact.ts';

export { DIST };

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};

/* Static server for the built artifact. Preview and the CI page tests share it,
   so what you open locally is served exactly like GitHub Pages serves it:
   directory URLs resolve to index.html, anything else 404s. The artifact is
   verified first: a stale or partial build must never answer a request. */
export function startServer(
  root = DIST,
  { port = 0, host = '127.0.0.1', allowStale = false }: { port?: number; host?: string; allowStale?: boolean } = {},
): Promise<http.Server> {
  if (path.resolve(root) === DIST && !allowStale) verifyArtifact({ dist: DIST });
  const server = http.createServer((req, res) => {
    const url = req.url ?? '/';
    let rel = decodeURIComponent(url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve(root, rel);
    const type = MIME[path.extname(file)];
    if (!file.startsWith(root + path.sep) || !type) {
      res.writeHead(404).end();
      return;
    }
    try {
      /* Read before the head: a missing file must never follow a sent 200. */
      const body = fs.readFileSync(file);
      res.writeHead(200, { 'content-type': type });
      res.end(body);
    } catch {
      if (res.headersSent) res.destroy();
      else res.writeHead(404).end();
    }
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, host, () => resolve(server));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let stamp: ReturnType<typeof verifyArtifact>;
  try {
    stamp = verifyArtifact({ dist: DIST });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
  const port = Number(process.env['PORT'] ?? 4173);
  await startServer(DIST, { port });
  console.log(`preview: http://localhost:${port}/ · ${artifactLabel(stamp)}`);
}
