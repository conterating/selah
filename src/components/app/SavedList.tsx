"use client";
// OWNER: UI/feed agent. Saved passages, newest first, in the current
// translation. Browser-only (saves live in localStorage), so no empty-state
// flash during hydration.
import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { browser } from "react-dom";
import { formatReference } from "@/lib/bible";
import { setSaved, sortedSaves, useSaves } from "@/lib/store/library";
import { useSettings } from "@/lib/store/settings";
import { toast } from "@/lib/store/toast";
import type { TranslationId, TranslationInfo } from "@/lib/types";
import { resolvePassage, type FeedPassage } from "@/components/feed/passages";
import { prefetchPassages, usePassageText } from "@/components/feed/textCache";
import { abbreviationOf, infoOf, useTranslations } from "@/components/feed/translations";
import { Icon } from "./icons";

const PAGE = 40;

export function SavedList() {
  use(browser("Saved passages are stored in this browser."));
  const saves = useSaves();
  const { translation: tid } = useSettings();
  const translations = useTranslations();
  const [limit, setLimit] = useState(PAGE);

  const all = useMemo(
    () => sortedSaves(saves)
      .map((s) => ({ ...s, passage: resolvePassage(s.id) }))
      .filter((s): s is { id: string; savedAt: number; passage: FeedPassage } => !!s.passage),
    [saves],
  );
  const shown = all.slice(0, limit);

  useEffect(() => {
    const ps = shown.map((s) => s.passage);
    prefetchPassages(ps, tid, ps.map((p) => p.id));
  }, [shown, tid]);

  if (all.length === 0) {
    return (
      <div className="grid justify-items-center gap-3 px-8 pt-[18vh] text-center">
        <span className="text-accent" aria-hidden="true">
          <Icon name="fermata" size={52} strokeWidth={1.1} />
        </span>
        <p className="mt-2 font-serif text-xl">Nothing saved yet</p>
        <p className="max-w-64 text-sm text-ink-muted">
          Tap the bookmark on any passage in the feed to keep it here.
        </p>
        <Link
          href="/"
          className="mt-3 inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm font-medium text-canvas"
        >
          Open the feed
        </Link>
      </div>
    );
  }

  return (
    <>
      <p className="label-quiet px-6 pb-3">
        {all.length} {all.length === 1 ? "passage" : "passages"}
      </p>
      <ul className="border-t border-line">
        {shown.map((s) => (
          <SavedItem
            key={s.id}
            passage={s.passage}
            savedAt={s.savedAt}
            tid={tid}
            translations={translations}
          />
        ))}
      </ul>
      {all.length > limit && (
        <div className="grid place-items-center py-6">
          <button
            type="button"
            className="min-h-11 rounded-full px-5 text-sm shadow-[inset_0_0_0_1px_var(--line)]"
            onClick={() => setLimit((n) => n + PAGE)}
          >
            Show more
          </button>
        </div>
      )}
    </>
  );
}

function SavedItem({
  passage, savedAt, tid, translations,
}: {
  passage: FeedPassage;
  savedAt: number;
  tid: TranslationId;
  translations: readonly TranslationInfo[];
}) {
  const state = usePassageText(passage.id, tid);
  const text = state.kind === "ready" || state.kind === "stale" ? state.text : null;
  const shownTid = text?.translation ?? tid;
  const copyrighted = infoOf(translations, shownTid)?.license === "copyrighted";
  const reference = formatReference(passage);

  return (
    <li className="relative border-b border-line">
      <Link
        href={`/?p=${encodeURIComponent(passage.id)}`}
        className="block py-5 pl-6 pr-16 focus-visible:outline-offset-[-2px]"
      >
        <span className="sr-only">{reference}: </span>
        <span
          className="line-clamp-3 font-serif text-lg font-[370] leading-snug"
          style={copyrighted ? { WebkitUserSelect: "none", userSelect: "none" } : undefined}
        >
          {text
            ? text.verses.map((v) => v.text.trim()).filter(Boolean).join(" ")
            : state.kind === "error"
              ? "Text unavailable right now."
              : <span className="text-ink-muted">…</span>}
        </span>
        <span className="mt-2 flex items-baseline gap-2" aria-hidden="true">
          <span className="font-serif text-sm italic text-accent">{reference}</span>
          <span className="tl">{abbreviationOf(translations, shownTid)}</span>
        </span>
        {text?.copyright && <span className="mt-1 block text-2xs text-ink-muted">{text.copyright}</span>}
      </Link>
      <button
        type="button"
        className="absolute right-2 top-3 grid size-11 place-items-center rounded-full text-ink-muted hover:text-ink"
        aria-label={`Remove ${reference} from Saved`}
        onClick={() => {
          setSaved(passage.id, false);
          toast("Removed from Saved", {
            action: { label: "Undo", run: () => setSaved(passage.id, true, savedAt) },
          });
        }}
      >
        <Icon name="close" size={20} />
      </button>
    </li>
  );
}
