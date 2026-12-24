// API.Bible Fair Use Management System (FUMS) view reporting. OWNER: data agent.
// API.Bible requires web apps to report each display of its text with
// fums("trackView", token), using the token returned with that text. The
// tracker script (which sets an anonymous device id + session id) is loaded
// lazily, only once a token is first seen, so public-domain-only users never
// load it. Every failure is swallowed: tracking must never break reading.
const FUMS_SRC = "https://pkg.api.bible/fumsV3.min.js";

type FumsFn = (command: string, arg: unknown) => void;

let loader: Promise<FumsFn | null> | null = null;

function loadFums(): Promise<FumsFn | null> {
  loader ??= new Promise((resolve) => {
    const existing = (window as { fums?: FumsFn }).fums;
    if (typeof existing === "function") return resolve(existing);
    const s = document.createElement("script");
    s.src = FUMS_SRC;
    s.async = true;
    s.onload = () => {
      const fn = (window as { fums?: FumsFn }).fums;
      resolve(typeof fn === "function" ? fn : null);
    };
    s.onerror = () => {
      loader = null; // allow a retry on the next display
      s.remove();
      resolve(null);
    };
    document.head.appendChild(s);
  });
  return loader;
}

/** Report one display of a passage/chapter. No-op without a fumsToken. */
export function trackDisplay(item: { fumsToken?: string } | null | undefined): void {
  const token = item?.fumsToken;
  if (!token || typeof window === "undefined") return;
  try {
    void loadFums().then((fums) => {
      try {
        fums?.("trackView", token);
      } catch {
        // ignore tracker errors
      }
    });
  } catch {
    // ignore (e.g. DOM unavailable)
  }
}
