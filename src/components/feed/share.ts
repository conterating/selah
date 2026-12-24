// OWNER: UI/feed agent. Web Share with clipboard fallback.
import { toast } from "@/lib/store/toast";
import type { PassageText } from "@/lib/types";

export function passageUrl(id: string): string {
  return new URL(`/?p=${encodeURIComponent(id)}`, window.location.origin).toString();
}

/**
 * Public domain: “…” — John 3:16 (KJV).
 * Copyrighted (licensed via API.Bible): reference only, never the verse text.
 */
export function shareText(
  text: PassageText | null, reference: string, abbr: string, copyrighted: boolean,
): string {
  if (!text || copyrighted) return `${reference} (${abbr})`;
  return `“${text.verses.map((v) => v.text.trim()).filter(Boolean).join(" ")}” — ${reference} (${abbr})`;
}

export async function sharePassage(
  id: string, text: PassageText | null, reference: string, abbr: string, copyrighted: boolean,
) {
  const url = passageUrl(id);
  const message = shareText(text, reference, abbr, copyrighted);
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title: reference, text: message, url });
      return;
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return; // user dismissed
      // Otherwise (NotAllowedError, unsupported data…) fall through to copy.
    }
  }
  try {
    await navigator.clipboard.writeText(`${message}\n${url}`);
    toast(copyrighted || !text ? "Copied reference and link" : "Copied passage and link");
  } catch {
    toast("Couldn’t copy. Your browser blocked clipboard access.");
  }
}
