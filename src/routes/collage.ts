// The published satellite collage snapshot.
import type { RouteContext } from "./context.js";
import { DOMAINS } from "../collage.js";
import { jsonResponse } from "../http.js";
import { getCollage } from "../upstream.js";

export async function handleCollage(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    if (url.pathname === "/api/atlas/collage") {
      const data = await getCollage(env, request);
      if (!data) {
        return jsonResponse({
          status: "unavailable",
          reasonCode: "published-snapshot-unavailable",
          provenance: "unavailable",
          timestamp: new Date().toISOString(),
          city: "Dhaka",
          domains: DOMAINS,
          districts: [],
          corridors: [],
          measured: 0,
          total: 0,
        }, { status: 503 });
      }
      return jsonResponse(data, { status: data.status === "unavailable" ? 503 : 200, headers:{"cache-control":"no-store"} });
    }
  return null;
}
