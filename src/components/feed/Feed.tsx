"use client";
// OWNER: UI/feed agent. The vertical, snap-scrolling, windowed feed.
//
// Layout: the scroller is absolutely sized to <main>; every card is 100% of
// the scroller's height (so it is exactly one screen in any viewport, the
// desktop column, or iOS standalone). Only cards near the active one are in
// the DOM; a single spacer of `start * 100%` height stands in for everything
// above them, so removing old cards never moves the scroll position.
import { useSearchParams } from "next/navigation";
import {
  use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
} from "react";
import { browser } from "react-dom";
import { Icon } from "@/components/app/icons";
import { setLiked, setSaved, likesStore, savesStore } from "@/lib/store/library";
import { getSessionSeed } from "@/lib/store/seed";
import { updateSettings, useSettings } from "@/lib/store/settings";
import { toast } from "@/lib/store/toast";
import type { Theme, TranslationId } from "@/lib/types";
import { ChapterSheet } from "./ChapterSheet";
import { FeedCard } from "./FeedCard";
import { FeedController } from "./feedController";
import { resolvePassage, type FeedPassage } from "./passages";
import { SettingsSheet } from "./SettingsSheet";
import { prefetchPassages } from "./textCache";
import { ThemeFilterSheet, themeLabel } from "./ThemeFilterSheet";
import { TranslationSheet } from "./TranslationSheet";
import { abbreviationOf, infoOf, useTranslations } from "./translations";

/** Cards kept in the DOM around the active one. */
const BEHIND = 2;
const AHEAD = 3;
/** Text prefetch window. */
const PREFETCH_BEHIND = 2;
const PREFETCH_AHEAD = 6;

type SheetKind = "chapter" | "translation" | "filter" | "settings" | null;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Feed() {
  // Order, likes and settings live in this browser only: render client-side
  // (the static shell shows <FeedFallback/> from the page's Suspense).
  use(browser("The feed order and preferences are stored in this browser."));

  const params = useSearchParams();
  const p = params.get("p");
  const settings = useSettings();
  const tid = settings.translation;
  const translations = useTranslations();

  const [controller] = useState(
    () => new FeedController(getSessionSeed(), settings.themeFilter, resolvePassage(p)?.id ?? null),
  );
  const snap = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const { items, active } = snap;
  const [settled, setSettled] = useState(0);
  const [sheet, setSheet] = useState<SheetKind>(null);
  // Kept after closing so the chapter sheet keeps its content while it animates out.
  const [chapterPassage, setChapterPassage] = useState<FeedPassage | null>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  // ---- deep link opened while the feed is already mounted (e.g. from Saved)
  const lastP = useRef(p);
  useEffect(() => {
    if (p === lastP.current) return;
    lastP.current = p;
    const r = resolvePassage(p);
    if (r) controller.openPassage(r.id);
  }, [p, controller]);

  // ---- theme filter: rebuild the queue after the current card
  const lastFilter = useRef<Theme | null>(settings.themeFilter);
  useEffect(() => {
    if (settings.themeFilter === lastFilter.current) return;
    lastFilter.current = settings.themeFilter;
    controller.setFilter(settings.themeFilter);
  }, [settings.themeFilter, controller]);

  // ---- jumps requested by the controller
  useLayoutEffect(() => {
    const s = scrollerRef.current;
    if (!s || !snap.jump) return;
    s.scrollTo({ top: snap.jump.index * s.clientHeight, behavior: "instant" });
  }, [snap.jump]);

  // ---- when Activity shows the route again, make sure we sit on the card;
  // when it hides it, close any sheet (transient UI).
  useLayoutEffect(() => {
    const s = scrollerRef.current;
    if (s && s.clientHeight) {
      const want = controller.getSnapshot().active * s.clientHeight;
      if (Math.abs(s.scrollTop - want) > 1) s.scrollTop = want;
    }
    return () => setSheet(null);
  }, [controller]);

  // ---- active index from scroll position; "settled" when scrolling stops
  const raf = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const target = useRef<number | null>(null);

  const settle = useCallback(() => {
    const s = scrollerRef.current;
    if (!s || !s.clientHeight) return;
    target.current = null;
    const i = Math.round(s.scrollTop / s.clientHeight);
    controller.setActive(i);
    setSettled(controller.getSnapshot().active);
  }, [controller]);

  const onScroll = useCallback(() => {
    if (!raf.current) {
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        const s = scrollerRef.current;
        if (!s || !s.clientHeight) return;
        controller.setActive(Math.round(s.scrollTop / s.clientHeight));
      });
    }
    // Fallback for browsers without `scrollend`.
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(settle, 160);
  }, [controller, settle]);

  useEffect(() => {
    const s = scrollerRef.current;
    if (!s) return;
    const onEnd = () => {
      clearTimeout(settleTimer.current);
      settle();
    };
    s.addEventListener("scrollend", onEnd);
    return () => {
      s.removeEventListener("scrollend", onEnd);
      clearTimeout(settleTimer.current);
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [settle]);

  // ---- keyboard focus follows the current card (off-screen cards are inert)
  const lastAction = useRef<string | null>(null);
  useEffect(() => {
    const s = scrollerRef.current;
    if (!s) return;
    const onIn = (e: FocusEvent) => {
      lastAction.current = (e.target as HTMLElement).dataset?.action ?? null;
    };
    const onOut = (e: FocusEvent) => {
      const to = e.relatedTarget as Node | null;
      if (to && !s.contains(to)) lastAction.current = null;
    };
    s.addEventListener("focusin", onIn);
    s.addEventListener("focusout", onOut);
    return () => {
      s.removeEventListener("focusin", onIn);
      s.removeEventListener("focusout", onOut);
    };
  }, []);
  useLayoutEffect(() => {
    const s = scrollerRef.current;
    const action = lastAction.current;
    if (!s || !action) return;
    const ae = document.activeElement;
    if (ae && ae !== document.body && !s.contains(ae)) return;
    const card = s.querySelector(`article[data-index="${active}"]`);
    if (card?.contains(ae)) return;
    card?.querySelector<HTMLElement>(`[data-action="${action}"]`)?.focus({ preventScroll: true });
  }, [active]);

  // ---- chrome softly dims after a few quiet seconds; any interaction wakes it
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wake = () => {
      if (root.hasAttribute("data-reading")) root.removeAttribute("data-reading");
      clearTimeout(timer);
      timer = setTimeout(() => root.setAttribute("data-reading", ""), 4000);
    };
    const opts = { passive: true, capture: true } as const;
    const events = ["pointerdown", "pointermove", "keydown", "wheel", "focusin"] as const;
    for (const e of events) window.addEventListener(e, wake, opts);
    root.addEventListener("scroll", wake, opts);
    wake();
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, wake, opts);
      root.removeEventListener("scroll", wake, opts);
      root.removeAttribute("data-reading");
    };
  }, []);

  // ---- engagement event (PWA install hint timing)
  const lastViewed = useRef(-1);
  useEffect(() => {
    if (settled === lastViewed.current) return;
    lastViewed.current = settled;
    window.dispatchEvent(new CustomEvent("selah:card-view", { detail: { index: settled } }));
  }, [settled]);

  // ---- prefetch text: next PREFETCH_AHEAD and previous PREFETCH_BEHIND
  useEffect(() => {
    const lo = Math.max(0, active - PREFETCH_BEHIND);
    const hi = Math.min(items.length - 1, active + PREFETCH_AHEAD);
    const order: number[] = [active];
    for (let i = active + 1; i <= hi; i++) order.push(i);
    for (let i = active - 1; i >= lo; i--) order.push(i);
    const wanted = order.map((i) => resolvePassage(items[i])).filter((x): x is FeedPassage => !!x);
    prefetchPassages(wanted, tid, wanted.map((w) => w.id));
  }, [items, active, tid]);

  // ---- keyboard navigation (desktop)
  const go = useCallback((index: number) => {
    const s = scrollerRef.current;
    if (!s) return;
    const i = Math.max(0, Math.min(index, controller.getSnapshot().items.length - 1));
    target.current = i;
    controller.setActive(i); // materialize cards ahead before scrolling
    s.scrollTo({ top: i * s.clientHeight, behavior: reducedMotion() ? "instant" : "smooth" });
  }, [controller]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), dialog")) return;
      if (document.querySelector("dialog[open]")) return;
      const snapNow = controller.getSnapshot();
      const base = target.current ?? snapNow.active;
      const id = snapNow.items[snapNow.active];
      let delta = 0;
      switch (e.key) {
        case "ArrowDown": case "PageDown": case "j": case "J":
          delta = 1;
          break;
        case "ArrowUp": case "PageUp": case "k": case "K":
          delta = -1;
          break;
        case " ":
          if (t?.closest("button, a, [role='button']")) return;
          delta = e.shiftKey ? -1 : 1;
          break;
        case "l": case "L":
          if (id) setLiked(id, !(id in likesStore.get()));
          e.preventDefault();
          return;
        case "s": case "S": {
          if (!id) return;
          const on = !(id in savesStore.get());
          setSaved(id, on);
          toast(on ? "Saved" : "Removed from Saved");
          e.preventDefault();
          return;
        }
        default:
          return;
      }
      e.preventDefault();
      go(base + delta);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [controller, go]);

  // ---- render window
  const start = Math.max(0, active - BEHIND);
  const end = Math.min(items.length - 1, active + AHEAD);
  const windowed = useMemo(() => {
    const out: { index: number; passage: FeedPassage }[] = [];
    for (let i = start; i <= end; i++) {
      const passage = resolvePassage(items[i]);
      if (passage) out.push({ index: i, passage });
    }
    return out;
  }, [items, start, end]);

  const openChapter = useCallback((passage: FeedPassage) => {
    setChapterPassage(passage);
    setSheet("chapter");
  }, []);
  const closeSheet = useCallback(() => setSheet(null), []);

  const tInfo = infoOf(translations, tid);
  const filterName = settings.themeFilter ? themeLabel(settings.themeFilter) : "All themes";

  const changeTranslation = (next: TranslationId) => {
    if (next === tid) return;
    updateSettings({ translation: next });
  };
  const changeFilter = (next: Theme | null) => {
    if (next === settings.themeFilter) return;
    updateSettings({ themeFilter: next });
    toast(next ? `Next passages: ${themeLabel(next)}` : "Next passages: all themes");
  };

  return (
    <div className="feed-root" ref={rootRef}>
      <div
        ref={scrollerRef}
        className="feed-scroller"
        role="feed"
        aria-label="Passages"
        tabIndex={-1}
        onScroll={onScroll}
      >
        {start > 0 && (
          <div className="feed-spacer" style={{ height: `${start * 100}%` }} aria-hidden="true" />
        )}
        {windowed.map(({ index, passage }) => (
          <FeedCard
            key={`${index}:${passage.id}`}
            index={index}
            passage={passage}
            tid={tid}
            translations={translations}
            isCurrent={index === active}
            isActive={index === settled}
            onOpenChapter={openChapter}
          />
        ))}
      </div>

      <header className="feed-chrome">
        <h1 className="wordmark">
          <Icon name="fermata" size={17} strokeWidth={1.6} />
          Selah
        </h1>
        <button
          type="button"
          className="chip"
          aria-haspopup="dialog"
          aria-label={`Themes: ${filterName}`}
          onClick={() => setSheet("filter")}
        >
          <span>
            {filterName}
            <Icon name="chevronDown" size={14} strokeWidth={1.8} />
          </span>
        </button>
        <button
          type="button"
          className="chip"
          data-caps=""
          aria-haspopup="dialog"
          aria-label={`Translation: ${tInfo?.name ?? abbreviationOf(translations, tid)}`}
          onClick={() => setSheet("translation")}
        >
          <span>{abbreviationOf(translations, tid)}</span>
        </button>
        <button
          type="button"
          className="chip"
          data-icon=""
          aria-haspopup="dialog"
          aria-label="Settings"
          onClick={() => setSheet("settings")}
        >
          <span>
            <Icon name="sliders" size={18} strokeWidth={1.6} />
          </span>
        </button>
      </header>

      <ChapterSheet
        passage={chapterPassage}
        open={sheet === "chapter"}
        tid={tid}
        translations={translations}
        onClose={closeSheet}
      />
      <TranslationSheet
        open={sheet === "translation"}
        onClose={closeSheet}
        translations={translations}
        value={tid}
        onChange={changeTranslation}
      />
      <ThemeFilterSheet
        open={sheet === "filter"}
        onClose={closeSheet}
        value={settings.themeFilter}
        onChange={changeFilter}
      />
      <SettingsSheet open={sheet === "settings"} onClose={closeSheet} />
    </div>
  );
}
