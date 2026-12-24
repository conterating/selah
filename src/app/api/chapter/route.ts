// GET /api/chapter?t=<tid>&book=JHN&ch=3 -> ChapterText (copyright included when required)
// Remote (copyrighted) translations only. Same error contract as /api/passage.
import type { NextRequest } from "next/server";
import { isValidChapter } from "@/lib/bible/refs";
import { resolveRemote } from "@/lib/bible/server/adapters";
import { json, jsonError, rateLimit, single, translationParam, upstreamErrorResponse } from "@/lib/bible/server/http";

export async function GET(request: NextRequest) {
  const limited = rateLimit(request);
  if (limited) return limited;
  const params = request.nextUrl.searchParams;
  const t = translationParam(params);
  if ("error" in t) return jsonError(400, "invalid", t.error);
  const book = single(params, "book", /^[1-3]?[A-Z]{2,3}$/);
  if ("error" in book) return jsonError(400, "invalid", book.error);
  const ch = single(params, "ch", /^[1-9]\d{0,2}$/);
  if ("error" in ch) return jsonError(400, "invalid", ch.error);
  const chapter = Number(ch.value);
  if (!isValidChapter(book.value, chapter)) return jsonError(400, "invalid", "Unknown book or chapter out of range");

  const remote = resolveRemote(t.value);
  if (!remote.ok) return jsonError(remote.status, remote.code, remote.message);
  try {
    return json(await remote.getChapter(book.value, chapter, request.signal), remote.cacheControl);
  } catch (err) {
    return upstreamErrorResponse(err);
  }
}
