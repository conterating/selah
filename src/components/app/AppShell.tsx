// OWNER: UI/feed agent. Server component: the phone-width column, bottom tab
// bar, global toast region and theme sync. Only the leaves are client code.
import { TabBar } from "./TabBar";
import { ThemeSync } from "./ThemeSync";
import { Toaster } from "./Toaster";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-backdrop">
      <div className="app-column">
        <main className="relative min-h-0 flex-1">{children}</main>
        <TabBar />
      </div>
      <Toaster />
      <ThemeSync />
      <div className="desk-hint" aria-hidden="true">
        <span><kbd>↑</kbd><kbd>↓</kbd> or <kbd>J</kbd><kbd>K</kbd> move between passages</span>
        <span><kbd>L</kbd> like · <kbd>S</kbd> save</span>
      </div>
    </div>
  );
}
