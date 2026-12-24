// OWNER: UI/feed agent. Saved passages. Header is prerendered; the list is
// browser-only (localStorage).
import type { Metadata } from "next";
import { Suspense, ViewTransition } from "react";
import { SavedList } from "@/components/app/SavedList";

export const metadata: Metadata = { title: "Saved · Selah" };

export default function SavedPage() {
  return (
    <ViewTransition enter="page-in" exit="page-out" default="none">
      <div className="absolute inset-0 overflow-y-auto overscroll-contain bg-canvas">
        <header className="px-6 pb-3 pt-[calc(var(--safe-top)+2.25rem)]">
          <h1 className="font-serif text-2xl font-normal">Saved</h1>
        </header>
        <Suspense fallback={null}>
          <SavedList />
        </Suspense>
      </div>
    </ViewTransition>
  );
}
