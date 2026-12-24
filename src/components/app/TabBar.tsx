"use client";
// OWNER: UI/feed agent. Bottom navigation: Feed / Saved.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

const TABS: { href: "/" | "/saved"; label: string; icon: IconName }[] = [
  { href: "/", label: "Feed", icon: "feed" },
  { href: "/saved", label: "Saved", icon: "bookmark" },
];

export function TabBar() {
  const pathname = usePathname();
  return (
    <nav className="tab-bar" aria-label="Main">
      {TABS.map((t) => {
        const current = t.href === "/" ? pathname === "/" : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className="tab-link"
            aria-current={current ? "page" : undefined}
          >
            <Icon name={t.icon} size={22} filled={false} strokeWidth={current ? 1.8 : 1.5} />
            <span>{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
