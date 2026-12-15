import { decode as decodeJpeg } from "jpeg-js";
import { inspectGibsTile, workerInflate } from "./gibs-png.js";
import { GIBS_BASE } from "./satellite.js";
import type { Env } from "./env.js";
import { DAY_MS } from "./constants.js";

// ── NASA GIBS layer registry ───────────────────────────────────────────────
// Layer id, tile matrix set and file format are validated against the GIBS
// WMTS capabilities catalogue by scripts/test-environment-contract.mjs.
// Never add a layer here without confirming it exists in that catalogue, and
// never claim an observation date that was not actually fetched.

export interface GibsLayerSpec {
  id: string;
  name: string;
  provider: string;
  tileLevel: number;
  format: "png" | "jpg";
  probe: { z: number; y: number; x: number };
}

export interface GibsLayerReport {
  id: string;
  name: string;
  provider: string;
  kind: "gibs-raster" | "json-endpoint";
  template: string | null;
  endpoint: string | null;
  tile_level: number | null;
  format: string | null;
  status: "ok" | "unavailable";
  latest_date: string | null;
  availability_checked_at: string;
  reasonCode: string | null;
}

export const GIBS_AVAILABILITY_TTL_MS = 60_000;

export const GIBS_LAYERS: GibsLayerSpec[] = [
  {
    id: "VIIRS_NOAA20_CorrectedReflectance_TrueColor",
    name: "VIIRS True Color Surface Reflectance",
    provider: "NASA GIBS / NOAA-20",
    tileLevel: 9,
    format: "jpg",
    probe: { z: 9, y: 221, x: 384 },
  },
  {
    id: "MODIS_Combined_MAIAC_L2G_AerosolOpticalDepth",
    name: "MAIAC Aerosol Optical Depth",
    provider: "NASA GIBS / MODIS Terra + Aqua",
    tileLevel: 7,
    format: "png",
    probe: { z: 7, y: 55, x: 96 },
  },
  {
    id: "VIIRS_NOAA20_DayNightBand",
    name: "VIIRS Day/Night Band Night-Time Radiance",
    provider: "NASA GIBS / NOAA-20",
    tileLevel: 7,
    format: "png",
    probe: { z: 7, y: 55, x: 96 },
  },
  {
    id: "VIIRS_Combined_Flood_1-Day",
    name: "Combined Flood Detection (1-day window)",
    provider: "NASA GIBS / VIIRS NOAA-20 + NOAA-21",
    tileLevel: 9,
    format: "png",
    probe: { z: 9, y: 221, x: 384 },
  },
];

function gibsTemplate(spec: GibsLayerSpec, date: string | null, base: string = GIBS_BASE): string {
  const t = date ? `${date}/` : "";
  return `${base}/${spec.id}/default/${t}GoogleMapsCompatible_Level${spec.tileLevel}/{z}/{y}/{x}.${spec.format}`;
}

async function gibsTileAvailable(spec: GibsLayerSpec, date: string | null, base: string = GIBS_BASE): Promise<boolean> {
  const p = spec.probe;
  const t = date ? `${date}/` : "";
  const url = `${base}/${spec.id}/default/${t}GoogleMapsCompatible_Level${spec.tileLevel}/${p.z}/${p.y}/${p.x}.${spec.format}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return false;
    const expectedType = spec.format === "jpg" ? "image/jpeg" : "image/png";
    if (res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== expectedType) return false;
    const buf = await res.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > 2 * 1024 * 1024) return false;
    if (spec.format === "jpg") {
      // HTTP 200 also serves uniform placeholders. Decode the advertised tile
      // with bounded allocation, using typed arrays rather than Node Buffer.
      const decoded = decodeJpeg(new Uint8Array(buf), {useTArray: true, maxResolutionInMP: 1, maxMemoryUsageInMB: 16, tolerantDecoding: false});
      const min = [255, 255, 255], max = [0, 0, 0];
      for (let i = 0; i < decoded.data.length; i += 4) {
        for (let channel = 0; channel < 3; channel++) {
          min[channel] = Math.min(min[channel], decoded.data[i + channel]);
          max[channel] = Math.max(max[channel], decoded.data[i + channel]);
        }
      }
      return max.some((value, channel) => value - min[channel] > 2);
    }
    const verdict = await inspectGibsTile(buf, workerInflate);
    return verdict.hasData;
  } catch {
    return false;
  }
}

// GIBS publishes each product on its own latency, so the newest observation is
// discovered by probing candidate dates rather than assumed. A layer with no
// observation reports unavailable with a reason code — never a blank raster
// presented as data.
export async function resolveGibsLayer(spec: GibsLayerSpec, env?: Env): Promise<GibsLayerReport> {
  const base = env?.GIBS_BASE_URL ?? GIBS_BASE;
  // Current raster availability uses the same four UTC dates as the client.
  // A frozen catalogue date must never keep a retired observation current.
  const candidates = Array.from({ length: 4 }, (_, back) =>
    new Date(Date.now() - back * DAY_MS).toISOString().split("T")[0],
  );
  const results = await Promise.all(
    candidates.map(async (date) => ({ date, ok: await gibsTileAvailable(spec, date, base) })),
  );
  for (const r of results) {
    if (r.ok) {
      return {
        id: spec.id,
        name: spec.name,
        provider: spec.provider,
        kind: "gibs-raster",
        template: gibsTemplate(spec, r.date, base),
        endpoint: null,
        tile_level: spec.tileLevel,
        format: spec.format,
        status: "ok",
        latest_date: r.date,
        availability_checked_at: new Date().toISOString(),
        reasonCode: null,
      };
    }
  }
  const undated = await gibsTileAvailable(spec, null, base);
  return {
    id: spec.id,
    name: spec.name,
    provider: spec.provider,
    kind: "gibs-raster",
    template: null,
    endpoint: null,
    tile_level: spec.tileLevel,
    format: spec.format,
    status: "unavailable",
    latest_date: null,
    availability_checked_at: new Date().toISOString(),
    reasonCode: undated ? "gibs-date-unresolved" : "gibs-no-observation",
  };
}

// RainViewer serves a live composite; the newest observation is the last
// published frame, so the date is read from the payload rather than assumed.
export async function resolveRadarLayer(env?: Env): Promise<GibsLayerReport> {
  const endpoint = env?.RAINVIEWER_ENDPOINT ?? "https://api.rainviewer.com/public/weather-maps.json";
  const base: GibsLayerReport = {
    id: "rainviewer-radar",
    name: "Doppler Weather Radar Composite",
    provider: "RainViewer",
    kind: "json-endpoint",
    template: null,
    endpoint,
    tile_level: null,
    format: null,
    status: "unavailable",
    latest_date: null,
    availability_checked_at: new Date().toISOString(),
    reasonCode: "upstream-unreachable",
  };
  try {
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return { ...base, reasonCode: `upstream-status-${res.status}` };
    const payload = (await res.json()) as { radar?: { past?: { time?: number }[] } };
    const frames = payload.radar?.past ?? [];
    const newest = frames.length ? frames[frames.length - 1].time : undefined;
    if (!newest) return { ...base, reasonCode: "radar-no-frame" };
    return {
      ...base,
      status: "ok",
      latest_date: new Date(newest * 1000).toISOString().split("T")[0],
      reasonCode: null,
    };
  } catch {
    return base;
  }
}
