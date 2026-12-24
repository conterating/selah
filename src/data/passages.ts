// Typed access to the curated feed list. OWNER: content agent (passages.json).
import type { CuratedPassage } from "@/lib/types";
import data from "./passages.json";

export const PASSAGES: readonly CuratedPassage[] = data as CuratedPassage[];
