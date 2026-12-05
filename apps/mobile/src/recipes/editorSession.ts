// Hands a recipe to the editor screen (src/app/edit-recipe.tsx), the way reportDraft.ts hands one to the report screen:
// set just before opening it, read once when it opens.
import type { Kind, PersonalRecipe, Recipe } from "./types";

export type EditorSession = {
  /** "created": review a recipe just made with AI; "copy": a personal copy of a Relish recipe; "edit": change one of theirs. */
  mode: "created" | "copy" | "edit";
  kind: Kind;
  /** The recipe the editor starts from (and compares against, for labels and a suggestion). */
  original: Recipe;
  /** The saved recipe being edited ("edit"). */
  saved_id?: string | null;
  personal?: PersonalRecipe;
  /** The Relish dish whose photo a copy keeps. */
  bundled_id?: string;
  image_url?: string | null;
  /** Made with AI, so it keeps the reminder to check it. */
  ai?: boolean;
};

let session: EditorSession | null = null;

export function start_editing(next: EditorSession): void {
  session = next;
}

export function editing_session(): EditorSession | null {
  return session;
}
