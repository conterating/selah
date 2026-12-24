"use client";
// OWNER: UI/feed agent. Full chapter around a passage, passage verses
// highlighted and scrolled into view.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getChapter, trackDisplay } from "@/lib/bible";
import { referenceName } from "@/lib/bible/books";
import type { ChapterText, TranslationId, TranslationInfo } from "@/lib/types";
import { Sheet } from "@/components/app/Sheet";
import type { FeedPassage } from "./passages";
import { abbreviationOf, infoOf } from "./translations";

type Loaded = { key: string; chapter?: ChapterText; failed?: boolean };

export function ChapterSheet({
  passage, open, tid, translations, onClose,
}: {
  passage: FeedPassage | null;
  open: boolean;
  tid: TranslationId;
  translations: readonly TranslationInfo[];
  onClose: () => void;
}) {
  const key = passage ? `${tid}|${passage.book}.${passage.chapter}` : "";
  const [loaded, setLoaded] = useState<Loaded>({ key: "" });
  const [attempt, setAttempt] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!passage || !open) return;
    const c = new AbortController();
    getChapter(passage.book, passage.chapter, tid, { signal: c.signal })
      .then((chapter) => {
        if (!c.signal.aborted) setLoaded({ key, chapter });
      })
      .catch(() => {
        if (!c.signal.aborted) setLoaded({ key, failed: true });
      });
    return () => c.abort();
  }, [passage, tid, key, open, attempt]);

  const chapter = loaded.key === key ? loaded.chapter : undefined;
  const failed = loaded.key === key && loaded.failed;

  // Report display (API.Bible) and bring the passage into view once shown.
  useLayoutEffect(() => {
    if (!open || !chapter) return;
    trackDisplay(chapter);
    // Scroll only the sheet's own body. scrollIntoView would also scroll the
    // <dialog> and push the sheet header (title, close button) off screen.
    const first = bodyRef.current?.querySelector<HTMLElement>("[data-hl]");
    const scroller = first?.closest<HTMLElement>(".sheet-body");
    if (first && scroller) {
      const offset = first.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      scroller.scrollTop += offset - (scroller.clientHeight - first.offsetHeight) / 2;
    }
  }, [open, chapter]);

  const info = infoOf(translations, tid);
  const copyrighted = info?.license === "copyrighted";
  const title = chapter?.reference ?? (passage ? `${referenceName(passage.book)} ${passage.chapter}` : "");

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="tall"
      title={title}
      subtitle={info?.name ?? abbreviationOf(translations, tid)}
    >
      <div ref={bodyRef} aria-busy={!chapter && !failed}>
        {chapter ? (
          <div className="chapter chapter-in" style={copyrighted ? { WebkitUserSelect: "none", userSelect: "none" } : undefined}>
            {chapter.verses.map((v) => {
              const hl = !!passage && v.verse >= passage.start && v.verse <= passage.end;
              return v.text ? (
                <p key={v.verse} data-hl={hl ? "" : undefined}>
                  <sup className="vnum">{v.verse}</sup>
                  {hl && <span className="sr-only">(from this passage) </span>}
                  {v.text}
                </p>
              ) : null;
            })}
            {chapter.copyright && (
              <p className="mt-6 !px-0 font-sans text-xs text-ink-muted">{chapter.copyright}</p>
            )}
          </div>
        ) : failed ? (
          <div className="grid justify-items-start gap-3 py-8 text-sm text-ink-muted">
            <p>The chapter couldn’t be loaded. Check your connection and try again.</p>
            <button
              type="button"
              className="min-h-11 rounded-full px-4 text-ink shadow-[inset_0_0_0_1px_var(--line)]"
              onClick={() => setAttempt((n) => n + 1)}
            >
              Try again
            </button>
          </div>
        ) : (
          <div className="grid gap-3 py-6" aria-label="Loading chapter">
            {[92, 100, 84, 96, 70].map((w, i) => (
              <div key={i} className="h-3 rounded-full bg-line" style={{ width: `${w}%` }} />
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}
