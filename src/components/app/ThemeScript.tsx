// OWNER: UI/feed agent.
// Inline script in <head>: applies the saved color scheme and text size to
// <html> while the HTML is parsed, before first paint (no flash). <html> has
// suppressHydrationWarning in the root layout, and ThemeSync re-applies the
// same values after React's dev Strict Mode remount resets <html> attributes.
// Keep in sync with src/lib/store/settings.ts (key + field names + bounds).
const SCRIPT = `(function(){try{var d=document.documentElement,s=JSON.parse(localStorage.getItem("selah:settings")||"null");if(s&&typeof s==="object"){if(s.colorScheme==="light"||s.colorScheme==="dark")d.setAttribute("data-theme",s.colorScheme);var f=Number(s.fontScale);if(f>=0.85&&f<=1.45)d.style.setProperty("--font-scale",String(f))}}catch(e){}})()`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
