"use client";
// OWNER: UI/feed agent. Translation picker; lists whatever listTranslations()
// returns (any number), with license/attribution for each.
import Link from "next/link";
import type { TranslationId, TranslationInfo } from "@/lib/types";
import { Icon } from "@/components/app/icons";
import { Sheet } from "@/components/app/Sheet";

export function TranslationSheet({
  open, onClose, translations, value, onChange,
}: {
  open: boolean;
  onClose: () => void;
  translations: readonly TranslationInfo[];
  value: TranslationId;
  onChange: (tid: TranslationId) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Translation">
      <fieldset>
        <legend className="sr-only">Choose a translation</legend>
        {translations.length === 0 && <p className="py-4 text-sm text-ink-muted">Loading translations…</p>}
        {translations.map((t) => (
          <label key={t.id} className="opt">
            <input
              type="radio"
              name="translation"
              value={t.id}
              checked={value === t.id}
              onChange={() => onChange(t.id)}
            />
            <span className="opt-mark" aria-hidden="true">
              <Icon name="check" size={14} strokeWidth={2.2} />
            </span>
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="flex items-baseline gap-2">
                <span className="font-serif text-lg">{t.name}</span>
                <span className="tl">{t.abbreviation}</span>
              </span>
              <span className="text-xs text-ink-muted">
                {t.license === "public-domain" ? "Public domain" : "Licensed"}
                {" · "}
                {t.offline ? "Works offline" : "Needs a connection"}
              </span>
              {t.attribution && (
                <span className="text-xs text-ink-muted">
                  {t.attributionUrl ? (
                    <a className="underline underline-offset-2" href={t.attributionUrl} target="_blank" rel="noreferrer">
                      {t.attribution}
                    </a>
                  ) : (
                    t.attribution
                  )}
                </span>
              )}
            </span>
          </label>
        ))}
      </fieldset>
      <p className="mt-4 text-xs text-ink-muted">
        <Link href="/copyright" className="underline underline-offset-2" onClick={onClose}>
          Translations &amp; copyright
        </Link>
      </p>
    </Sheet>
  );
}
