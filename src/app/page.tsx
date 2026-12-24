// OWNER: UI/feed agent. Feed route. The shell (column, tab bar, card frame)
// is prerendered; the feed itself renders in the browser because its order,
// likes and settings live in localStorage, and it reads ?p= (deep link).
// ViewTransition: soft fade between routes (classes in globals.css).
import { Suspense, ViewTransition } from "react";
import { Feed } from "@/components/feed/Feed";
import { FeedFallback } from "@/components/feed/FeedFallback";

export default function FeedPage() {
  return (
    <ViewTransition enter="page-in" exit="page-out" default="none">
      <Suspense fallback={<FeedFallback />}>
        <Feed />
      </Suspense>
    </ViewTransition>
  );
}
