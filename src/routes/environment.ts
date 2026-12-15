// The environment report: every GIBS layer's dated availability, honestly refused when absent.
import type { RouteContext } from "./context.js";
import { DAY_MS } from "../constants.js";
import { jsonResponse } from "../http.js";
import { fetchWithCache } from "../upstream.js";
import { GIBS_LAYERS, GIBS_AVAILABILITY_TTL_MS, resolveGibsLayer, resolveRadarLayer, type GibsLayerReport } from "../gibs.js";
import { GIBS_CATALOGUE_CAPTURED } from "../gibs-catalogue.js";

export async function handleEnvironment(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/environment ───────────────────────────────────────────────
    if (url.pathname === "/api/atlas/environment") {
      const { data, error } = await fetchWithCache<GibsLayerReport[]>(
        "gibs:environment",
        GIBS_AVAILABILITY_TTL_MS,
        async () => {
          const gibs = await Promise.all(GIBS_LAYERS.map((spec) => resolveGibsLayer(spec, env)));
          const radar = await resolveRadarLayer(env);
          return [...gibs, radar];
        },
        [],
        reports => {
          const oldestDate = new Date(Date.now() - 3 * DAY_MS).toISOString().slice(0, 10);
          for (const report of reports) {
            const age = Date.now() - Date.parse(report.availability_checked_at);
            if (!Number.isFinite(age) || age < 0 || age >= GIBS_AVAILABILITY_TTL_MS ||
              (report.status === "ok" && report.kind === "gibs-raster" && (!report.latest_date || report.latest_date < oldestDate))) {
              throw new Error("gibs-availability-expired");
            }
          }
        },
      );

      const anyOk = data.some((l) => l.status === "ok");
      const allOk = data.length === GIBS_LAYERS.length + 1 && data.every(l=>l.status === "ok");
      return jsonResponse(
        {
          status: allOk ? "ok" : anyOk ? "partial" : "unavailable",
          reasonCode: allOk ? null : anyOk ? "some-environment-layers-unavailable" : error ? "upstream-unreachable" : "gibs-no-observation",
          timestamp: new Date().toISOString(),
          city: "Dhaka",
          provenance: "measured",
          date: new Date().toISOString().split("T")[0],
          source: "NASA GIBS WMTS · epsg3857/best · observation date resolved per layer by decoding the tile",
          catalogue_captured: GIBS_CATALOGUE_CAPTURED,
          availability_ttl_seconds: GIBS_AVAILABILITY_TTL_MS / 1000,
          layers: data,
        },
        { status: anyOk ? 200 : 503, headers: {"cache-control": "no-store"} },
      );
    }
  return null;
}
