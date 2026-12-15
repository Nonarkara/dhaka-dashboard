import type { RateLimitEnv } from "./rate-limit.js";
import type { SnapshotEnv } from "./snapshots.js";

export interface Env extends RateLimitEnv, SnapshotEnv {
  ASSETS: Fetcher;
  // Upstream bases, overridable per deployment via wrangler.toml [vars].
  // Code defaults equal the production values, so an unset variable changes
  // nothing. Overriding a HOST (not just a path) also requires adding that
  // host to the CSP connect-src list in src/http.ts.
  OPEN_METEO_BASE?: string;
  OPEN_METEO_AIR_BASE?: string;
  OPEN_METEO_FLOOD_BASE?: string;
  RAINVIEWER_ENDPOINT?: string;
  USGS_EARTHQUAKE_ENDPOINT?: string;
  NOMINATIM_SEARCH_BASE?: string;
  WORLDBANK_BASE?: string;
  CURRENCY_API_BASE?: string;
  GIBS_BASE_URL?: string;
}
