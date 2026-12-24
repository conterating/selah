"use client";
// OWNER: UI/feed agent. Bottom sheet built on a native modal <dialog>:
// top layer, inert background + focus containment, Esc to close and focus
// return come from the platform. Adds backdrop-click and drag-down to close.
// Exit: [data-closing] runs the CSS exit, then close() (see globals.css).
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Icon } from "./icons";

export function Sheet({
  open, onClose, title, subtitle, size = "auto", children, className,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  size?: "auto" | "tall";
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const drag = useRef<{ y: number; t: number; dy: number; id: number } | null>(null);

  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open) {
      d.removeAttribute("data-closing");
      if (!d.open) {
        d.style.translate = "";
        d.showModal();
      }
      return;
    }
    if (!d.open) return;
    // Play the exit, then close. Fallback timer in case transitionend is
    // skipped (hidden tab, no transition support).
    d.setAttribute("data-closing", "");
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      d.removeEventListener("transitionend", onEnd);
      clearTimeout(timer);
      if (d.hasAttribute("data-closing")) {
        d.close();
        d.removeAttribute("data-closing");
        d.style.translate = "";
      }
    };
    const onEnd = (e: TransitionEvent) => {
      if (e.target === d) finish();
    };
    d.addEventListener("transitionend", onEnd);
    const timer = setTimeout(finish, 420);
    return finish;
  }, [open]);

  // When Activity hides the route (cacheComponents), close the native dialog;
  // the owner resets its own state in a matching cleanup.
  useLayoutEffect(() => {
    const d = ref.current;
    return () => {
      if (d?.open) d.close();
      d?.removeAttribute("data-closing");
    };
  }, []);

  function onPointerDown(e: React.PointerEvent) {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    drag.current = { y: e.clientY, t: performance.now(), dy: 0, id: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    ref.current?.setAttribute("data-dragging", "");
  }
  function onPointerMove(e: React.PointerEvent) {
    const g = drag.current;
    const d = ref.current;
    if (!g || !d || g.id !== e.pointerId) return;
    g.dy = Math.max(0, e.clientY - g.y);
    d.style.translate = `0 ${g.dy}px`;
  }
  function onPointerEnd(e: React.PointerEvent) {
    const g = drag.current;
    const d = ref.current;
    if (!g || !d || g.id !== e.pointerId) return;
    drag.current = null;
    const v = g.dy / Math.max(1, performance.now() - g.t);
    // Same frame: re-enable transitions and drop the inline offset, so the
    // sheet eases out from under the finger (close) or springs back.
    d.removeAttribute("data-dragging");
    d.style.translate = "";
    if (g.dy > 96 || (g.dy > 24 && v > 0.6)) onClose();
  }
  const dragHandlers = {
    onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd,
  };

  return (
    <dialog
      ref={ref}
      className={`sheet ${className ?? ""}`}
      data-size={size}
      aria-labelledby={titleId}
      onClose={() => {
        if (open) onClose();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-grip" aria-hidden="true" {...dragHandlers} />
      <header className="sheet-head" {...dragHandlers}>
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="truncate font-serif text-xl font-normal">
            {title}
          </h2>
          {subtitle && <p className="truncate text-xs text-ink-muted">{subtitle}</p>}
        </div>
        <button
          type="button"
          className="grid size-11 flex-none place-items-center rounded-full text-ink-muted hover:text-ink"
          onClick={onClose}
          aria-label="Close"
        >
          <Icon name="close" size={22} />
        </button>
      </header>
      <div className="sheet-body">{children}</div>
    </dialog>
  );
}
