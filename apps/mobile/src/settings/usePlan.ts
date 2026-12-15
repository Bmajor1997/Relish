// The account's plan and what it has used, for Settings' Premium card and screen: the photo allowance from the server,
// and how many recipes are in Saved and My Recipes on this phone. The server check gives up after PLAN_TIMEOUT_MS, so
// a missing connection shows "Couldn't check your plan" with Try again instead of "Checking…" forever.
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useApp } from "../AppContext";
import type { Allowance } from "../recipes/types";

export const PLAN_TIMEOUT_MS = 8000;

export type PlanState = { status: "loading" } | { status: "error" } | { status: "ready"; plan: Allowance };

/** Rejects after `ms` if `promise` hasn't settled. */
export function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error("Failed"));
      },
    );
  });
}

export function usePlan() {
  const { api, saved } = useApp();
  const [state, set_state] = useState<PlanState>({ status: "loading" });
  const [counts, set_counts] = useState<{ saved: number; own: number } | null>(null);
  const [attempt, set_attempt] = useState(0);
  useFocusEffect(
    useCallback(() => {
      // Reading the retry token starts a fresh check when Try again is pressed.
      void attempt;
      let live = true;
      set_state({ status: "loading" });
      within(api.allowance(), PLAN_TIMEOUT_MS).then(
        (plan) => live && set_state({ status: "ready", plan }),
        () => live && set_state({ status: "error" }),
      );
      saved
        .list()
        .then((list) => live && set_counts({ saved: list.filter((s) => !s.mine).length, own: list.filter((s) => s.mine).length }))
        .catch(() => undefined);
      return () => {
        live = false;
      };
    }, [api, saved, attempt]),
  );
  return { state, counts, retry: () => set_attempt((n) => n + 1) };
}

/** "7 of 10 photos left" (free), "Unlimited photos" (Premium), or "Photos left unavailable". */
export function photos_line(plan: Allowance): string {
  if (plan.premium) return "Unlimited photos";
  if (plan.free_photos_left == null) return "Photos left unavailable";
  return `${plan.free_photos_left} of ${plan.free_photos_total} photo${plan.free_photos_total === 1 ? "" : "s"} left`;
}
