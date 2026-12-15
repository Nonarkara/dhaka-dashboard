// Modeled weather and air reads (Open-Meteo / CAMS), validated before caching.
import type { RouteContext } from "./context.js";
import { AIR_STATIONS } from "../dhaka-data.js";
import { jsonResponse } from "../http.js";
import { fetchWithCache } from "../upstream.js";
import { validateCurrentModel, currentModelReason, validateRainfall24h } from "../current-model.js";
import { CITY_CENTER, CITY_BBOX, haversineDistanceKm } from "../geo.js";

export async function handleWeather(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/weather ───────────────────────────────────────────────────
    if (url.pathname === "/api/atlas/weather") {
      const cacheKey = "weather:dhaka";
      const { data, error } = await fetchWithCache(
        cacheKey,
        15 * 60 * 1000, // 15 mins
        async () => {
          const res = await fetch(
            `${env.OPEN_METEO_BASE ?? "https://api.open-meteo.com"}/v1/forecast?latitude=${CITY_CENTER.lat}&longitude=${CITY_CENTER.lng}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure&hourly=temperature_2m,precipitation_probability,rain&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Asia%2FDhaka&forecast_days=3`,
            { signal: AbortSignal.timeout(10000), headers: { "user-agent": "dhaka-3d-atlas/1.0 (dhaka.nonarkara.org)" } },
          );
          if (!res.ok) throw new Error(`Open-Meteo returned status ${res.status}`);
          const payload = await res.json() as { current?: Record<string, unknown> };
          validateCurrentModel(payload, "weather");
          return payload;
        },
        null,
        candidate => validateCurrentModel(candidate, "weather"),
      );

      if (!data) {
        return jsonResponse(
          {
            status: "unavailable",
            reasonCode: currentModelReason(error),
            message: "Open-Meteo weather endpoint could not be reached.",
            error,
            timestamp: new Date().toISOString(),
            provenance: "unavailable",
          },
          { status: 503 },
        );
      }

      return jsonResponse({
        status: "ok",
        city: "Dhaka",
        source: "Open-Meteo Weather API",
        source_url: "https://open-meteo.com/en/docs",
        provenance: "modeled",
        data,
      });
    }
  return null;
}

export async function handleAirQuality(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/air-quality ───────────────────────────────────────────────
    if (url.pathname === "/api/atlas/air-quality") {
      const cacheKey = "air-quality:dhaka";
      const { data, error } = await fetchWithCache(
        cacheKey,
        20 * 60 * 1000, // 20 mins
        async () => {
          const res = await fetch(
            `${env.OPEN_METEO_AIR_BASE ?? "https://air-quality-api.open-meteo.com"}/v1/air-quality?latitude=${CITY_CENTER.lat}&longitude=${CITY_CENTER.lng}&current=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,us_aqi&hourly=pm2_5,pm10,us_aqi&timezone=Asia%2FDhaka&forecast_hours=72`,
            { signal: AbortSignal.timeout(10000), headers: { "user-agent": "dhaka-3d-atlas/1.0 (dhaka.nonarkara.org)" } },
          );
          if (!res.ok) throw new Error(`Open-Meteo Air API returned ${res.status}`);
          const payload = await res.json() as { current?: Record<string, unknown> };
          validateCurrentModel(payload, "air");
          return payload;
        },
        null,
        candidate => validateCurrentModel(candidate, "air"),
      );

      if (!data) {
        return jsonResponse(
          {
            status: "unavailable",
            reasonCode: currentModelReason(error),
            message: "Air quality model service unreachable.",
            error,
            timestamp: new Date().toISOString(),
            provenance: "unavailable",
          },
          { status: 503 },
        );
      }

      return jsonResponse({
        status: "ok",
        city: "Dhaka",
        source: "Copernicus Atmosphere Monitoring Service (CAMS) / Open-Meteo",
        source_url: "https://air-quality-api.open-meteo.com",
        provenance: "modeled",
        stations: AIR_STATIONS,
        data,
      });
    }
  return null;
}

export async function handleRainfall(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/rainfall ──────────────────────────────────────────────────
    if (url.pathname === "/api/atlas/rainfall") {
      const cacheKey = "rainfall:catchments";
      const { data, error } = await fetchWithCache(
        cacheKey,
        20 * 60 * 1000,
        async () => {
          const points = [
            { id: "buriganga", name: "Buriganga query point", name_bn: "বুড়িগঙ্গা অনুসন্ধান বিন্দু", lat: 23.7001, lng: 90.4150 },
            { id: "turag", name: "Turag query point", name_bn: "তুরাগ অনুসন্ধান বিন্দু", lat: 23.7980, lng: 90.3420 },
            { id: "balu", name: "Balu Corridor", name_bn: "বালু অনুসন্ধান বিন্দু", lat: 23.7140, lng: 90.5050 },
            { id: "tongi", name: "Tongi North", name_bn: "টঙ্গী উত্তর অনুসন্ধান বিন্দু", lat: 23.8890, lng: 90.4010 },
            { id: "savar", name: "Savar West", name_bn: "সাভার পশ্চিম অনুসন্ধান বিন্দু", lat: 23.8583, lng: 90.2667 },
          ];
          const results = await Promise.all(
            points.map(async (p) => {
              try {
                const r = await fetch(
                  `${env.OPEN_METEO_BASE ?? "https://api.open-meteo.com"}/v1/forecast?latitude=${p.lat}&longitude=${p.lng}&current=precipitation,rain&hourly=precipitation,rain&forecast_hours=24&timezone=Asia%2FDhaka`,
                  { signal: AbortSignal.timeout(10000), headers: { "user-agent": "dhaka-3d-atlas/1.0" } },
                );
                if (!r.ok) throw new Error(`upstream-http-${r.status}`);
                const j = (await r.json()) as {current?: {precipitation?:number}; current_units?:{precipitation?:string}};
                const period=validateRainfall24h(j);
                return {...p,status:"ok",provenance:"modeled",source:"Open-Meteo Weather API",spatialScope:"query_point",retrievedAt:new Date().toISOString(),...period,
                  current_mm:j.current_units?.precipitation==='mm'&&typeof j.current?.precipitation==='number'&&Number.isFinite(j.current.precipitation)&&j.current.precipitation>=0?j.current.precipitation:null};
              } catch {
                return { ...p, status: "unavailable", reasonCode: "upstream-or-invalid-rainfall", timestamp: new Date().toISOString(), current_mm: null, rain_24h_sum_mm: null };
              }
            }),
          );
          return results;
        },
        [],
      );

      return jsonResponse({
        status: data.length && data.every(p => p.status === "ok") ? "ok" : "unavailable",
        timestamp: new Date().toISOString(),
        reasonCode: data.length && data.every(p => p.status === "ok") ? null : "rainfall-incomplete",
        city: "Dhaka",
        source: "Open-Meteo High-Resolution Precipitation Models",
        provenance: "modeled",
        catchments: data,
        error: error || null,
      });
    }
  return null;
}

export async function handleWind(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/wind ──────────────────────────────────────────────────────
    if (url.pathname === "/api/atlas/wind") {
      const cacheKey = "wind:dhaka-grid";
      const { data, error } = await fetchWithCache(
        cacheKey,
        30 * 60 * 1000,
        async () => {
          const res = await fetch(
            `${env.OPEN_METEO_BASE ?? "https://api.open-meteo.com"}/v1/forecast?latitude=${CITY_CENTER.lat}&longitude=${CITY_CENTER.lng}&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=wind_speed_10m,wind_direction_10m&timezone=Asia%2FDhaka&forecast_hours=12`,
            { signal: AbortSignal.timeout(10000), headers: { "user-agent": "dhaka-3d-atlas/1.0" } },
          );
          if (!res.ok) throw new Error("Wind fetch failed");
          const payload = await res.json() as { current?: Record<string, unknown> };
          validateCurrentModel(payload, "wind");
          return payload;
        },
        null,
        candidate => validateCurrentModel(candidate, "wind"),
      );

      return jsonResponse({
        status: data ? "ok" : "unavailable",
        provenance: data ? "modeled" : "unavailable",
        reasonCode: data ? null : currentModelReason(error),
        timestamp: new Date().toISOString(),
        source: "Open-Meteo · surface wind at 10 m (no 925 hPa field)",
        data,
      }, { status: data ? 200 : 503 });
    }
  return null;
}

export async function handleFires(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/fires ─────────────────────────────────────────────────────
    if (url.pathname === "/api/atlas/fires") {
      return jsonResponse({
        status: "unavailable", provenance: "unavailable",
        reasonCode: "firms-feed-not-configured", timestamp: new Date().toISOString(),
        source: "NASA FIRMS", source_url: "https://firms.modaps.eosdis.nasa.gov",
        brick_kiln_hotspots_detected: null,
        note: "No authenticated FIRMS retrieval is configured. Thermal anomalies alone cannot identify brick kilns.",
      }, { status: 503 });
    }
  return null;
}
