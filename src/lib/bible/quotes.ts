// Excerpt punctuation fix-up. OWNER: data agent.
// Source quotations often span verse boundaries, so an excerpt can end with ”
// whose “ is in an earlier verse (e.g. WEB Luke 1:37), or open a “ that closes
// later. This balances DOUBLE curly quotes only (’ doubles as an apostrophe).
// Applied to passages (feed cards), never to whole chapters.
// Mirrored in scripts/build-feed-data.mjs (balanceQuotes) — keep in sync.

export function balanceQuotes(verses: readonly string[]): string[] {
  const out = [...verses];
  if (out.length === 0) return out;
  let open = 0;
  let unmatchedClose = 0;
  for (const v of out) {
    for (const ch of v) {
      if (ch === "“") open++;
      else if (ch === "”") {
        if (open > 0) open--;
        else unmatchedClose++;
      }
    }
  }
  if (unmatchedClose > 0) out[0] = "“".repeat(unmatchedClose) + out[0];
  if (open > 0) out[out.length - 1] = out[out.length - 1] + "”".repeat(open);
  return out;
}
