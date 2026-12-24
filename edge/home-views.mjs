// One SQLite-backed Durable Object for the whole site. No per-visitor records.
export class HomepageViews {
  constructor(ctx) {
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY, total INTEGER NOT NULL)');
  }
  async fetch() {
    const {total} = this.sql.exec(
      'INSERT INTO visits VALUES (1, 1) ON CONFLICT(id) DO UPDATE SET total = total + 1 RETURNING total'
    ).one();
    return Response.json({total}, {headers:{'Cache-Control':'no-store'}});
  }
}

export async function recordHomeView(request, env) {
  const url = new URL(request.url);
  const reject = status => new Response(null,{status,headers:{'Cache-Control':'no-store'}});
  if (request.method !== 'POST') return reject(405);
  if (url.search || Number(request.headers.get('Content-Length'))!==0 || request.headers.get('Origin') !== url.origin ||
      request.headers.get('Sec-Fetch-Site') !== 'same-origin' ||
      request.headers.get('X-AHI-View') !== 'home') return reject(403);
  try {
    const counter = env.HOME_VIEWS.getByName('home-v1');
    // Do not forward IP, visitor headers, query strings or cookies.
    return await counter.fetch('https://counter.internal/increment',{method:'POST'});
  } catch {
    return reject(503);
  }
}
