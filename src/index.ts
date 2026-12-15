/**
 * Dhaka Atlas Worker — router only.
 *
 * Handlers live in src/routes/* behind a shared RouteContext; shared
 * helpers live in src/http.ts (headers/responses), src/upstream.ts
 * (caches + collage collection), src/gibs.ts (layer registry), and
 * src/geo.ts (coordinates). This module owns dispatch order, the
 * rate-limit gate, preflight, the scheduled collector, and the static
 * asset fallback with the security header set applied.
 */
import { collectSnapshot } from "./snapshots.js";
import { checkRateLimit } from "./rate-limit.js";
import { RATE_LIMIT_CONFIG } from "./constants.js";
import { applySecurityHeaders, ensureBaselineHeaders, jsonResponse } from "./http.js";
import { buildCollectedCollage } from "./upstream.js";
import type { Env } from "./env.js";
import { handlePmtilePaths, handleBuildings } from "./routes/pmtile.js";
import { handleHealth } from "./routes/health.js";
import { handleAreas, handleDistricts, handleAtThisPoint, handleSources, handleHistory } from "./routes/atlas.js";
import { handleWeather, handleAirQuality, handleRainfall, handleWind, handleFires } from "./routes/weather.js";
import { handleInstrumentsRoute, handleEarthquake, handleSearch, handleExport, handlePeople } from "./routes/misc.js";
import { handleEnvironment } from "./routes/environment.js";
import { handleWatch, handleOutlook } from "./routes/watch.js";
import { handleCollage } from "./routes/collage.js";
import { handleRivers, handleShelters, handleFfwc, handleEconomy, handlePopulation, handleFacilities, handleTransit } from "./routes/dhaka.js";
import type { RouteContext, RouteHandler } from "./routes/context.js";

export type { Env } from "./env.js";

const ROUTES: RouteHandler[] = [
  handlePmtilePaths, handleBuildings, handleHealth,
  handleAreas, handleDistricts, handleAtThisPoint, handleWeather, handleAirQuality,
  handleRainfall, handleWind, handleFires, handleInstrumentsRoute, handleEnvironment,
  handleEarthquake, handleSearch, handleExport, handleWatch, handleOutlook,
  handleRivers, handleShelters, handleFfwc, handleEconomy, handlePeople,
  handlePopulation, handleFacilities, handleSources, handleHistory, handleCollage, handleTransit,
];

const worker = {
  async scheduled(_controller: ScheduledController, env: Env, _ctx: ExecutionContext) {
    const manual = _controller.cron === "manual";
    if (!manual && env.OBSERVATION_DB) {
      await env.OBSERVATION_DB.prepare("UPDATE collector_state SET last_scheduled_at=? WHERE name='collage'")
        .bind(new Date(_controller.scheduledTime).toISOString()).run();
    }
    const result = await collectSnapshot(env, () => buildCollectedCollage(env), Date.now(), manual);
    if (result === "failed") throw Error("scheduled-collection-failed");
    console.log(`snapshot collector: ${result}`);
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    // Every handler answers in the same contract: JSON, a machine-readable
    // reason, and a time. An unguarded throw used to escape as a non-JSON
    // runtime error page, which the client could only report as an
    // unreachable feed, with no reason at all.
    try {
      return ensureBaselineHeaders(await handleRequest(request, env));
    } catch (error) {
      return jsonResponse(
        {
          status: "unavailable",
          reasonCode: "handler-failed",
          message: error instanceof Error ? error.message : "unknown error",
          timestamp: new Date().toISOString(),
        },
        { status: 500 },
      );
    }
  },
};

async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);

  if (request.method === "OPTIONS") {
    // Preflight grants the exact origin and nothing else. applySecurityHeaders
    // always writes ALLOWED_ORIGIN as the CORS answer, which is the correct
    // grant here: a browser compares it against the requesting origin and
    // blocks every other site. No wildcard, no reflected origin.
    const headers = new Headers();
    headers.set("access-control-allow-methods", "GET, HEAD, OPTIONS");
    headers.set("access-control-allow-headers", "Range, Content-Type, Accept");
    applySecurityHeaders(headers);
    return new Response(null, { status: 204, headers });
  }

  // Rate limit API routes
  if (url.pathname.startsWith("/api/")) {
    const verdict = await checkRateLimit(request, env, RATE_LIMIT_CONFIG);
    if (!verdict.allowed) {
      return jsonResponse(
        {
          status: "unavailable",
          reasonCode: "rate-limited",
          message: `Rate limit of ${RATE_LIMIT_CONFIG.limit} requests per minute exceeded.`,
          retryAfter: verdict.retryAfter,
          mode: verdict.mode,
          timestamp: new Date().toISOString(),
        },
        {
          status: 429,
          headers: { "retry-after": String(verdict.retryAfter) },
        },
      );
    }
  }

  // ── Route modules (src/routes/*) ────────────────────────────────────────
  // Dispatch order preserves the pre-split precedence: PMTiles paths first,
  // then the API handlers in their original order. Each handler matches its
  // own pathname exactly and returns null to fall through.
  const ctx: RouteContext = {
    request, env, url,
    selfFetch: (path) => worker.fetch(new Request(new URL(path, request.url), { headers: request.headers }), env),
  };
  for (const route of ROUTES) {
    const response = await route(ctx);
    if (response) return response;
  }

  // ── Fallback to static assets ───────────────────────────────────────────
  // Documents are served here, so this is the response that carries the CSP
  // a browser enforces on the page. jsonResponse already headers its own
  // replies; static assets need the same set applied to them.
  const asset = await env.ASSETS.fetch(request);
  const assetHeaders = new Headers(asset.headers);
  applySecurityHeaders(assetHeaders);
  return new Response(asset.body, {
    status: asset.status,
    statusText: asset.statusText,
    headers: assetHeaders,
  });
}

export default worker;
