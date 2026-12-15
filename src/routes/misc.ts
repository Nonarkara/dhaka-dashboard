// Instruments, earthquake, search, export, and people endpoints.
import type { RouteContext } from "./context.js";
import { CITY_CENTER, CITY_BBOX, haversineDistanceKm } from "../geo.js";
import { jsonResponse } from "../http.js";
import { fetchWithCache } from "../upstream.js";
import { getInstruments } from "../instruments.js";

export async function handleInstrumentsRoute(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // National statistics: values retain their reporting periods and source age.
    if (url.pathname === "/api/atlas/instruments") {
      const data=await getInstruments(env);
      return jsonResponse(data,{status:data.status==='unavailable'?503:200,headers:{'cache-control':'no-store'}});
    }
  return null;
}

export async function handleEarthquake(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/earthquake ────────────────────────────────────────────────
    if (url.pathname === "/api/atlas/earthquake") {
      const cacheKey = "earthquake:bengal";
      interface UsgsResponse { features?: unknown[] }
      const { data, error } = await fetchWithCache<UsgsResponse | null>(
        cacheKey,
        30 * 60 * 1000,
        async () => {
          const res = await fetch(
            env.USGS_EARTHQUAKE_ENDPOINT ?? "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minmagnitude=3.0&minlatitude=20.5&maxlatitude=27.0&minlongitude=88.0&maxlongitude=93.0&limit=5",
            { signal: AbortSignal.timeout(10000), headers: { "user-agent": "dhaka-3d-atlas/1.0" } },
          );
          if (!res.ok) throw new Error("USGS query failed");
          const payload = (await res.json()) as UsgsResponse;
          // The shape is checked before the payload is believed. A response
          // that is not a GeoJSON FeatureCollection is an upstream fault, not
          // an earthquake count of zero.
          if (!payload || !Array.isArray(payload.features)) {
            throw new Error("USGS payload shape invalid");
          }
          return payload;
        },
        null,
      );

      const unavailable = !data || !Array.isArray(data.features);
      return jsonResponse({
        status: unavailable ? "unavailable" : "ok",
        timestamp: new Date().toISOString(),
        reasonCode: unavailable ? (error ? "upstream-unreachable" : "upstream-payload-invalid") : null,
        region: "Bengal Basin & Dauki Fault Seismic Zone",
        provenance: "measured",
        source: "USGS Earthquake Hazards Program",
        source_url: "https://earthquake.usgs.gov",
        events: unavailable ? null : data.features,
        error: error || null,
      }, { status: unavailable ? 503 : 200 });
    }
  return null;
}

export async function handleSearch(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/search ────────────────────────────────────────────────────
    if (url.pathname === "/api/atlas/search") {
      const q = url.searchParams.get("q")?.trim();
      if (!q) {
        return jsonResponse(
          { status: "unavailable", reasonCode: "empty-query", message: "Parameter q is required" },
          { status: 400 },
        );
      }
      try {
        const nominatimUrl = `${env.NOMINATIM_SEARCH_BASE ?? "https://nominatim.openstreetmap.org/search"}?q=${encodeURIComponent(
          q + ", Dhaka, Bangladesh",
        )}&format=json&viewbox=${CITY_BBOX.minLon},${CITY_BBOX.maxLat},${CITY_BBOX.maxLon},${CITY_BBOX.minLat}&bounded=1&limit=5`;
        const res = await fetch(nominatimUrl, {
          headers: { "user-agent": "DhakaAtlasBot/1.0 (dhaka.nonarkara.org; research)" },
        });
        if (!res.ok) throw new Error(`Nominatim error ${res.status}`);
        const places = await res.json();
        return jsonResponse({
          status: "ok",
          query: q,
          provenance: "reference",
          results: places,
        });
      } catch (err: unknown) {
        return jsonResponse(
          { status: "unavailable", reasonCode: "geocoder-failure", error: String(err) },
          { status: 503 },
        );
      }
    }
  return null;
}

export async function handleExport(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/export ────────────────────────────────────────────────────
    if (url.pathname === "/api/atlas/export") {
      // The export carries the atlas's own reference layers — the landmarks
      // it names, the rivers it measures and the transit it draws. A reader
      // who downloads the map's evidence gets the evidence, not a part of it,
      // and every feature says which layer it came from.
      const layers = ["dhaka-landmarks", "dhaka-rivers", "dhaka-mrt"];
      const features: unknown[] = [];
      const missing: string[] = [];
      const validGeometry = (geometry: unknown): boolean => {
        if (!geometry || typeof geometry !== "object") return false;
        const g = geometry as {type?: string; coordinates?: unknown; geometries?: unknown};
        if (g.type === "GeometryCollection") return Array.isArray(g.geometries) && g.geometries.length > 0 && g.geometries.every(validGeometry);
        const point = (value: unknown): value is number[] => Array.isArray(value) && value.length >= 2 && value.every(v => typeof v === "number" && Number.isFinite(v)) && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90;
        const line = (value: unknown): boolean => Array.isArray(value) && value.length >= 2 && value.every(point);
        const ring = (value: unknown): boolean => Array.isArray(value) && value.length >= 4 && value.every(point) && value[0].length === value[value.length - 1].length && value[0].every((v: number, i: number) => v === value[value.length - 1][i]);
        const polygon = (value: unknown): boolean => Array.isArray(value) && value.length > 0 && value.every(ring);
        const multiple = (value: unknown, check: (item: unknown) => boolean): boolean => Array.isArray(value) && value.length > 0 && value.every(check);
        switch (g.type) {
          case "Point": return point(g.coordinates);
          case "MultiPoint": return multiple(g.coordinates, point);
          case "LineString": return line(g.coordinates);
          case "MultiLineString": return multiple(g.coordinates, line);
          case "Polygon": return polygon(g.coordinates);
          case "MultiPolygon": return multiple(g.coordinates, polygon);
          default: return false;
        }
      };
      for (const layer of layers) {
        try {
          const layerUrl = new URL(`/${layer}.geojson`, request.url);
          const res = await env.ASSETS.fetch(layerUrl.toString());
          if (!res.ok) throw new Error("export-layer-missing");
          const body = await res.json() as {type?: string; features?: {type?: string; properties?: Record<string, unknown> | null; geometry?: unknown}[]};
          if (body?.type !== "FeatureCollection" || !Array.isArray(body.features) || !body.features.length || !body.features.every(feature =>
            feature?.type === "Feature" && Object.hasOwn(feature, "properties") && (feature.properties == null || (typeof feature.properties === "object" && !Array.isArray(feature.properties))) && validGeometry(feature.geometry)
          )) throw new Error("export-layer-invalid");
          for (const feature of body.features) {
            features.push({...feature, properties: {...(feature.properties || {}), layer}});
          }
        } catch {
          missing.push(layer);
        }
      }
      if (!features.length) {
        return jsonResponse({ status: "unavailable", reasonCode: "export-missing", timestamp: new Date().toISOString(), layers: missing }, { status: 503 });
      }
      return jsonResponse({
        type: "FeatureCollection",
        status: missing.length ? "partial" : "ok",
        reasonCode: missing.length ? "export-layers-missing-or-invalid" : null,
        features,
        metadata: {
          generatedAt: new Date().toISOString(),
          layers,
          missingLayers: missing.length ? missing : [],
          provenance: "atlas reference layers; rivers carry their own observation provenance",
        },
      }, {
        headers: {
          "content-disposition": 'attachment; filename="dhaka-atlas-export.geojson"',
        },
      });
    }
  return null;
}

export async function handlePeople(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/collage ───────────────────────────────────────────────────
    // The collage: one acquisition per satellite signal, measured over every
    // district, then read against the rest of the city so a number becomes a
    // finding. Cached for two hours, because the underlying acquisitions
    // change on a daily-to-16-day cycle and re-measuring on every request
    // would hammer GIBS for no new information.
    if (url.pathname === "/api/atlas/people") {
      try {
        const response = await env.ASSETS.fetch(new URL('/data/people-manifest.json', request.url));
        if (!response.ok) throw Error('manifest-unavailable');
        const manifest = await response.json() as {status?: string};
        if (manifest.status !== 'reference') throw Error('invalid-manifest');
        return jsonResponse(manifest, {headers:{'cache-control':'no-store'}});
      } catch {
        return jsonResponse({status: 'unavailable', reasonCode: 'reference-manifest-unavailable', timestamp: new Date().toISOString()}, {status: 503, headers:{'cache-control':'no-store'}});
      }
    }
  return null;
}
