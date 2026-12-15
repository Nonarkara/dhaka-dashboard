// Liveness, build stamp, and runtime status.
import type { RouteContext } from "./context.js";
import { BUILD_ID, ATLAS_VERSION } from "../build-id.js";
import { jsonResponse } from "../http.js";

export async function handleHealth(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/health ──────────────────────────────────────────────────────────
    if (url.pathname === "/api/health") {
      return jsonResponse({
        status: "ok",
        city: "Dhaka",
        country: "Bangladesh",
        domain: "dhaka.nonarkara.org",
        version: ATLAS_VERSION,
        buildId: BUILD_ID,
        timestamp: new Date().toISOString(),
        provenance: "measured",
      });
    }
  return null;
}
