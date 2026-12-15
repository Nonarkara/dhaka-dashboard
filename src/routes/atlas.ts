// Atlas reference reads: districts, areas, point inspection, sources, history.
import type { RouteContext } from "./context.js";
import { CITY_CENTER, CITY_BBOX, haversineDistanceKm } from "../geo.js";
import { RIVER_STATIONS, AIR_STATIONS } from "../dhaka-data.js";
import { sourceHealth, observationHistory, historicalSnapshot } from "../snapshots.js";
import { jsonResponse } from "../http.js";

export async function handleAreas(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/areas ─────────────────────────────────────────────────────
    if (url.pathname === "/api/atlas/areas") {
      const areasUrl = new URL("/dhaka-areas.json", request.url);
      const res = await env.ASSETS.fetch(areasUrl.toString());
      if (res.ok) {
        const areas = await res.json();
        return jsonResponse({
          status: "ok",
          city: "Dhaka",
          areas,
          count: Array.isArray(areas) ? areas.length : 0,
          provenance: "reference",
        });
      }
      return jsonResponse(
        { status: "unavailable", reasonCode: "assets-missing", provenance: "unavailable" },
        { status: 503 },
      );
    }
  return null;
}

export async function handleDistricts(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/districts ─────────────────────────────────────────────────
    if (url.pathname === "/api/atlas/districts") {
      return jsonResponse({
        status: "ok",
        city: "Dhaka",
        corporations: [
          {
            id: "dncc",
            name: "Dhaka North City Corporation (DNCC)",
            name_bn: "ঢাকা উত্তর সিটি কর্পোরেশন",
            wards: 54,
            zones: 10,
            area_sq_km: 196.22,
          },
          {
            id: "dscc",
            name: "Dhaka South City Corporation (DSCC)",
            name_bn: "ঢাকা দক্ষিণ সিটি কর্পোরেশন",
            wards: 75,
            zones: 10,
            area_sq_km: 109.25,
          },
        ],
        divisions: [
          { id: "old-dhaka", name: "Old Dhaka", thanas: ["Kotwali", "Lalbagh", "Sutrapur", "Bangshal", "Chawkbazar"] },
          { id: "central-dhaka", name: "Central Commercial", thanas: ["Motijheel", "Paltan", "Ramna", "Shahbagh", "Tejgaon"] },
          { id: "north-dhaka", name: "Northern Metropolis", thanas: ["Gulshan", "Banani", "Uttara", "Mirpur", "Cantonment"] },
          { id: "industrial-belt", name: "Industrial Periphery", thanas: ["Savar", "Ashulia", "Gazipur Sadar", "Keraniganj", "Narayanganj Sadar"] },
        ],
        provenance: "reference",
      });
    }
  return null;
}

export async function handleAtThisPoint(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/atlas/at-this-point ─────────────────────────────────────────────
    if (url.pathname === "/api/atlas/at-this-point") {
      const latParam = Number.parseFloat(url.searchParams.get("lat") || "");
      const lngParam = Number.parseFloat(url.searchParams.get("lng") || "");
      if (!Number.isFinite(latParam) || !Number.isFinite(lngParam)) {
        return jsonResponse(
          { status: "unavailable", reasonCode: "invalid-coordinates", message: "lat and lng must be valid numbers" },
          { status: 400 },
        );
      }
      // A coordinate outside the world is not a place. Without this bound the
      // endpoint happily named a "nearest station" for latitude 999.
      if (latParam < -90 || latParam > 90 || lngParam < -180 || lngParam > 180) {
        return jsonResponse(
          {
            status: "unavailable",
            reasonCode: "coordinates-out-of-range",
            message: "lat must be within -90..90 and lng within -180..180",
          },
          { status: 400 },
        );
      }

      let nearestAir = AIR_STATIONS[0];
      let minAirDist = haversineDistanceKm(latParam, lngParam, nearestAir.lat, nearestAir.lng);
      for (const st of AIR_STATIONS) {
        const d = haversineDistanceKm(latParam, lngParam, st.lat, st.lng);
        if (d < minAirDist) {
          minAirDist = d;
          nearestAir = st;
        }
      }

      let nearestRiver = RIVER_STATIONS[0];
      let minRiverDist = haversineDistanceKm(latParam, lngParam, nearestRiver.lat, nearestRiver.lng);
      for (const st of RIVER_STATIONS) {
        const d = haversineDistanceKm(latParam, lngParam, st.lat, st.lng);
        if (d < minRiverDist) {
          minRiverDist = d;
          nearestRiver = st;
        }
      }

      return jsonResponse({
        status: "ok",
        query: { lat: latParam, lng: lngParam },
        insideBbox:
          latParam >= CITY_BBOX.minLat &&
          latParam <= CITY_BBOX.maxLat &&
          lngParam >= CITY_BBOX.minLon &&
          lngParam <= CITY_BBOX.maxLon,
        nearestAirStation: {
          ...nearestAir,
          distance_km: Number(minAirDist.toFixed(2)),
        },
        nearestRiverStation: {
          ...nearestRiver,
          distance_km: Number(minRiverDist.toFixed(2)),
        },
        provenance: "reference",
      });
    }
  return null;
}

export async function handleSources(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    if (url.pathname === "/api/atlas/sources") {
      return jsonResponse(await sourceHealth(env), {headers:{"cache-control":"no-store"}});
    }
  return null;
}

export async function handleHistory(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    if (url.pathname === "/api/atlas/history") {
      const snapshot = url.searchParams.get("snapshot");
      if (snapshot) {
        if (!/^[a-f0-9-]{36}$/.test(snapshot)) return jsonResponse({status:"unavailable",reasonCode:"invalid-snapshot-id",timestamp:new Date().toISOString()},{status:400});
        return jsonResponse(await historicalSnapshot(env,snapshot), {headers:{"cache-control":"no-store"}});
      }
      const place = url.searchParams.get("place"), signal = url.searchParams.get("signal");
      if ((place && !/^[a-z0-9-]{1,80}$/.test(place)) || (signal && !/^[A-Za-z0-9_-]{1,120}$/.test(signal)) || !!place !== !!signal) {
        return jsonResponse({status:"unavailable",reasonCode:"invalid-history-query",timestamp:new Date().toISOString()}, {status:400});
      }
      const distinctDates = url.searchParams.get("view") === "observation-dates";
      if (distinctDates && (!place || !signal)) {
        return jsonResponse({status:"unavailable",reasonCode:"invalid-history-query",timestamp:new Date().toISOString()}, {status:400});
      }
      return jsonResponse(await observationHistory(env,place,signal,distinctDates), {headers:{"cache-control":"no-store"}});
    }
  return null;
}
