import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clear_account_device_data, delete_account, delete_account_problem } from "../src/auth/deleteAccount";
import { water_storage_name } from "../src/log/portionLog";
import { cooking_storage_name } from "../src/cook/keptPlaces";
import { saved_storage_name } from "../src/saved/savedRecipes";

function memory_storage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => void data.set(key, value),
    removeItem: async (key: string) => void data.delete(key),
  };
}

describe("delete_account", () => {
  it("checks the password, then deletes server data, the sign-in and this phone's copy, in that order", async () => {
    const order: string[] = [];
    await delete_account({
      confirm: async () => void order.push("password:secret"),
      delete_server_data: async () => void order.push("server"),
      delete_sign_in: async () => void order.push("sign-in"),
      clear_device: async () => void order.push("device"),
    });
    expect(order).toEqual(["password:secret", "server", "sign-in", "device"]);
  });

  it("stops before deleting anything when the password is wrong", async () => {
    const order: string[] = [];
    const wrong = Object.assign(new Error("bad"), { code: "auth/wrong-password" });
    const attempt = delete_account({
      confirm: async () => {
        throw wrong;
      },
      delete_server_data: async () => void order.push("server"),
      delete_sign_in: async () => void order.push("sign-in"),
      clear_device: async () => void order.push("device"),
    });
    await expect(attempt).rejects.toBe(wrong);
    expect(order).toEqual([]);
    expect(delete_account_problem(wrong)).toBe("That password isn't right. Try again.");
  });

  it("clears only the deleted account's data from the phone, photos included", async () => {
    const saved = [
      {
        id: "a",
        saved_at: "2026-11-19T00:00:00.000Z",
        kind: "meal",
        recipe: {
          title: "Soup",
          description: "",
          servings: 2,
          prep_minutes: 5,
          cook_minutes: 10,
          ingredients: [],
          steps: ["Cook."],
          allergens: [],
          note: "",
        },
        photo_uri: "file:///photos/a.jpg",
      },
    ];
    const storage = memory_storage({
      [saved_storage_name("gone")]: JSON.stringify(saved),
      "mealsandmixers.ratings.v1.gone": "{}",
      "mealsandmixers.recent.v1.gone": "[]",
      "mealsandmixers.preferences.v1.gone": "{}",
      [water_storage_name("gone")]: "{}",
      [cooking_storage_name("gone")]: "[]",
      [saved_storage_name("other")]: "[]",
    });
    const removed: string[] = [];
    await clear_account_device_data(storage, "gone", (uri) => removed.push(uri));
    expect([...storage.data.keys()]).toEqual([saved_storage_name("other")]);
    expect(removed).toEqual(["file:///photos/a.jpg"]);
  });

  it("clears every kind of data that Relish keeps under an account's name", async () => {
    const source = new URL("../src/", import.meta.url);
    const names = readdirSync(source, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file))
      .flatMap((file) => [
        ...readFileSync(new URL(file, source), "utf8").matchAll(
          /`((?:mealsandmixers|relish)\.[^`]*\$\{encodeURIComponent\(uid\)\})(?:\.\$\{month\})?`/g,
        ),
      ])
      .map(([whole]) => whole.slice(1, -1).replace("${encodeURIComponent(uid)}", "gone").replace("${month}", "2026-01"));
    expect(names.length).toBeGreaterThan(10);
    expect(names).toContain("relish.wrap-seen.v1.gone");
    const storage = memory_storage(Object.fromEntries(names.map((name) => [name, name.includes("log-months") ? '["2026-01"]' : "[]"])));
    await clear_account_device_data(storage, "gone", () => {});
    expect([...storage.data.keys()]).toEqual([]);
  });
});
