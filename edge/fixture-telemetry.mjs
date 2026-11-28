import { fixtureSummary } from '../cloud/fixture-telemetry.mjs';

const key = 'latest-fixture-summary';
const maxBytes = 4096;
const freshMs = 5 * 60 * 1000;

async function readBody(request) {
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let body = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode());
      bytes += value.byteLength;
      if (bytes > maxBytes) throw Error('Oversized summary');
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function serveFixtureTelemetry(request, env, headers) {
  const reply = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), {
    status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
  if (new URL(request.url).search) return reply(404);
  const kv = env.FIXTURE_TELEMETRY;
  if (!kv) return reply(503);
  if (request.method === 'POST') {
    const token = env.FIXTURE_TELEMETRY_TOKEN;
    if (!token || request.headers.get('Authorization') !== 'Bearer ' + token) return reply(401);
    let summary;
    try { summary = fixtureSummary(await readBody(request)); }
    catch { return reply(400); }
    const now = Date.now();
    if (!summary.lastCheck || now - Date.parse(summary.lastCheck) >= freshMs) return reply(409);
    try {
      const existing = await kv.get(key, { type: 'json' });
      if (existing && (summary.lastCheck <= existing.lastCheck ||
          summary.executions <= existing.executions)) return reply(409);
      await kv.put(key, JSON.stringify({ ...summary, publishedAt: new Date(now).toISOString() }));
      return reply(204);
    } catch { return reply(503); }
  }
  if (request.method !== 'GET') return reply(405);
  try {
    const stored = await kv.get(key, { type: 'json' });
    const now = Date.now();
    const summary = fixtureSummary(stored, now);
    const publishedAt = stored.publishedAt;
    const publishedMs = Date.parse(publishedAt);
    if (!Number.isFinite(publishedMs) || publishedMs > now + 10000) return reply(503);
    const state = summary.lastSuccess && now - Date.parse(summary.lastSuccess) < freshMs &&
      now - publishedMs < freshMs ? 'online' : 'stale';
    return reply(200, { ...summary, provenance: 'cloud-fixture', publishedAt, state });
  } catch { return reply(503); }
}
