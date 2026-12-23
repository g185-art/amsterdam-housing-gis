// Local HTTP server only. Does not depend on a supplier website.
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {capture} from './browser.mjs';
import {inspect, sources} from './audit.mjs';

test('Chromium renders a profile and stops on redirects, challenge pages and HTTP limits', async t => {
  const {chromium} = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined});
  t.after(() => browser.close());
  const visited = [];
  const server = createServer((req, res) => {
    visited.push(req.url);
    if (req.url === '/redirect') return res.writeHead(302,{location:'/do-not-load'}).end();
    if (req.url === '/limit') return res.writeHead(429).end();
    res.setHeader('Content-Type','text/html; charset=utf-8');
    const html = '<h1>Standard Studio</h1><div>Base Rent From</div><div>€ 972.91</div>' +
      '<div>p/m</div><div>Service Charges</div><div>45</div><div>Size</div><div>26 m<sup>2</sup></div>' +
      '<div>Suitable for</div><div>1 person</div>';
    res.end(req.url === '/blocked' ? 'Access denied' :
      '<body><script>document.body.innerHTML=' + JSON.stringify(html) + '</script></body>');
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => {server.closeAllConnections();server.close();});
  const visit = path => capture(browser, {url: 'http://127.0.0.1:' + server.address().port + path});
  const snapshot = await visit('/ok');
  const page = sources().find(p => p.url.endsWith('/standard-studio'));
  const [row] = inspect(page,{...snapshot,url:page.url},'browser');
  assert.equal(row.facts.rent_min,972.91);
  assert.equal(row.facts.size_min_m2,26);
  assert.equal(row.facts.capacity,1);
  assert.equal((await visit('/limit')).error,'http_429');
  assert.equal((await visit('/blocked')).error,'blocked');
  assert.equal((await visit('/redirect')).error,'url_mismatch');
  assert.ok(!visited.includes('/do-not-load'));
});
