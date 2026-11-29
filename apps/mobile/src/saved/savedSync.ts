// Keeps a Premium account's Saved list on the server so it follows the account to another phone. Each sync reads the
// account's copy, merges it into this phone's list (savedMerge.ts) and sends the result back; if another phone changed
// the copy in between, it merges again. Folders travel with their recipes; photo files stay on the phone that took them.
import { ApiError, type Api } from "../api/client";
import { parse_saved_list } from "../recipes/parse";
import { MAX_SYNCED, parse_removed } from "./savedMerge";
import type { SavedRecipes } from "./savedRecipes";

const ATTEMPTS = 3;

/**
 * This phone and the account's copy hold more recipes together than the account copy can (MAX_SYNCED). Nothing is
 * dropped: every recipe stays on this phone and the account copy is left as it was until some are removed.
 */
export class SyncLimitError extends Error {
  constructor(readonly count: number) {
    super(`You have ${count} saved recipes across your phones. Sync holds up to ${MAX_SYNCED}, so remove some to sync again.`);
  }
}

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
      if (merged.items.length > MAX_SYNCED) throw new SyncLimitError(merged.items.length);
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
    /**
     * Read only, for an account without Premium (it ended, or this is a new phone): brings the recipes kept with the
     * account onto this phone, as promised when Premium ends, without changing the account's copy. Returns how many
     * recipes were added here.
     */
    async restore(): Promise<number> {
      const remote = await api.saved_sync_get(uid);
      if (!remote.version) return 0;
      const before = (await saved.list()).length;
      const merged = await saved.apply_sync({ items: parse_saved_list(remote.items), removed: parse_removed(remote.removed) });
      return Math.max(0, merged.items.length - before);
    },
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
