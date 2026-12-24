"use client";
// OWNER: UI/feed agent. One full-height passage card.
// DOM order is reference -> verse text (screen readers hear the reference
// first); the grid places the text above it visually. Decorative layers are
// aria-hidden. Verse text auto-fits in steps so it never clips.
import Link from "next/link";
import { memo, useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { formatReference, trackDisplay } from "@/lib/bible";
import { setLiked } from "@/lib/store/library";
import { useSettings } from "@/lib/store/settings";
import type { TranslationId, TranslationInfo } from "@/lib/types";
import { Icon } from "@/components/app/icons";
import { ActionRail } from "./ActionRail";
import { hourFor, type FeedPassage } from "./passages";
import { sharePassage } from "./share";
import { retryPassage, usePassageText } from "./textCache";
import { abbreviationOf, infoOf } from "./translations";

/** Multipliers on the base verse size, largest first. */
const FIT_STEPS = [1.24, 1.12, 1, 0.91, 0.83, 0.76, 0.7, 0.64, 0.59, 0.54, 0.5, 0.46, 0.42];

function startStep(chars: number) {
  if (chars < 70) return 0;
  if (chars < 130) return 1;
  if (chars < 220) return 2;
  return 3;
}

export const FeedCard = memo(function FeedCard({
  passage, index, tid, translations, isCurrent, isActive, onOpenChapter,
}: {
  passage: FeedPassage;
  index: number;
  tid: TranslationId;
  translations: readonly TranslationInfo[];
  /** The card filling the screen right now (others are inert: off-screen). */
  isCurrent: boolean;
  /** Settled on screen (drives display tracking). */
  isActive: boolean;
  onOpenChapter: (p: FeedPassage) => void;
}) {
  const state = usePassageText(passage.id, tid);
  const { fontScale } = useSettings();
  const text = state.kind === "ready" || state.kind === "stale" ? state.text : null;
  const shownTid = text?.translation ?? tid;
  const info = infoOf(translations, shownTid);
  const abbr = abbreviationOf(translations, shownTid);
  const copyrighted = info?.license === "copyrighted";
  const reference = formatReference(passage);
  const refId = useId();

  // API.Bible display reporting: every time this card becomes the settled one.
  useLayoutEffect(() => {
    if (isActive && state.kind === "ready") trackDisplay(state.text);
  }, [isActive, state]);

  const boxRef = useRef<HTMLDivElement>(null);
  const verseRef = useRef<HTMLQuoteElement>(null);
  const chars = text ? text.verses.reduce((n, v) => n + v.text.length, 0) : 0;

  // Auto-fit: start from a size suited to the length, shrink until it fits.
  const fit = useCallback(() => {
    const box = boxRef.current;
    const q = verseRef.current;
    if (!box || !q) return;
    let i = startStep(chars);
    q.style.setProperty("--fit", String(FIT_STEPS[i]));
    while (i < FIT_STEPS.length - 1 && q.offsetHeight > box.clientHeight) {
      i++;
      q.style.setProperty("--fit", String(FIT_STEPS[i]));
    }
  }, [chars]);

  useLayoutEffect(() => {
    fit();
  }, [fit, text, fontScale]);

  // Text changes: cross-fade on a translation switch (the previous text is a
  // cloned, aria-hidden layer that fades out over the new one), fade in when
  // text arrives after a placeholder. Opacity only; the card never resizes.
  const ghostRef = useRef<HTMLDivElement>(null);
  const prev = useRef<{ mounted: boolean; text: typeof text; clone: HTMLElement | null }>({
    mounted: false, text: null, clone: null,
  });
  useLayoutEffect(() => {
    const p = prev.current;
    const q = verseRef.current;
    const ghost = ghostRef.current;
    if (text && q && p.text !== text) {
      const swapped = !!p.text && p.text.translation !== text.translation;
      if (swapped && p.clone && ghost) {
        const old = p.clone;
        ghost.replaceChildren(old);
        const clear = () => {
          if (old.parentNode === ghost) ghost.replaceChildren();
        };
        old.addEventListener("animationend", clear, { once: true });
        setTimeout(clear, 800);
      }
      if (swapped || (p.mounted && !p.text)) {
        q.classList.remove("verse-enter");
        void q.offsetWidth; // restart the animation
        q.classList.add("verse-enter");
        q.addEventListener("animationend", () => q.classList.remove("verse-enter"), { once: true });
      }
    }
    let clone: HTMLElement | null = null;
    if (text && boxRef.current) {
      clone = boxRef.current.cloneNode(true) as HTMLElement;
      clone.querySelector(".verse")?.classList.remove("verse-enter");
    }
    prev.current = { mounted: true, text, clone };
  }, [text, fontScale, fit]);

  // Arrival: settles in once, the first time this card is the current one.
  const [arrived, setArrived] = useState(false);
  if (isCurrent && !arrived) setArrived(true);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let lastH = box.clientHeight;
    let lastW = box.clientWidth;
    const ro = new ResizeObserver(() => {
      if (box.clientHeight === lastH && box.clientWidth === lastW) return;
      lastH = box.clientHeight;
      lastW = box.clientWidth;
      fit();
    });
    ro.observe(box);
    let alive = true;
    document.fonts?.ready.then(() => alive && fit());
    return () => {
      alive = false;
      ro.disconnect();
    };
  }, [fit]);

  // Double tap / double click to like, with a heart where the tap landed.
  const [hearts, setHearts] = useState<{ key: number; x: number; y: number }[]>([]);
  const down = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastTap = useRef<{ x: number; y: number; t: number } | null>(null);

  function onPointerDown(e: React.PointerEvent) {
    if (!e.isPrimary) return;
    down.current = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  }
  function onPointerUp(e: React.PointerEvent<HTMLElement>) {
    const d = down.current;
    down.current = null;
    if (!d || !e.isPrimary) return;
    if ((e.target as HTMLElement).closest("button, a")) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12 || e.timeStamp - d.t > 350) {
      lastTap.current = null;
      return;
    }
    const prev = lastTap.current;
    const tap = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    if (prev && tap.t - prev.t < 340 && Math.hypot(tap.x - prev.x, tap.y - prev.y) < 48) {
      lastTap.current = null;
      setLiked(passage.id, true);
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const r = e.currentTarget.getBoundingClientRect();
        setHearts((h) => [...h.slice(-2), { key: tap.t, x: tap.x - r.left, y: tap.y - r.top }]);
      }
    } else {
      lastTap.current = tap;
    }
  }

  const multi = passage.end > passage.start;
  const waiting = state.kind === "loading" || state.kind === "stale";

  return (
    <article
      className="feed-card"
      aria-labelledby={refId}
      aria-posinset={index + 1}
      aria-setsize={-1}
      aria-busy={waiting || undefined}
      data-index={index}
      data-arrived={arrived ? "" : undefined}
      inert={!isCurrent}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      <div className={`card-bg hour-${hourFor(passage.id)}`} aria-hidden="true" />

      <footer className="verse-meta">
        <cite id={refId} className="ref">{reference}</cite>
        <abbr className="tl" title={info?.name}>{abbr}</abbr>
        {(text?.copyright || (copyrighted && (info?.attribution || info?.attributionUrl))) && (
          <p className="copyright">
            {text?.copyright && <span className="block">{text.copyright}</span>}
            {copyrighted && (info?.attribution || info?.attributionUrl) && (
              <span className="block">
                {info.attributionUrl ? (
                  <a className="underline underline-offset-2" href={info.attributionUrl} target="_blank" rel="noreferrer">
                    {info.attribution ?? info.name}
                  </a>
                ) : (
                  info.attribution
                )}
                {" · "}
                <Link className="underline underline-offset-2" href="/copyright">
                  Copyright
                </Link>
              </span>
            )}
          </p>
        )}
      </footer>

      <div className="verse-zone">
        <div className="verse-ghost" ref={ghostRef} aria-hidden="true" />
        <div className="verse-box" ref={boxRef}>
          {text ? (
            <blockquote
              ref={verseRef}
              className="verse"
              data-short={chars < 130 ? "" : undefined}
              style={copyrighted ? { WebkitUserSelect: "none", userSelect: "none" } : undefined}
            >
              <p>
                {text.verses.map((v) =>
                  v.text ? (
                    <span key={v.verse}>
                      {multi && <sup className="vnum" aria-hidden="true">{v.verse}</sup>}
                      {v.text.trim()}{" "}
                    </span>
                  ) : null,
                )}
              </p>
            </blockquote>
          ) : state.kind === "error" ? (
            <div className="m-auto flex flex-col items-center gap-3 text-center text-sm text-ink-muted">
              <p>This passage couldn’t be loaded.</p>
              <button
                type="button"
                className="min-h-11 rounded-full px-4 text-ink underline underline-offset-4"
                onClick={() => retryPassage(passage, tid)}
              >
                Try again
              </button>
            </div>
          ) : (
            <div className="verse-wait m-auto" aria-hidden="true">
              <Icon name="fermata" size={44} strokeWidth={1.2} />
            </div>
          )}
        </div>
      </div>

      <ActionRail
        id={passage.id}
        reference={reference}
        onShare={() => sharePassage(passage.id, text, reference, abbr, copyrighted)}
        onOpenChapter={() => onOpenChapter(passage)}
      />

      {hearts.map((h) => (
        <Icon
          key={h.key}
          name="heart"
          filled
          strokeWidth={0}
          className="heart-burst"
          style={{ left: h.x, top: h.y }}
          onAnimationEnd={() => setHearts((all) => all.filter((x) => x.key !== h.key))}
        />
      ))}
    </article>
  );
});
