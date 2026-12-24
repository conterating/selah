// SERVER ONLY. JSON helpers + strict query parsing for the /api/* routes. OWNER: data agent.
import { UpstreamError } from "./common";

export function json(data: unknown, cacheControl: string, status = 200, extra?: HeadersInit): Response {
  const headers = new Headers(extra);
  headers.set("cache-control", cacheControl);
  headers.set("x-content-type-options", "nosniff");
  return Response.json(data, { status, headers });
}

export function jsonError(status: number, code: string, message: string, retryAfter?: string): Response {
  return json({ error: { code, message } }, "no-store", status, retryAfter ? { "retry-after": retryAfter } : undefined);
}

/** Maps adapter failures to clean JSON errors (never leaks keys or upstream bodies). */
export function upstreamErrorResponse(err: unknown): Response {
  if (err instanceof UpstreamError) {
    const code = err.status === 404 ? "not_found" : err.status === 400 ? "invalid" : "unavailable";
    return jsonError(err.status, code, err.message, err.retryAfter);
  }
  if (err instanceof DOMException && err.name === "AbortError") return jsonError(499, "aborted", "Request aborted");
  console.error("[api/bible] unexpected error", err);
  return jsonError(502, "unavailable", "Provider request failed");
}

const TID_RE = /^[a-z0-9][a-z0-9-]{0,23}$/;

/** Exactly one value for `name`, matching `re`; otherwise an error message. */
export function single(params: URLSearchParams, name: string, re: RegExp): { value: string } | { error: string } {
  const all = params.getAll(name);
  if (all.length !== 1) return { error: `Expected exactly one "${name}" parameter` };
  if (!re.test(all[0])) return { error: `Invalid "${name}" parameter` };
  return { value: all[0] };
}

export function translationParam(params: URLSearchParams) {
  return single(params, "t", TID_RE);
}

// ---------------------------------------------------------------- rate limit
// Best-effort per-IP token bucket. In-memory, so it is PER SERVER INSTANCE:
// on serverless each warm instance has its own buckets and cold starts reset
// them. It protects upstream quotas from casual abuse, not determined attackers
// (use the platform's firewall/WAF for that).
const BUCKET_CAPACITY = 60; // burst
const REFILL_PER_SEC = 1; // sustained 60 req/min per IP
const MAX_TRACKED = 10_000;
const buckets = new Map<string, { tokens: number; at: number }>();

function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  const ip = fwd?.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim();
  return ip && ip.length <= 64 ? ip : "unknown";
}

/** Returns a 429 response when the caller is over its budget, else null. */
export function rateLimit(request: Request): Response | null {
  const now = Date.now();
  const ip = clientIp(request);
  let b = buckets.get(ip);
  if (!b) {
    if (buckets.size >= MAX_TRACKED) {
      for (const [k, v] of buckets) {
        if (now - v.at > 60_000 || buckets.size >= MAX_TRACKED) buckets.delete(k);
        if (buckets.size < MAX_TRACKED / 2) break;
      }
    }
    b = { tokens: BUCKET_CAPACITY, at: now };
    buckets.set(ip, b);
  }
  b.tokens = Math.min(BUCKET_CAPACITY, b.tokens + ((now - b.at) / 1000) * REFILL_PER_SEC);
  b.at = now;
  if (b.tokens < 1) {
    const wait = Math.ceil((1 - b.tokens) / REFILL_PER_SEC);
    return jsonError(429, "rate_limited", "Too many requests", String(wait));
  }
  b.tokens -= 1;
  return null;
}
