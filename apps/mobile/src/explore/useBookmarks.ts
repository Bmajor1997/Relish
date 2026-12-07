import { useCallback, useEffect, useRef, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { useApp } from "../AppContext";
import { usePremium } from "../paywall/usePremium";
import { FREE_SAVED_RECIPES } from "../paywall/plans";
import { SavedLimitError } from "../saved/savedRecipes";
import type { ExploreEntry } from "../recipes/exploreCatalog";
import type { SavedRecipe } from "../recipes/types";

export function useBookmarks() {
  const { saved, saved_sync } = useApp();
  const { check, premium } = usePremium();
  const [snapshot, set_snapshot] = useState<{ store: typeof saved; items: SavedRecipe[] }>({ store: saved, items: [] });
  const [busy, set_busy] = useState<Set<string>>(new Set());
  const [problem, set_problem] = useState<{ store: typeof saved; message: string } | null>(null);
  const pending = useRef(new Set<string>());
  const current = useRef<typeof saved | null>(saved);
  useEffect(() => {
    current.current = saved;
    return () => {
      current.current = null;
    };
  }, [saved]);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void saved
        .list()
        .then((list) => {
          if (live) set_snapshot({ store: saved, items: list });
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }, [saved]),
  );
  const items = snapshot.store === saved ? snapshot.items : [];
  const find = (entry: ExploreEntry) =>
    items.find(
      (item) => !item.mine && item.kind === entry.dish.kind && item.recipe.title.toLowerCase() === entry.recipe.title.toLowerCase(),
    );
  const toggle = async (entry: ExploreEntry) => {
    const key = entry.dish.id;
    if (pending.current.has(key)) return;
    pending.current.add(key);
    set_busy(new Set(pending.current));
    set_problem(null);
    try {
      const existing = (await saved.list()).find(
        (item) => !item.mine && item.kind === entry.dish.kind && item.recipe.title.toLowerCase() === entry.recipe.title.toLowerCase(),
      );
      if (current.current !== saved) return;
      if (existing) await saved.remove(existing.id);
      else {
        const paid = await check();
        if (current.current !== saved) return;
        await saved.save(entry.dish.kind, entry.recipe, null, { bundled_id: entry.dish.id, limit: paid ? undefined : FREE_SAVED_RECIPES });
      }
      const list = await saved.list();
      if (current.current === saved) set_snapshot({ store: saved, items: list });
      if (premium) void saved_sync?.sync().catch(() => {});
    } catch (cause) {
      if (current.current !== saved) return;
      if (cause instanceof SavedLimitError) router.push({ pathname: "/upgrade", params: { reason: "saved" } });
      else set_problem({ store: saved, message: cause instanceof Error ? cause.message : "Could not update Saved. Try again." });
    } finally {
      pending.current.delete(key);
      set_busy(new Set(pending.current));
    }
  };
  return { find, toggle, busy, error: problem?.store === saved ? problem.message : "" };
}
