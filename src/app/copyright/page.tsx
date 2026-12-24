// OWNER: UI/feed agent. "Translations & copyright".
import type { Metadata } from "next";
import { ViewTransition } from "react";
import Link from "next/link";
import { TranslationCredits } from "@/components/app/TranslationCredits";

export const metadata: Metadata = { title: "Translations & copyright · Selah" };

export default function CopyrightPage() {
  return (
    <ViewTransition enter="page-in" exit="page-out" default="none">
      <div className="absolute inset-0 overflow-y-auto overscroll-contain bg-canvas">
        <div className="px-6 pb-10 pt-[calc(var(--safe-top)+1rem)]">
          <Link href="/" className="-ml-3 inline-flex min-h-11 items-center px-3 text-sm text-ink-muted hover:text-ink">
            ← Back to the feed
          </Link>
          <h1 className="mt-4 font-serif text-2xl font-normal">Translations &amp; copyright</h1>
          <p className="mt-3 mb-6 text-sm text-ink-muted">
            Public-domain texts are bundled with Selah and work offline. Licensed
            translations are fetched live each time you read them and are never
            stored on your device; sharing one sends only the reference and a link.
          </p>
          <TranslationCredits />
        </div>
      </div>
    </ViewTransition>
  );
}
