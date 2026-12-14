import { describe, expect, it } from "vitest";
import { create_tip_store, parse_seen_tips, tip_is_due, type Tip } from "../src/tips/tips";

function memory_storage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => void data.set(key, value),
    removeItem: async (key: string) => void data.delete(key),
  };
}

describe("one-time tips", () => {
  it("shows Snap by itself and preserves dismissal from older installs", () => {
    expect(tip_is_due("snap", new Set<Tip>())).toBe(true);
    expect(tip_is_due("snap", parse_seen_tips('["photo-wall","share"]'))).toBe(true);
    expect(tip_is_due("snap", parse_seen_tips('["photo-wall","snap","share"]'))).toBe(false);
  });

  it("remembers seen tips, ignores damaged values, and can show them all again", async () => {
    expect(parse_seen_tips("not json")).toEqual(new Set());
    expect(parse_seen_tips('["snap","made-up",3]')).toEqual(new Set(["snap"]));
    const storage = memory_storage();
    const store = create_tip_store(storage);
    await store.save(new Set<Tip>(["snap"]));
    expect(await store.load()).toEqual(new Set(["snap"]));
    await store.reset();
    expect(await store.load()).toEqual(new Set());
  });
});
