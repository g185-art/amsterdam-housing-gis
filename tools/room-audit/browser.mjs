import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {blocked, inspect} from './audit.mjs';

// One ephemeral browser context per page. Do not follow navigation to other
// paths, submit forms, load trackers, or carry login data between visits.
export async function capture(browser, source) {
  const {url} = source;
  const context = await browser.newContext({
    locale: 'en-GB', acceptDownloads: false, serviceWorkers: 'block',
    viewport: {width: 1366, height: 900}
  });
  let redirected = false;
  let navigationError;
  try {
    const page = await context.newPage();
    const origin = new URL(url).origin;
    const read = async route => {
      let response;
      try {
        response = await route.fetch({maxRedirects: 0, timeout: 12_000});
        if (route.request().isNavigationRequest() && response.status() >= 400) {
          navigationError = "http_" + response.status();
          return await route.abort();
        }
        if (response.status() >= 300 && response.status() < 400) {
          if (route.request().isNavigationRequest()) redirected = true;
          await route.abort();
        } else await route.fulfill({response});
      } catch {
        await route.abort().catch(() => {});
      } finally {
        await response?.dispose().catch(() => {});
      }
    };
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', route => {
      const req = route.request();
      if (req.isNavigationRequest()) {
        let main;
        try { main = req.frame() === page.mainFrame(); }
        catch { return route.abort(); }
        if (main && req.url() !== url) redirected = true;
        return main && req.url() === url && req.method() === 'GET' && !req.redirectedFrom()
          ? read(route) : route.abort();
      }
      const safe = req.method() === 'GET' && new URL(req.url()).origin === origin &&
        ['script', 'stylesheet', 'xhr', 'fetch'].includes(req.resourceType());
      return safe ? read(route) : route.abort();
    });
    page.setDefaultTimeout(15_000);
    const response = await page.goto(url, {waitUntil: 'domcontentloaded'});
    if (navigationError) return {url, error: navigationError};
    if (!response || redirected || response.request().redirectedFrom() || page.url() !== url) {
      return {url, error:'url_mismatch'};
    }
    if (!response.ok()) return {url, error:'http_' + response.status()};
    if (!/^text\/html\b/i.test(response.headers()['content-type'] ?? '')) return {url, error:'not_html'};
    await page.waitForFunction(() => /base rent from|from\s*€|access denied|verify you are human/i.test(document.body?.innerText),
      null, {timeout: 4_000}).catch(() => {});
    const snapshot = await page.evaluate(() => {
      const text = document.body?.innerText ?? '';
      const challenge = [...document.querySelectorAll('iframe[src*="challenge"],iframe[src*="captcha"],#challenge-running')]
        .some(el => el.getClientRects().length && el.offsetHeight > 70);
      return {url: location.href, text, challenge};
    });
    if (redirected || snapshot.url !== url) return {url, error: 'url_mismatch'};
    if (snapshot.challenge || blocked(snapshot.text)) return {url, error: 'blocked'};
    return {url, text: snapshot.text, observed_at: new Date().toISOString()};
  } catch (e) {
    if (navigationError) return {url, error: navigationError};
    return {url, error: redirected ? 'url_mismatch' : e.name === 'TimeoutError' ? 'timeout' : 'navigation_failed'};
  } finally {
    await context.close();
  }
}

export async function collect(pages, visit, wait = delay) {
  const paused = new Set(), rows = [];
  for (const [i, source] of pages.entries()) {
    const origin = new URL(source.url).origin;
    let input;
    if (paused.has(origin)) input = {url: source.url, error:'origin_paused'};
    else {
      if (i) await wait(3000);
      input = await visit(source);
      if (input.error || blocked(input.text)) paused.add(origin);
    }
    rows.push(...inspect(source, input, 'browser'));
  }
  return rows;
}

export async function browse(pages) {
  const {chromium} = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH || undefined});
  try { return await collect(pages, source => capture(browser, source)); }
  finally { await browser.close(); }
}
