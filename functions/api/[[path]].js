// Cloudflare Pages Function — reverse proxy to api.z.ai
// Catches every request to /api/*, attaches the secret token server-side,
// and forwards it upstream. The token NEVER reaches the browser.
//
// Set the secret once (Pages > Settings > Environment variables, or CLI):
//   npx wrangler pages secret put ZAI_TOKEN
//
// Locally, put it in .dev.vars:  ZAI_TOKEN=ey... (value only, no "Bearer ")
//
// Edge caching (the throttle): successful GETs are cached at the edge for
// CACHE_TTL seconds. However often the browser refreshes — repeated clicks,
// multiple tabs, several devices — z.ai is hit AT MOST once per window per
// data center. That is what keeps us from looking abusive. Bump the window
// by setting the CACHE_TTL env var (seconds); defaults to 60.

const UPSTREAM = 'https://api.z.ai';
const DEFAULT_TTL = 60; // seconds

export async function onRequest(context) {
  const { request, env } = context;

  if (!env.ZAI_TOKEN) {
    return json({ success: false, message: 'ZAI_TOKEN secret is not configured' }, 500);
  }

  // Only allow safe, read-only methods through the proxy.
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return json({ success: false, message: 'Method not allowed' }, 405);
  }

  const url = new URL(request.url);
  const ttl = clampTtl(env.CACHE_TTL);

  // Cache key: a clean GET keyed only by path+query (no auth header, no
  // client headers) so every browser refresh collapses onto one entry.
  const cache = caches.default;
  const cacheKey = new Request(url.origin + url.pathname + url.search, { method: 'GET' });

  // Serve from the edge if we fetched this within the TTL window.
  if (ttl > 0 && request.method === 'GET') {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const r = new Response(hit.body, hit);
      r.headers.set('X-Cache', 'HIT');
      return r;
    }
  }

  const target = UPSTREAM + url.pathname + url.search;

  const upstream = await fetch(target, {
    method: request.method,
    headers: {
      // In a server/Worker context these are NOT forbidden headers,
      // so unlike the browser we can actually set them.
      'Authorization': 'Bearer ' + env.ZAI_TOKEN.replace(/^Bearer\s+/i, ''),
      'Accept': 'application/json, text/plain, */*',
      'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0',
      'Origin': 'https://z.ai',
      'Referer': 'https://z.ai/',
    },
  });

  // Buffer the body so we can both return it and store a copy in the cache.
  const body = await upstream.arrayBuffer();
  const contentType = upstream.headers.get('Content-Type') || 'application/json';

  const headers = {
    'Content-Type': contentType,
    'X-Cache': 'MISS',
    // Tell the edge (and browser) how long this stays fresh.
    'Cache-Control': ttl > 0 ? `public, max-age=${ttl}` : 'no-store',
  };

  // Only cache genuinely successful GET responses — never errors.
  if (ttl > 0 && request.method === 'GET' && upstream.status === 200) {
    const toCache = new Response(body, { status: 200, headers });
    context.waitUntil(cache.put(cacheKey, toCache.clone()));
    return toCache;
  }

  return new Response(body, { status: upstream.status, headers });
}

function clampTtl(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_TTL;
  // 0 disables caching; otherwise keep it sane (1s .. 1h).
  if (n <= 0) return 0;
  return Math.min(Math.max(Math.floor(n), 1), 3600);
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
