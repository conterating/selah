"use client";
// OWNER: UI/feed agent. Global toast region. Rendered as a manual popover so
// it sits in the top layer, above an open modal sheet, while staying out of
// the way otherwise. A separate visually hidden live region announces them.
import { useLayoutEffect, useRef } from "react";
import { dismissToast, useToasts } from "@/lib/store/toast";

export function Toaster() {
  const toasts = useToasts();
  const ref = useRef<HTMLDivElement>(null);

  const latest = toasts.filter((t) => !t.leaving).at(-1);
  const latestId = latest?.id ?? 0;
  const any = toasts.length > 0;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof el.showPopover !== "function") return;
    try {
      if (latestId) {
        // Re-show for each new toast so it stacks above a dialog opened since.
        if (el.matches(":popover-open")) el.hidePopover();
        el.showPopover();
      }
    } catch {
      /* popover unsupported: falls back to a fixed element (see CSS) */
    }
  }, [latestId]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!any && el?.matches?.(":popover-open")) el.hidePopover();
  }, [any]);

  return (
    <>
    {/* Always-present live region: announcements don't depend on popover visibility. */}
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {latest?.message ?? ""}
    </div>
    <div ref={ref} popover="manual" className="toaster" style={{ zIndex: 50 }}>
      {toasts.map((t) => (
        <div key={t.id} className="toast" data-leaving={t.leaving ? "" : undefined}>
          <span>{t.message}</span>
          {t.action && (
            <button
              type="button"
              onClick={() => {
                t.action?.run();
                dismissToast(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
    </>
  );
}
