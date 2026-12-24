# Selah

**Selah** is a free, quiet way to scroll through Scripture. It works like a short-video feed, but each full-screen card is one curated Bible passage. Swipe for the next one, double-tap to like, save the ones that stay with you, and open the full chapter when you want the context.

It is a Progressive Web App. Open the site on your phone, choose **Add to Home Screen**, and from then on it opens like a native app straight into the feed. It keeps working offline. There are no accounts and no server database: likes, saves and settings stay on the device in `localStorage`.

- **Stack:** Next.js 16 (App Router, Turbopack, Cache Components), React 19, TypeScript, Tailwind CSS v4.
- **Hosting:** runs on Vercel's free tier.
- **Translations with no setup:** KJV, WEB, ASV and BSB are public domain, bundled, and work offline.
- **Optional translations:** NIV, NLT, NKJV, NASB and CSB through API.Bible, the ESV through Crossway's API, and the NET Bible. All three are off by default and controlled by environment variables.

---

## Local setup

Requirements: Node.js 20.9 or later (developed on Node 24) and npm.

```bash
npm install
npm run dev            # http://localhost:3000
```

The service worker is **not** registered under `next dev`, so hot reloading keeps working. To try the real PWA behavior (install, offline):

```bash
npm run build && npm start     # http://localhost:3000
```

To exercise the service worker in development anyway, set `NEXT_PUBLIC_SW_DEV=1`.

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server. |
| `npm run build` | Runs `prebuild` (regenerates `public/bibles/*/feed.json` from the curated list), then `next build`. |
| `npm start` | Serves the production build. |
| `npm run lint` | ESLint. |
| `npm run validate:passages` | Checks every curated reference: it exists and is non-empty in KJV, WEB, ASV and BSB, there are no overlaps, the themes are valid, and the coverage minimums are met. |
| `npm run data:feed` | Regenerates the `feed.json` files only. |
| `npm run data:bibles` | Re-downloads the public-domain texts from eBible.org and rebuilds `public/bibles/<id>/<BOOK>.json`. The output is committed, so you only need this to update the source texts. |
| `npm run icons` | Regenerates the icon set and iOS splash screens from the SVG master. |

## Environment variables

None are required. With nothing set, Selah serves the four public-domain translations. Each optional translation appears in the picker only when its variables are set on the server. Keys are read only by the route handlers in `src/app/api/`, never sent to the browser, and must **not** use the `NEXT_PUBLIC_` prefix.

| Variable | Enables | Notes |
| --- | --- | --- |
| `API_BIBLE_KEY` | API.Bible (with an ID below) | From your [API.Bible](https://api.bible) dashboard. |
| `API_BIBLE_NIV_ID`, `API_BIBLE_NLT_ID`, `API_BIBLE_NKJV_ID`, `API_BIBLE_NASB_ID`, `API_BIBLE_CSB_ID` | Each matching translation | The opaque Bible ID API.Bible assigns, e.g. from `GET https://rest.api.bible/v1/bibles?abbreviation=NIV` with header `api-key: $API_BIBLE_KEY`. Only Bibles your key is licensed for are returned. The free Starter plan allows up to 3 licensed Bibles. |
| `ESV_API_KEY` | ESV | From [api.esv.org](https://api.esv.org). |
| `ENABLE_NET_BIBLE=1` | NET Bible | Keyless (labs.bible.org). Off by default: see *Translations* below. |
| `NEXT_PUBLIC_SW_DEV=1` | Service worker in `next dev` | Development only. |

For local development, put these in `.env.local`, which git ignores. A template is in [`.env.example`](.env.example).

## Deploying to Vercel

1. Push the repository to GitHub, GitLab or Bitbucket.
2. In Vercel: **Add New… → Project**, import the repository. The framework preset is detected as Next.js. Keep the default build command (`npm run build`, which runs `prebuild` first) and output settings.
3. Optional: under **Settings → Environment Variables**, add any of the variables above, then redeploy.
4. Open the deployment on a phone:
   - **iOS Safari:** Share → **Add to Home Screen**. Selah shows a one-time hint explaining this.
   - **Android Chrome:** use the install prompt Selah offers, or ⋮ → **Install app**.

Everything runs on the Hobby (free) tier. The public-domain Bible data is about 4 MB of static JSON per translation, served from Vercel's CDN; the three `/api/*` routes are small serverless functions. The CLI works too: `npx vercel` and `npx vercel --prod`.

## Translations: what is included and why

Selah never scrapes or bundles copyrighted text. Each translation is one entry in [`src/lib/bible/translations.ts`](src/lib/bible/translations.ts).

### Public domain: bundled and offline

| Translation | Status | Source |
| --- | --- | --- |
| **KJV**, King James Version (1769) | Public domain in the US. In the UK the KJV is under Crown patent: if you distribute Selah there, check the terms. | eBible.org `eng-kjv2006` |
| **WEB**, World English Bible | Public domain. "World English Bible" is a trademark of eBible.org for the unmodified text. | eBible.org `eng-web` |
| **ASV**, American Standard Version (1901) | Public domain | eBible.org `eng-asv` |
| **BSB**, Berean Standard Bible | Dedicated to the public domain on 30 April 2023 ([berean.bible/terms](https://berean.bible/terms.htm)) | eBible.org `engbsb` |

These texts ship as static JSON in `public/bibles/`. The service worker precaches the curated feed text for all four (about 33 KB gzipped each), so the feed works offline from the first visit. Full chapters are cached the first time they are opened.

Text handling: the bundled texts are plain text. Footnotes, cross-references, Strong's numbers, KJV italics markup and section headings are removed; the wording is unchanged. Where a quotation runs past the edge of a curated excerpt, Selah adds the missing opening or closing quotation mark on that card (`src/lib/bible/quotes.ts`), the usual practice when quoting an excerpt. Set `balanceQuotes: false` on an entry to turn this off.

### Copyrighted: optional, live, never stored

Licensed text is fetched through Selah's own route handlers (`/api/passage`, `/api/chapter`), so API keys stay on the server. It is never bundled and never cached by the service worker, and only the passage ID of a like or save is stored. For copyrighted translations, sharing sends the reference and a link rather than the verse text, and text selection is disabled. Every enabled translation's notice is listed on the in-app **Translations & copyright** page (`/copyright`).

| Translation(s) | Provider | Why it is off by default / conditions |
| --- | --- | --- |
| NIV, NLT, NKJV, NASB, CSB | [API.Bible](https://api.bible) (American Bible Society) | **Licensing:** the free Starter plan is for non-commercial use with up to 3 licensed Bibles, and which ones your key may use depends on your account. **Required on our side:** <br>• FUMS usage reporting: the app loads `pkg.api.bible/fumsV3.min.js` and reports each display. <br>• Show the copyright string API.Bible returns. <br>• Link to api.bible. <br>• Do not modify the text, so quote balancing is off. <br>• Cache server-side for at most 14 days (we send `s-maxage=1209600`). |
| ESV | [Crossway ESV API](https://api.esv.org) | **Licensing:** only for individuals and non-commercial organizations that accept Crossway's terms, including their statement of faith. **Required on our side:** <br>• "(ESV)" with each quotation and a link to esv.org. <br>• Responses are sent `private, no-store`, because no more than 500 verses may be cached. **AI restriction:** Crossway forbids processing ESV text with AI systems, so don't point AI tooling at those responses. |
| NET | labs.bible.org | Biblical Studies Press permits free non-commercial use with "(NET)" linked to netbible.org. The API's own terms page could not be verified, so NET stays off until you confirm the terms and set `ENABLE_NET_BIBLE=1`. |

Deliberately excluded:

- **NLT direct API:** public access ends 1 January 2027; use API.Bible instead.
- **bolls.life:** serves copyrighted texts with no license we could find.
- **YouVersion Platform:** its terms forbid apps that compete with the Bible App.

Licensing terms change. Re-read each provider's terms before enabling it, and keep Selah free, ad-free and non-commercial, or these permissions no longer apply.

**Adding a translation later**
- **Public domain:** add one entry to `TRANSLATIONS`, add its eBible.org code to `SOURCES` in `scripts/fetch-bibles.mjs`, then run `npm run data:bibles && npm run data:feed`. Also add its id to `PD_TRANSLATIONS` in `public/sw.js` and `REQUIRED_TRANSLATIONS` in `scripts/validate-passages.mjs`.
- **API.Bible:** add one entry with `provider: { kind: "api-bible", bibleIdEnv: "API_BIBLE_XXX_ID" }`, then set that variable.

## The curated feed

`src/data/passages.json` contains 583 hand-picked passages of one to three verses each:

- **Coverage:** 49% Old Testament, 51% New Testament, drawn from 64 of the 66 books.
- **Choice of passages:** each passage was chosen to make sense without its surrounding context. Verses that only make sense in context were left out or extended to finish the sentence.
- **Themes:** every passage is tagged with one to three of 24 themes (hope, peace, love, courage, wisdom…).
- **Storage:** only references are stored, so the list works with any translation.

Every reference is checked by `npm run validate:passages` against all four bundled translations. The build fails if any curated verse is missing in a public-domain translation.

The feed shuffles the list per user, never repeats a passage within a session, and reshuffles once the list runs out. Filter by theme from the chip at the top of the feed.

## How it works

```
src/
  app/
    page.tsx              feed (/?p=JHN.3.16 deep-links to a passage)
    saved/                saved passages
    copyright/            translations & copyright notices
    api/                  translations · passage · chapter (server-side proxy)
    manifest.ts           web app manifest
  components/
    feed/                 feed, card, action rail, sheets
    app/                  shell, tab bar, theme script
    pwa/                  service-worker registration, install hints
  data/passages.json      curated references + themes
  lib/
    bible/                provider layer (static, remote, server adapters)
    store/                localStorage-backed likes, saves, settings
    pwa/                  install state, SW client
public/
  bibles/<id>/            public-domain text (per book + feed.json)
  icons/                  icon set, maskable icons, iOS splash screens
  sw.js                   hand-written service worker
```

**Service worker.** It is hand-written (`public/sw.js`) because the usual plugins (next-pwa, Serwist) depend on webpack, and this Next.js version builds with Turbopack.

| Request | Strategy |
| --- | --- |
| App shell (`/`, `/saved`, `/copyright`, icons, manifest) | Precached |
| `/_next/static` and `/bibles/**` | Cache-first |
| Navigations and React Server Component requests | Network-first with a short timeout, falling back to the cached shell |
| `/api/*` and all cross-origin requests | Never touched |

When an update ships, it waits and shows a quiet "Update available" toast instead of reloading in the middle of reading. If you change `public/sw.js`, bump its `VERSION`.

**Accessibility.**
- Each card is an `<article>` with a `<blockquote>` and `<cite>`, so screen readers announce the reference and then the text.
- Every action is a real button with a label and pressed state.
- Font size is adjustable in Settings.
- White background with black text by default, with a warm dark theme in Settings; both meet WCAG contrast.
- `prefers-reduced-motion` turns off animation.
- On desktop: ↑/↓, j/k and Space move between cards, l likes, s saves.

## License and credits

Bible texts are credited above. Selah is free, non-commercial software.
