import type { Api } from "../api/client";
import type { PortionLogStore, ManualEntry } from "./portionLog";
import { estimate_log_kind, estimate_extras, scale_estimate, type CalorieEstimate } from "./estimate";
const requests = new WeakMap<Api, Map<string, Promise<CalorieEstimate>>>();
export function request_calorie_estimate(api: Api, uid: string, text: string, kind: "food" | "drink") {
  let cache = requests.get(api);
  if (!cache) {
    cache = new Map();
    requests.set(api, cache);
  }
  const key = `${uid}|${kind}|${text.toLowerCase().trim().replace(/\s+/g, " ")}`;
  const kept = cache.get(key);
  if (kept) return kept;
  const promise = api.calorie_estimate(text, kind, uid);
  cache.set(key, promise);
  void promise.catch(() => cache!.delete(key));
  if (cache.size > 100) cache.delete(cache.keys().next().value!);
  return promise;
}
const running = new WeakMap<PortionLogStore, Set<string>>();
/** Store-owned completion survives the sheet; tokens prevent overwriting an edit or resurrecting a deletion. */
export async function fill_pending(log: PortionLogStore, api: Api, uid: string, entry: ManualEntry, attempts = 0): Promise<void> {
  if (!entry.pending) return;
  let active = running.get(log);
  if (!active) {
    active = new Set();
    running.set(log, active);
  }
  if (active.has(entry.id)) return;
  active.add(entry.id);
  try {
    const answer = await request_calorie_estimate(api, uid, entry.pending.text, entry.pending.kind);
    const { multiplier } = entry.pending;
    await log.fill_estimate(
      entry.id,
      entry.pending.token,
      scale_estimate(answer, multiplier),
      estimate_extras(answer, multiplier),
      estimate_log_kind(answer),
    );
  } catch {
    if (attempts < 2) {
      const timer = setTimeout(
        () => {
          void log
            .get(entry.id)
            .then((current) => {
              if (current?.manual && current.pending?.token === entry.pending?.token)
                void fill_pending(log, api, uid, current, attempts + 1);
            })
            .catch(() => undefined);
        },
        (attempts + 1) * 15000,
      );
      (timer as unknown as { unref?: () => void }).unref?.();
    }
  } finally {
    active.delete(entry.id);
  }
}
export async function resume_pending(log: PortionLogStore, api: Api, uid: string) {
  for (const entry of await log.list()) if (entry.manual && entry.pending) void fill_pending(log, api, uid, entry);
}
