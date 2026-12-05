/* eslint-disable @typescript-eslint/naming-convention -- test renderer and Expo mocks keep their library names (findAll, fromModule, canGoBack) */
// The person's own recipes (created with AI or a personal copy): what the editor accepts, how labels are worked out
// again from edited ingredients, how they save to Kitchen apart from the catalog, and the credit wording.
import { describe, expect, it, vi } from "vitest";
import collection from "../src/recipes/collection.json";
import { parse_credits, parse_saved_list } from "../src/recipes/parse";
import {
  catalog_title_problem,
  changed_from,
  copy_title,
  draft_from_recipe,
  draft_problems,
  edited_allergens,
  personal_marker,
  recipe_from_draft,
  suggestion_details,
} from "../src/recipes/personalRecipe";
import { diet_profile } from "../src/recipes/diets";
import { SavedLimitError, SavedTitleTakenError, create_saved_recipes } from "../src/saved/savedRecipes";
import { create_api } from "../src/api/client";
import { can_create, create_question, credit_summary, credits_explainer, renewal_day } from "../src/settings/credits";
import type { CreditBalance, Recipe } from "../src/recipes/types";

vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ localUri: "file:///cover.jpg", downloadAsync: async () => {} }) } }));

const recipes = collection as unknown as Record<string, Recipe>;
const tikka = recipes["chicken-tikka-masala"];
const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};
let n = 0;
const ids = () => `p${++n}`;
const CREDITS: CreditBalance = {
  premium: true,
  allowance: 20,
  used: 8,
  balance: 12,
  renews_at: "2027-01-01T00:00:00.000Z",
  costs: { meal: 2, cocktail: 3 },
};

describe("the editor's draft", () => {
  it("starts from the recipe, and a copy gets its own title", () => {
    const draft = draft_from_recipe("meal", tikka, { title: copy_title(tikka.title) });
    expect(draft.title).toBe("My Chicken Tikka Masala");
    expect(draft.servings).toBe("4");
    expect(draft.ingredients).toHaveLength(tikka.ingredients.length);
    expect(copy_title("My Mojito")).toBe("My Mojito");
  });

  it("lists every problem that stops a save", () => {
    const draft = draft_from_recipe("meal", tikka);
    expect(draft_problems(draft)).toEqual([]);
    expect(
      draft_problems({ ...draft, title: " ", servings: "0", ingredients: [{ amount: "2", unit: "", item: "" }], steps: [" "] }),
    ).toEqual([
      "Give the recipe a title.",
      "Servings must be a whole number from 1 to 100.",
      "Name every ingredient, or remove the empty row.",
      "Add at least one step.",
    ]);
    expect(draft_problems({ ...draft, ingredients: [] })).toContain("Add at least one ingredient.");
  });

  it("drops empty rows and tidies text when it becomes a recipe", () => {
    const draft = draft_from_recipe("meal", tikka);
    const edited = recipe_from_draft(
      { ...draft, servings: "6", ingredients: [...draft.ingredients, { amount: "", unit: "", item: "" }], steps: ["  Cook  it. ", ""] },
      tikka,
    );
    expect(edited.servings).toBe(6);
    expect(edited.ingredients).toHaveLength(tikka.ingredients.length);
    expect(edited.steps).toEqual(["Cook it."]);
    expect(edited.description).toBe(tikka.description);
  });
});

describe("labels for an edited recipe", () => {
  const swap = (from: RegExp, to: string) => ({
    ...tikka,
    ingredients: tikka.ingredients.map((i) => (from.test(i.item) ? { ...i, item: to } : i)),
  });

  it("reworks allergens from the new ingredients with the app's word list", () => {
    const shrimp = swap(/chicken thighs/, "large shrimp, peeled");
    expect(edited_allergens(tikka, shrimp)).toContain("shellfish");
    const no_dairy = {
      ...tikka,
      ingredients: tikka.ingredients.filter((i) => !/yogurt|cream|butter/.test(i.item)),
    };
    expect(edited_allergens(tikka, no_dairy)).not.toContain("milk");
  });

  it("keeps an allergen the words can't explain, since removing it can't be checked", () => {
    const original = { ...tikka, allergens: [...tikka.allergens, "sesame"] };
    expect(edited_allergens(original, original)).toContain("sesame");
  });

  it("marks a copy edited only once its ingredients or steps change, and uses the app's diet labels", () => {
    const tofu = recipe_from_draft(
      { ...draft_from_recipe("meal", tikka), ingredients: swap(/chicken thighs/, "extra-firm tofu, cubed").ingredients },
      tikka,
    );
    expect(changed_from(tikka, tikka)).toBe(false);
    expect(personal_marker("copy", tikka, tikka)).toEqual({ origin: "copy", source_title: tikka.title });
    expect(personal_marker("copy", tikka, tofu)).toEqual({ origin: "copy", source_title: tikka.title, edited: true });
    expect(diet_profile(tikka, "meal").status.vegetarian?.status).not.toBe("fits");
    expect(diet_profile(tofu, "meal").status.vegetarian?.status).toBe("fits");
  });

  it("won't let a personal recipe take a Relish recipe's name", () => {
    expect(catalog_title_problem("meal", "Chicken Tikka Masala")).toMatch(/name of a Relish recipe/);
    expect(catalog_title_problem("meal", "My Chicken Tikka Masala")).toBeNull();
  });

  it("describes a suggestion as the changes and the person's note", () => {
    const tofu = { ...swap(/chicken thighs/, "extra-firm tofu, cubed"), servings: 6 };
    const text = suggestion_details(tikka, tofu, "Tofu works great here.");
    expect(text).toContain("Note: Tofu works great here.");
    expect(text).toContain("Ingredients added or changed to: 2 lb extra-firm tofu, cubed");
    expect(text).toContain("Servings: 4 → 6");
  });
});

describe("saving personal recipes to Kitchen", () => {
  it("saves apart from the catalog, refuses a title another saved recipe has, and updates in place", async () => {
    const storage = memory();
    const saved = create_saved_recipes(storage, "alice", { new_id: ids });
    await saved.save("meal", tikka, null, { bundled_id: "chicken-tikka-masala" });
    const mine = { ...tikka, title: "My Chicken Tikka Masala" };
    const entry = await saved.save_personal({
      kind: "meal",
      recipe: mine,
      personal: { origin: "copy", source_title: tikka.title },
      bundled_id: "chicken-tikka-masala",
    });
    expect((await saved.list()).map((s) => s.recipe.title)).toEqual(["My Chicken Tikka Masala", "Chicken Tikka Masala"]);
    await expect(saved.save_personal({ kind: "meal", recipe: tikka, personal: { origin: "copy" } })).rejects.toBeInstanceOf(
      SavedTitleTakenError,
    );
    const renamed = await saved.save_personal({
      id: entry.id,
      kind: "meal",
      recipe: { ...mine, title: "Paneer Tikka" },
      personal: { origin: "copy", edited: true },
    });
    expect(renamed.id).toBe(entry.id);
    expect(renamed.saved_at).toBe(entry.saved_at);
    const list = await saved.list();
    expect(list.map((s) => s.recipe.title)).toEqual(["Paneer Tikka", "Chicken Tikka Masala"]);
    expect(list[0].personal).toEqual({ origin: "copy", edited: true });
    // The old title is recorded as removed, so a synced phone drops it.
    expect(storage.data.get("mealsandmixers.saved.removed.v1.alice")).toContain("my chicken tikka masala");
    // Read back through the app's own checks.
    expect(parse_saved_list(JSON.parse(storage.data.get("mealsandmixers.saved.v2.alice")!))[0].personal).toEqual({
      origin: "copy",
      edited: true,
    });
  });

  it("keeps the free plan's saved limit for a new one, not for an edit", async () => {
    const saved = create_saved_recipes(memory(), "bob", { new_id: ids });
    const first = await saved.save_personal({ kind: "meal", recipe: { ...tikka, title: "A" }, personal: { origin: "created" }, limit: 1 });
    await expect(
      saved.save_personal({ kind: "meal", recipe: { ...tikka, title: "B" }, personal: { origin: "created" }, limit: 1 }),
    ).rejects.toBeInstanceOf(SavedLimitError);
    await expect(
      saved.save_personal({ id: first.id, kind: "meal", recipe: { ...tikka, title: "A2" }, personal: { origin: "created" }, limit: 1 }),
    ).resolves.toMatchObject({ id: first.id });
  });
});

describe("AI credit wording and checks", () => {
  it("reads the server's balance, refusing anything that isn't whole numbers", () => {
    expect(parse_credits(CREDITS)).toEqual(CREDITS);
    expect(() => parse_credits({ ...CREDITS, balance: -1 })).toThrow();
    expect(() => parse_credits({ ...CREDITS, costs: { meal: 0, cocktail: 2 } })).toThrow();
    expect(() => parse_credits({ ...CREDITS, renews_at: "soon" })).toThrow();
  });

  it("asks with the exact cost from the rules", () => {
    expect(create_question("cocktail", CREDITS)).toBe("Creating this cocktail uses 3 AI credits. Create it?");
    expect(create_question("meal", CREDITS)).toBe("Creating this meal uses 2 AI credits. Create it?");
    expect(create_question("meal", { ...CREDITS, costs: { meal: 1, cocktail: 1 } })).toBe(
      "Creating this meal uses 1 AI credit. Create it?",
    );
  });

  it("explains a balance too low, and when credits renew", () => {
    expect(can_create("cocktail", { ...CREDITS, balance: 2 })).toEqual({
      ok: false,
      reason: "This needs 3 AI credits and you have 2. Credits renew January 1.",
    });
    expect(can_create("meal", { ...CREDITS, balance: 2 })).toEqual({ ok: true });
    expect(can_create("meal", { ...CREDITS, premium: false, allowance: 0, balance: 0 })).toMatchObject({ ok: false });
    expect(renewal_day("2027-03-01T00:00:00.000Z")).toBe("March 1");
  });

  it("summarises the balance and says what uses credits", () => {
    expect(credit_summary(CREDITS)).toEqual({
      headline: "12 of 20 AI credits left",
      detail: "8 used this month. Renews January 1. Unused credits don't carry over.",
    });
    expect(credits_explainer(CREDITS)).toContain("2 AI credits for a meal, 3 AI credits for a cocktail");
    expect(credits_explainer(null)).toContain("Editing a recipe yourself");
  });
});

describe("the API client for credits and creating", () => {
  it("reads the balance and creates with the request key", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const api = create_api({
      baseUrl: "https://x.test",
      id_token: async () => "t",
      fetch_impl: (async (url: string, init: RequestInit) => {
        calls.push({ url, body: init.body ? JSON.parse(String(init.body)) : null });
        return new Response(
          JSON.stringify(url.endsWith("/api/credits") ? CREDITS : { recipe: tikka, credits: { ...CREDITS, used: 10, balance: 10 } }),
        );
      }) as typeof fetch,
    });
    expect(await api.credits()).toEqual(CREDITS);
    const made = await api.create_recipe({ kind: "meal", description: "a curry", request_key: "key-12345" });
    expect(made.recipe.title).toBe(tikka.title);
    expect(made.credits?.balance).toBe(10);
    expect(calls[1]).toEqual({
      url: "https://x.test/api/create-recipe",
      body: { kind: "meal", description: "a curry", request_key: "key-12345" },
    });
  });

  it("passes on NO_CREDITS, and a cancel closes the connection", async () => {
    const refused = create_api({
      baseUrl: "https://x.test",
      id_token: async () => "t",
      fetch_impl: (async () =>
        new Response(JSON.stringify({ error: "You have no AI credits left this month.", code: "NO_CREDITS" }), {
          status: 402,
        })) as typeof fetch,
    });
    await expect(refused.create_recipe({ kind: "meal", description: "a curry", request_key: "key-12345" })).rejects.toMatchObject({
      noCredits: true,
      status: 402,
    });
    let aborted = false;
    const slow = create_api({
      baseUrl: "https://x.test",
      id_token: async () => "t",
      fetch_impl: ((_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          const stop = () => {
            aborted = true;
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          };
          // Like fetch: an already-cancelled request stops at once.
          if (init.signal?.aborted) stop();
          else init.signal?.addEventListener("abort", stop);
        })) as typeof fetch,
    });
    const controller = new AbortController();
    const pending = slow.create_recipe({ kind: "meal", description: "a curry", request_key: "key-12345" }, { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "CANCELLED" });
    expect(aborted).toBe(true);
  });
});
