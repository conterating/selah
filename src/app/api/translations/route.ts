// GET /api/translations -> { translations: TranslationInfo[] }
// Lists ONLY the remote (copyrighted) translations this server can serve right
// now: not disabled in src/lib/bible/translations.ts AND configured in env.
// Public-domain translations are always available client-side and not listed.
// Contains no secrets and no Bible text.
import type { NextRequest } from "next/server";
import { configuredRemoteTranslations } from "@/lib/bible/server/adapters";
import { json, rateLimit } from "@/lib/bible/server/http";

export async function GET(request: NextRequest) {
  // Reading request headers (rate limit) makes this dynamic, so env vars are
  // evaluated per request rather than frozen at build time.
  const limited = rateLimit(request);
  if (limited) return limited;
  const translations = await configuredRemoteTranslations(request.signal);
  return json({ translations }, "public, max-age=300, s-maxage=300");
}
