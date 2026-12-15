// Shared handler context: the request, the bound environment, the parsed URL,
// and a self-fetch that re-enters the worker (the watch aggregation reads its
// sibling endpoints through the same contract a client would).
import type { Env } from "../env.js";

export interface RouteContext {
  request: Request;
  env: Env;
  url: URL;
  selfFetch: (path: string) => Promise<Response>;
}

export type RouteHandler = (ctx: RouteContext) => Promise<Response | null>;
