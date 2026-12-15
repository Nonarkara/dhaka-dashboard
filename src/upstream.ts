import { INCOMPLETE_CACHE_TTL_MS } from "./constants.js";
import { buildCollage, DOMAINS, type CollageResult, type CorridorPoint, type District } from "./collage.js";
import { readSnapshot } from "./snapshots.js";
import type { Env } from "./env.js";

interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttlMs?: number;
}
const memoryCache = new Map<string, CacheEntry<unknown>>();
const pendingFeeds = new Map<string, Promise<{data:unknown;fromCache:boolean;error?:string}>>();

/**
 * Does this payload contain a reading that could not be made?
 *
 * The check has to understand every shape the feeds return. An array of rows
 * is one shape; an object carrying a `status`, or an object carrying a list
 * of rows, is another. A check that only understands the first one will
 * happily remember an outage for the full cache lifetime — which is how a
 * transient upstream failure becomes a permanent "unavailable".
 */
function containsUnavailableReading(data: unknown): boolean {
  if (Array.isArray(data)) {
    return data.some(row => (row as { status?: unknown } | null)?.status === "unavailable");
  }
  if (!data || typeof data !== "object") return false;
  const record = data as { status?: unknown; features?: unknown; stations?: unknown };
  if (record.status === "unavailable") return true;
  for (const key of ["features", "stations"] as const) {
    const rows = record[key];
    if (Array.isArray(rows)) {
      if (rows.some(row => (row as { status?: unknown } | null)?.status === "unavailable")) return true;
    }
  }
  return false;
}

export async function fetchWithCache<T>(
  cacheKey: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  fallback: T,
  validate?: (data: T) => void,
): Promise<{ data: T; fromCache: boolean; error?: string }> {
  const cached = memoryCache.get(cacheKey) as CacheEntry<T> | undefined;
  const now = Date.now();
  if (cached && now - cached.timestamp < Math.min(ttlMs,cached.ttlMs ?? ttlMs)) {
    try {
      validate?.(cached.data);
      return { data: cached.data, fromCache: true };
    } catch { memoryCache.delete(cacheKey); }
  }
  const inFlight=pendingFeeds.get(cacheKey);
  if(inFlight)return await inFlight as {data:T;fromCache:boolean;error?:string};
  const task=(async()=>{
    try {
      const data = await fetcher();
      const incomplete=containsUnavailableReading(data);
      memoryCache.set(cacheKey, { data, timestamp: Date.now(), ttlMs:incomplete?Math.min(ttlMs,INCOMPLETE_CACHE_TTL_MS):ttlMs });
      return { data, fromCache: false };
    } catch (err: unknown) {
      // Expired model output must not masquerade as a current reading.
      return { data: fallback, fromCache: false, error: String(err) };
    }
  })();
  pendingFeeds.set(cacheKey,task);
  try {return await task;} finally {pendingFeeds.delete(cacheKey);}

}

/**
 * The collage, built once and shared.
 *
 * The districts and the industrial corridors come from the atlas's own
 * assets, and both are measured in the same pass, so the corridors can be
 * read against the districts. The result is cached, because measuring it
 * costs a round of satellite tiles and the answer does not change by the
 * minute.
 */
export async function buildCollectedCollage(env: Env): Promise<CollageResult> {
      const request = new Request("https://dhaka.nonarkara.org/");
      const areasRes = await env.ASSETS.fetch(new URL("/dhaka-areas.json", request.url).toString());
      if (!areasRes.ok) throw new Error("areas-missing");
      const areas = (await areasRes.json()) as Array<{
        id: string; name: string; name_bn: string; category: string; lat: number; lng: number;
      }>;
      const districts: District[] = areas.map((a) => ({
        id: a.id,
        name: a.name,
        name_bn: a.name_bn,
        category: a.category ?? "",
        lat: a.lat,
        lng: a.lng,
      }));

      // The corridors are points from the atlas's own economy registry. They
      // used to carry a workforce, an export value and a daily turnover that
      // had no upstream and no date; those are gone, and what replaces them
      // is a measured night radiance.
      const corridorPoints: CorridorPoint[] = [];
      const economyRes = await env.ASSETS.fetch(new URL("/dhaka-economy.geojson", request.url).toString());
      if (economyRes.ok) {
        const geo = (await economyRes.json()) as {
          features?: Array<{
            properties?: {
            name?: string;
            name_bn?: string;
            sector?: string;
            sector_bn?: string;
            category?: string;
          };
            geometry?: { type?: string; coordinates?: unknown };
          }>;
        };
        for (const feature of geo.features ?? []) {
          const geometry = feature.geometry;
          if (!geometry || geometry.type !== "Point") continue;
          const coords = geometry.coordinates as [number, number] | undefined;
          if (!Array.isArray(coords) || coords.length < 2) continue;
          const [lng, lat] = coords;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          const name = feature.properties?.name ?? `${lat}, ${lng}`;
          corridorPoints.push({
            id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
            name,
            name_bn: feature.properties?.name_bn ?? null,
            sector: feature.properties?.sector ?? feature.properties?.category ?? "Industrial and commercial cluster",
            sector_bn: feature.properties?.sector_bn ?? null,
            lat,
            lng,
          });
        }
      }
      return buildCollage(districts, corridorPoints);
}

export async function getCollage(env: Env, _request: Request) {
  const snapshot = await readSnapshot(env);
  return snapshot ? {...snapshot, domains: DOMAINS} : null;
}
