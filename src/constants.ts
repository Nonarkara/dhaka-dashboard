/**
 * Named constants for the Worker's business logic.
 *
 * One source for every value that carries meaning beyond its digits: cache
 * lifetimes, the HSTS year, staleness windows, and the Bangladesh time
 * offsets. `scripts/test-constants.mjs` holds the consuming files to this
 * module — a literal copied back into a route fails the suite.
 *
 * The rate limit is stated twice by necessity: the counting binding lives in
 * wrangler.toml `[[ratelimits]]` (the platform reads it there), and
 * RATE_LIMIT_CONFIG is the Worker's own copy for keying and messages. Keep
 * the two in step when either changes.
 */
export const IMMUTABLE_CACHE_SECONDS = 31536000;
export const HSTS_MAX_AGE_SECONDS = 31536000;

export const API_CACHE_TTL_SECONDS = 60;
export const API_S_MAXAGE_SECONDS = 300;
export const API_STALE_WHILE_REVALIDATE_SECONDS = 600;

/** How long an incomplete (partially unavailable) feed may be cached. */
export const INCOMPLETE_CACHE_TTL_MS = 60000;

export const ONE_HOUR_MS = 3600000;
export const SIX_HOURS_MS = 6 * ONE_HOUR_MS;
export const DAY_MS = 86400000;

/** Bangladesh Standard Time is UTC+6, year-round (no daylight saving). */
export const BDT_OFFSET_SECONDS = 21600;
export const BDT_OFFSET_MS = BDT_OFFSET_SECONDS * 1000;

/** validateCurrentModel: a "current" reading older than this is stale. */
export const MAX_CURRENT_AGE_MS = 3 * ONE_HOUR_MS;
/** ...and one this far ahead of the clock is from the future. */
export const MAX_CURRENT_FUTURE_MS = 15 * 60000;

export const RATE_LIMIT_CONFIG = {
  limit: 600,
  windowSeconds: 60,
  scope: "dhaka-api",
} as const;
