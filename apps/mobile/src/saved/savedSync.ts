// Keeps a Premium account's Saved list on the server so it follows the account to another phone. Each sync reads the
// account's copy, merges it into this phone's list (savedMerge.ts) and sends the result back; if another phone changed
// the copy in between, it merges again. Folders travel with their recipes; photo files stay on the phone that took them.
import { ApiError, type Api } from "../api/client";
import { parse_saved_list } from "../recipes/parse";
import { parse_removed } from "./savedMerge";
import type { SavedRecipes } from "./savedRecipes";

const ATTEMPTS = 3;

export function create_saved_sync({
  api,
  saved,
  uid,
}: {
  api: Pick<Api, "saved_sync_get" | "saved_sync_put">;
  saved: SavedRecipes;
  uid: string;
}) {
  let running: Promise<void> | null = null;
  let again = false;

  async function once(): Promise<void> {
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const remote = await api.saved_sync_get(uid);
      const merged = await saved.apply_sync({ items: parse_saved_list(remote.items), removed: parse_removed(remote.removed) });
      try {
        await api.saved_sync_put({ base_version: remote.version, items: merged.items, removed: merged.removed }, uid);
        return;
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) continue;
        throw error;
      }
    }
    throw new ApiError("Saved kept changing on another phone. Please try again.", 409);
  }

  return {
    /** Syncs now. A change made while a sync is running is sent by one more sync straight after it. */
    sync(): Promise<void> {
      if (running) {
        again = true;
        return running;
      }
      running = (async () => {
        try {
          do {
            again = false;
            await once();
          } while (again);
        } finally {
          running = null;
        }
      })();
      return running;
    },
  };
}

export type SavedSync = ReturnType<typeof create_saved_sync>;
