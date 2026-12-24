// OWNER: UI/feed agent. Static-shell stand-in while the client feed boots:
// same frame as a card, no content (server component, prerendered).
import { Icon } from "@/components/app/icons";

export function FeedFallback() {
  return (
    <div className="feed-root" aria-hidden="true">
      <div className="feed-scroller">
        <div className="feed-card">
          <div className="card-bg hour-6" />
        </div>
      </div>
      <div className="feed-chrome">
        <span className="wordmark">
          <Icon name="fermata" size={17} strokeWidth={1.6} />
          Selah
        </span>
      </div>
    </div>
  );
}
