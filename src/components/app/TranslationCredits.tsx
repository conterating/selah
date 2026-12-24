"use client";
// OWNER: UI/feed agent. Translation list for /copyright (from listTranslations()).
import { useTranslations } from "@/components/feed/translations";

export function TranslationCredits() {
  const translations = useTranslations();
  const anyLicensed = translations.some((t) => t.license !== "public-domain");

  if (translations.length === 0) {
    return <p className="text-sm text-ink-muted" aria-busy="true">Loading translations…</p>;
  }

  return (
    <>
      <ul className="border-t border-line">
        {translations.map((t) => (
          <li key={t.id} className="grid gap-1 border-b border-line py-4">
            <p className="flex items-baseline gap-2">
              <span className="font-serif text-lg">{t.name}</span>
              <span className="tl">{t.abbreviation}</span>
            </p>
            <p className="text-sm text-ink-muted">
              {t.license === "public-domain"
                ? "Public domain. Bundled with the app and available offline."
                : "Licensed. Fetched live when you read it and never stored."}
            </p>
            {(t.attribution || t.attributionUrl) && (
              <p className="text-sm">
                {t.attributionUrl ? (
                  <a className="underline underline-offset-2" href={t.attributionUrl} target="_blank" rel="noreferrer">
                    {t.attribution ?? t.attributionUrl}
                  </a>
                ) : (
                  t.attribution
                )}
              </p>
            )}
          </li>
        ))}
      </ul>
      {anyLicensed && (
        <p className="mt-6 text-sm text-ink-muted">
          Some translations are provided via{" "}
          <a className="text-ink underline underline-offset-2" href="https://api.bible" target="_blank" rel="noreferrer">
            API.Bible
          </a>
          .
        </p>
      )}
    </>
  );
}
