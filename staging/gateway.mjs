import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath, pathToFileURL} from 'node:url';

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg'
};

export async function createGateway(directory, apiOrigin) {
  const root = await fs.realpath(directory);
  await fs.access(path.join(root, 'index.html'));
  const upstream = new URL(apiOrigin);
  if (!['http:', 'https:'].includes(upstream.protocol) || upstream.username ||
      upstream.password || upstream.href !== upstream.origin + '/') {
    throw new Error('API_ORIGIN must be a plain HTTP(S) origin');
  }

  return http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    // Leaflet uses inline positioning styles and PDOK tiles. No inline scripts
    // or cross-origin API requests are needed in the Railway build.
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://service.pdok.nl; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    const reply = (status, body = '') => {
      res.writeHead(status, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
      res.end(body);
    };
    if (!['GET', 'HEAD'].includes(req.method)) return reply(405);
    if (req.url === '/api/v0') {
      if (req.method !== 'GET') return reply(405);
      try {
        const response = await fetch(new URL('/api/v0', upstream), {
          redirect: 'error', signal: AbortSignal.timeout(10000)
        });
        if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json')) {
          await response.body?.cancel();
          throw new Error('Upstream unavailable');
        }
        res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
        await pipeline(response.body, res);
      } catch {
        if (res.headersSent) res.destroy();
        else reply(503, '{"error":"Data temporarily unavailable"}');
      }
      return;
    }

    const pathname = req.url.split('?')[0];
    const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
    const contentType = relative==='website/ahi-extension.zip'?'application/zip':types[path.extname(relative)];
    if (!contentType || !pathname.startsWith('/') ||
        !relative.split('/').every(part => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(part))) return reply(404);
    try {
      const file = await fs.realpath(path.join(root, relative));
      if (!file.startsWith(root + path.sep)) return reply(404);
      const content = await fs.readFile(file);
      res.writeHead(200, {'Content-Type': contentType, 'Cache-Control': 'no-cache'});
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch {
      reply(404);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const directory = fileURLToPath(new URL('../work/website-dist/', import.meta.url));
  const server = await createGateway(directory, process.env.API_ORIGIN);
  server.listen(Number(process.env.PORT || 8080), process.env.HOST || '127.0.0.1');
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close());
}
