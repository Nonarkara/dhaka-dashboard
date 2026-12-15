// The watch aggregation (air + weather via self-fetch) and the outlook desk.
import type { RouteContext } from "./context.js";
import { API_CACHE_TTL_SECONDS } from "../constants.js";
import { jsonResponse } from "../http.js";
import { getOutlook } from "../outlook.js";

export async function handleWatch(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/watch ─────────────────────────────────────────────────────
    if (url.pathname === "/api/atlas/watch") {
      const read = async (path: string) => {
        const response = await ctx.selfFetch(path);
        return await response.json() as { status: string; provenance: string; reasonCode?: string; source?: string; data?: { current?: { time?: string; us_aqi?: number; wind_speed_10m?: number; wind_direction_10m?: number } } };
      };
      const [air, weather] = await Promise.all([
        read("/api/atlas/air-quality"),
        read("/api/atlas/weather"),
      ]);
      const aqi = air.data?.current?.us_aqi;
      const wind = weather.data?.current;
      const missing = (source: string, reasonCode: string) => ({
        status: "unavailable", provenance: "unavailable", reasonCode, source,
        timestamp: new Date().toISOString(), observedAt: null,
      });
      // Rainfall alone does not establish river flood risk or a safe state.
      return jsonResponse({
        status: "partial", city: "Dhaka", timestamp: new Date().toISOString(),
        indicators: {
          airQuality: air.status === "ok" && typeof aqi === "number" && Number.isFinite(aqi) && aqi >= 0 ? {
            status: aqi > 150 ? "danger" : aqi > 100 ? "warning" : "ok",
            provenance: "modeled", us_aqi: aqi, observedAt: air.data?.current?.time,
            category: aqi <= 50 ? "Good" : aqi <= 100 ? "Moderate" : aqi <= 150 ? "Unhealthy for Sensitive Groups" : aqi <= 200 ? "Unhealthy" : aqi <= 300 ? "Very Unhealthy" : "Hazardous",
            source: air.source,
          } : missing("CAMS / Open-Meteo", air.reasonCode || "invalid-current-aqi"),
          weather: weather.status === "ok" && typeof wind?.wind_speed_10m === "number" && Number.isFinite(wind.wind_speed_10m) && wind.wind_speed_10m >= 0 ? {
            status: "ok", provenance: "modeled", wind_speed_10m: wind.wind_speed_10m,
            wind_direction_10m: wind.wind_direction_10m, observedAt: wind.time, source: weather.source,
          } : missing("Open-Meteo", weather.reasonCode || "invalid-current-wind"),
          floodRisk: missing("BWDB / FFWC", "validated-flood-assessment-not-connected"),
          economy: missing("Bangladesh Bank / DSE", "dated-bulletin-not-connected"),
        },
      });
    }
  return null;
}

export async function handleOutlook(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    if (url.pathname === "/api/atlas/outlook") {
      const kind = url.searchParams.get("kind");
      if (kind !== "air" && kind !== "flood") return jsonResponse({status:"unavailable",reasonCode:"invalid-outlook-kind",timestamp:new Date().toISOString()}, {status:400});
      const data = await getOutlook(kind, env) as {status:string};
      return jsonResponse(data, {status:data.status === "ok" ? 200 : 503,headers:{"cache-control":`public, max-age=${API_CACHE_TTL_SECONDS}`}});
    }
  return null;
}
