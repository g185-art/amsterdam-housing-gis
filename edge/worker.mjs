import {recordHomeView} from "./home-views.mjs";
export {HomepageViews} from "./home-views.mjs";
import {publicView} from './shared-v0.mjs';
import { serveFixtureTelemetry } from './fixture-telemetry.mjs';

const policy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://service.pdok.nl; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

export default {
 async fetch(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/api/home-views') return recordHomeView(request, env);
  const headers = {'Content-Security-Policy':policy, 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer'};
  if (url.pathname === '/api/monitoring') return serveFixtureTelemetry(request, env, headers);
  if (url.pathname === '/api/v0') {
   Object.assign(headers, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
   if (url.search) return new Response(null, {status:404, headers});
   if (request.method !== 'GET') return new Response(null, {status:405, headers:{...headers, Allow:'GET'}});
   try {
    const snapshot = await env.PUBLIC_SNAPSHOT?.get('v0');
    if(snapshot)return new Response(JSON.stringify(publicView(JSON.parse(snapshot))),{headers});
   } catch {
    // The browser falls back to the static directory during snapshot outages.
   }
   return new Response('{"error":"Snapshot unavailable"}', {status:503, headers});
  }
  return new Response(null, {status:404, headers});
 }
};
