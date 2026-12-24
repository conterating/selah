"use client";
// OWNER: UI/feed agent. Theme filter: "All" or one theme from THEMES.
import { THEMES, type Theme } from "@/lib/types";
import { Sheet } from "@/components/app/Sheet";

export const themeLabel = (t: Theme) => t[0].toUpperCase() + t.slice(1);

export function ThemeFilterSheet({
  open, onClose, value, onChange,
}: {
  open: boolean;
  onClose: () => void;
  value: Theme | null;
  onChange: (t: Theme | null) => void;
}) {
  const options: { id: Theme | null; label: string }[] = [
    { id: null, label: "All" },
    ...THEMES.map((t) => ({ id: t, label: themeLabel(t) })),
  ];
  return (
    <Sheet open={open} onClose={onClose} title="Themes" subtitle="Passages after this one follow your choice">
      <fieldset>
        <legend className="sr-only">Show passages about</legend>
        <div className="flex flex-wrap gap-2 pt-1">
          {options.map((o) => (
            <label key={o.id ?? "all"} className="tchip">
              <input
                type="radio"
                name="theme-filter"
                checked={value === o.id}
                onChange={() => onChange(o.id)}
              />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </Sheet>
  );
}
