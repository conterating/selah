// GET /api/passage?t=<tid>&ref=JHN.3.16[&ref=PSA.23.1-3 ...]  (1-20 refs)
//   -> { passages: PassageText[] } in request order (copyright included when required)
// Remote (copyrighted) translations only; the API key stays on the server.
// Errors: 400 invalid input / public-domain id, 404 unknown translation or
// passage, 503 not configured or provider unavailable, 502 provider error.
import type { NextRequest } from "next/server";
import { resolveRemote } from "@/lib/bible/server/adapters";
import { json, jsonError, rateLimit, translationParam, upstreamErrorResponse } from "@/lib/bible/server/http";
import { parsePassageId } from "@/lib/bible/refs";
import type { PassageRef } from "@/lib/types";

/** Keep in sync with REMOTE_BATCH_SIZE in src/lib/bible/remote-provider.ts. */
const MAX_BATCH = 20;

export async function GET(request: NextRequest) {
  const limited = rateLimit(request);
  if (limited) return limited;
  const params = request.nextUrl.searchParams;
  const t = translationParam(params);
  if ("error" in t) return jsonError(400, "invalid", t.error);

  const ids = params.getAll("ref");
  if (ids.length === 0 || ids.length > MAX_BATCH) {
    return jsonError(400, "invalid", `Provide 1-${MAX_BATCH} "ref" parameters like JHN.3.16 or PSA.23.1-3`);
  }
  const refs: PassageRef[] = [];
  for (const id of ids) {
    const ref = id.length <= 20 ? parsePassageId(id) : null;
    if (!ref) return jsonError(400, "invalid", `Invalid ref "${id.slice(0, 20)}"`);
    refs.push(ref);
  }

  const remote = resolveRemote(t.value);
  if (!remote.ok) return jsonError(remote.status, remote.code, remote.message);
  try {
    const passages = await remote.getPassages(refs, request.signal);
    return json({ passages }, remote.cacheControl);
  } catch (err) {
    return upstreamErrorResponse(err);
  }
}
