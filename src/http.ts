import { API_CACHE_TTL_SECONDS, API_S_MAXAGE_SECONDS, API_STALE_WHILE_REVALIDATE_SECONDS, HSTS_MAX_AGE_SECONDS } from "./constants.js";

const SECURITY_HEADERS = {
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "geolocation=(), camera=(), microphone=()",
  // script-src carries one hash: research.html's single inline language-swap
  // script. Every other script on the three pages is same-origin with a src
  // attribute, and no page carries an inline event handler. The MapLibre
  // module worker is created from a same-origin URL, so worker-src needs
  // only 'self' plus blob: for its documented fallback.
  "content-security-policy": [
    "default-src 'self'",
    "script-src 'self' 'sha256-XiomeF7mlZ+Hhd4UgR38z8/1eWfRH0G7QkAw0+Ro0ts='",
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self' data:",
    // connect-src lists the tile and API hosts the client fetches at runtime:
    // MapLibre pulls raster tiles through fetch, so tile hosts belong here as
    // well as in img-src. The rainviewer radar host comes from its API
    // response and must be https, so tilecache is named explicitly.
    "connect-src 'self' https://s3.amazonaws.com https://api.open-meteo.com https://air-quality-api.open-meteo.com https://api.rainviewer.com https://tilecache.rainviewer.com https://gibs.earthdata.nasa.gov https://firms.modaps.eosdis.nasa.gov https://tiles.openfreemap.org https://services.arcgisonline.com https://tile.openstreetmap.org",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
  ].join("; "),
};
const ALLOWED_ORIGIN = "https://dhaka.nonarkara.org";
export function applySecurityHeaders(headers: Headers): void {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(key, value);
  }
  headers.set("access-control-allow-origin", ALLOWED_ORIGIN);
  // Append rather than set: the asset pipeline may already carry a Vary
  // (Accept-Encoding) that must survive for cache negotiation to stay correct.
  const vary = headers.get("vary");
  if (!vary) headers.set("vary", "Origin");
  else if (!/(?:^|,)\s*origin\s*(?:,|$)/i.test(vary)) headers.append("vary", "Origin");
  headers.set("strict-transport-security", `max-age=${HSTS_MAX_AGE_SECONDS}`);
}
/**
 * Applied at the worker boundary to every response, including the plain-text
 * tile-store errors that never reach jsonResponse. Idempotent: a response
 * that already carries the header keeps it, so the deliberate tile CORS
 * wildcard is not overwritten here.
 */
export function ensureBaselineHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  let changed = false;
  if (!headers.has("x-content-type-options")) {
    headers.set("x-content-type-options", "nosniff");
    changed = true;
  }
  if (!headers.has("strict-transport-security")) {
    headers.set("strict-transport-security", `max-age=${HSTS_MAX_AGE_SECONDS}`);
    changed = true;
  }
  if (!changed) return response;
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
export function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("access-control-allow-methods", "GET, HEAD, OPTIONS");
  headers.set("access-control-allow-headers", "Range, Content-Type, Accept");
  applySecurityHeaders(headers);
  // An unavailable answer is not an answer. A shared cache that is allowed to
  // keep it for five minutes — and to serve it stale for ten more — keeps
  // serving a dead upstream long after it recovers. A failure is stored by
  // nobody.
  const status = init.status ?? 200;
  const bodyStatus = (body as { status?: unknown } | null | undefined)?.status;
  const failed = status >= 400 || bodyStatus === "unavailable";
  if (!headers.has("cache-control")) {
    headers.set(
      "cache-control",
      failed ? "no-store" : `public, max-age=${API_CACHE_TTL_SECONDS}, s-maxage=${API_S_MAXAGE_SECONDS}, stale-while-revalidate=${API_STALE_WHILE_REVALIDATE_SECONDS}`,
    );
  }
  return new Response(JSON.stringify(body), { ...init, headers });
}
