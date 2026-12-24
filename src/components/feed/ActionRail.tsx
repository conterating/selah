"use client";
// OWNER: UI/feed agent. Right-side actions for one card: like, save, share,
// read chapter. Real <button>s, 48px targets, aria-pressed for toggles.
import { useState } from "react";
import { Icon, type IconName } from "@/components/app/icons";
import { setLiked, setSaved, useLikes, useSaves } from "@/lib/store/library";
import { toast } from "@/lib/store/toast";

export function ActionRail({
  id, reference, onShare, onOpenChapter,
}: {
  id: string;
  reference: string;
  onShare: () => void;
  onOpenChapter: () => void;
}) {
  const liked = id in useLikes();
  const saved = id in useSaves();
  // Which button last toggled on (drives a one-shot pop animation).
  const [popped, setPopped] = useState<"like" | "save" | null>(null);

  return (
    <div className="rail">
      <div className="rail-dim" role="group" aria-label={`Actions for ${reference}`}>
      <RailButton
        action="like"
        icon="heart"
        label={`Like ${reference}`}
        pressed={liked}
        pop={popped === "like"}
        onClick={() => {
          setLiked(id, !liked);
          setPopped(liked ? null : "like");
        }}
      />
      <RailButton
        action="save"
        icon="bookmark"
        label={`Save ${reference}`}
        pressed={saved}
        pop={popped === "save"}
        onClick={() => {
          setSaved(id, !saved);
          setPopped(saved ? null : "save");
          toast(saved ? "Removed from Saved" : "Saved");
        }}
      />
      <RailButton action="share" icon="share" label={`Share ${reference}`} onClick={onShare} />
      <RailButton action="chapter" icon="book" label={`Read the chapter around ${reference}`} onClick={onOpenChapter} haspopup />
      </div>
    </div>
  );
}

function RailButton({
  action, icon, label, pressed, pop, haspopup, onClick,
}: {
  action: string;
  icon: IconName;
  label: string;
  pressed?: boolean;
  pop?: boolean;
  haspopup?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="rail-btn"
      data-action={action}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      aria-haspopup={haspopup ? "dialog" : undefined}
      data-pop={pop && pressed ? "" : undefined}
      onClick={onClick}
    >
      <Icon name={icon} size={26} filled={pressed} strokeWidth={1.25} />
    </button>
  );
}
