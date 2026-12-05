// Talks to the Recipeak backend. The OpenAI key never reaches the phone: only the user's Firebase ID token is sent.
import {
  parse_allowance,
  parse_credits,
  parse_dish_image,
  parse_identification,
  parse_nutrition,
  parse_pantry,
  parse_recipe,
} from "../recipes/parse";
import type { FeedbackKind } from "../feedback/feedback";
import type { ReportReason } from "../feedback/recipeReport";
import type { Addition } from "../recipes/premiumVersions";
import type {
  Allowance,
  CreditBalance,
  Diet,
  DishImage,
  Identification,
  Kind,
  Nutrition,
  PantryIdeas,
  Recipe,
  SavedRecipe,
} from "../recipes/types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
  /** Not enough AI credits for this generation (credits.js on the server). */
  get noCredits() {
    return this.code === "NO_CREDITS";
  }
  /** A free allowance is used up: show the upgrade screen. */
  get needsUpgrade() {
    return (
      this.code === "FREE_PHOTOS_USED" ||
      this.code === "FREE_VERSIONS_USED" ||
      this.code === "PREMIUM_VERSIONS" ||
      this.code === "PREMIUM_TOOLS"
    );
  }
  /** Which allowance ran out, so the paywall says the right thing. */
  get upgradeReason(): "photos" | "versions" | "tools" {
    if (this.code === "PREMIUM_TOOLS") return "tools";
    return this.code === "FREE_VERSIONS_USED" || this.code === "PREMIUM_VERSIONS" ? "versions" : "photos";
  }
}

type Deps = {
  baseUrl: string | undefined;
  id_token: (expected_uid?: string) => Promise<string | null>;
  fetch_impl?: typeof fetch;
  timeoutMs?: number;
};

/** Long enough for a new recipe's two AI requests (write, then check), each limited to 60 seconds on the server. */
export const RECIPE_TIMEOUT_MS = 150_000;

export function create_api({ baseUrl, id_token, fetch_impl = fetch, timeoutMs = 75_000 }: Deps) {
  async function request(
    path: string,
    init: { method: "GET" | "POST"; body?: unknown; expected_uid?: string; timeout_ms?: number; signal?: AbortSignal },
  ): Promise<unknown> {
    if (!baseUrl) throw new ApiError("This build isn't connected to the recipe server yet.", 0);
    const token = await id_token(init.expected_uid);
    if (!token) throw new ApiError("Please sign in again.", 401);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), init.timeout_ms ?? timeoutMs);
    // The person cancelled: the connection closes, so the server stops and gives back anything it held.
    const cancel = () => controller.abort();
    if (init.signal?.aborted) cancel();
    init.signal?.addEventListener("abort", cancel);
    try {
      const response = await fetch_impl(baseUrl.replace(/\/$/, "") + path, {
        method: init.method,
        signal: controller.signal,
        headers: { Authorization: `Bearer ${token}`, ...(init.body === undefined ? {} : { "Content-Type": "application/json" }) },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
      const json: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const body = (json ?? {}) as { error?: unknown; code?: unknown };
        const message = typeof body.error === "string" && body.error.length < 300 ? body.error : "Something went wrong. Please try again.";
        throw new ApiError(message, response.status, typeof body.code === "string" ? body.code : undefined);
      }
      return json;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (init.signal?.aborted) throw new ApiError("Cancelled.", 0, "CANCELLED");
      // React Native doesn't always name an aborted request "AbortError", so check the timer's signal too.
      if (controller.signal.aborted || (error as Error)?.name === "AbortError")
        throw new ApiError("That took too long. Check your connection and try again.", 0);
      throw new ApiError("Couldn't reach the recipe server. Check your connection and try again.", 0);
    } finally {
      clearTimeout(timer);
      init.signal?.removeEventListener("abort", cancel);
    }
  }

  return {
    async explore(): Promise<{ name: string; kind: Kind; aliases: string[]; image: string | null }[]> {
      const json = (await request("/api/explore", { method: "GET" })) as { dishes?: unknown };
      if (!Array.isArray(json?.dishes)) throw new ApiError("Couldn't load the collection. Please try again.", 0);
      return json.dishes.flatMap((item: unknown) => {
        if (!item || typeof item !== "object") return [];
        const dish = item as Record<string, unknown>;
        if (typeof dish.name !== "string" || (dish.kind !== "meal" && dish.kind !== "cocktail")) return [];
        const image = typeof dish.image === "string" && /^\/images\/[a-z0-9-]+\.jpg$/.test(dish.image) ? dish.image : null;
        return [
          {
            name: dish.name,
            kind: dish.kind,
            aliases: Array.isArray(dish.aliases) ? dish.aliases.filter((a): a is string => typeof a === "string") : [],
            image,
          },
        ];
      });
    },
    async identify(imageDataUrl: string): Promise<Identification> {
      return parse_identification(await request("/api/identify", { method: "POST", body: { image: imageDataUrl } }));
    },
    /**
     * A recipe by name: another guess, a diet version, or (`correction`) a name typed in place of a photo that
     * couldn't be read, which uses one of the free photos instead of a follow-up.
     */
    async recipe(
      name: string,
      kind: Kind,
      diet?: Diet,
      { correction = false }: { correction?: boolean } = {},
    ): Promise<{ recipe: Recipe; image: DishImage }> {
      const body = { name, kind, ...(diet ? { diet } : {}), ...(correction ? { correction: true } : {}) };
      // A new recipe for a dish Recipeak doesn't have is written and then checked by a second AI request, each with
      // the server's own 60-second limit, so this waits long enough for both.
      const json = (await request("/api/recipe", { method: "POST", body, timeout_ms: RECIPE_TIMEOUT_MS })) as {
        recipe?: unknown;
        image?: unknown;
      };
      return { recipe: parse_recipe(json?.recipe), image: parse_dish_image(json?.image) };
    },
    /**
     * A meat or seafood ("non-vegetarian") or dairy or egg ("non-vegan") version of a vegetarian or vegan meal, made
     * from the recipe on screen. Premium only: a free account gets the PREMIUM_VERSIONS upgrade error.
     */
    async recipe_addition(name: string, addition: Addition, base: Recipe): Promise<Recipe> {
      const body = {
        name,
        kind: "meal",
        addition,
        base: { title: base.title, servings: base.servings, ingredients: base.ingredients, steps: base.steps },
      };
      const json = (await request("/api/recipe-addition", { method: "POST", body })) as { recipe?: unknown };
      return parse_recipe(json?.recipe);
    },
    /** The shared recipe for a dish on the Home photo wall. Free: it uses no photo or recipe allowance. */
    async featured_recipe(name: string, kind: Kind): Promise<{ recipe: Recipe; image: DishImage }> {
      const json = (await request("/api/featured-recipe", { method: "POST", body: { name, kind } })) as {
        recipe?: unknown;
        image?: unknown;
      };
      return { recipe: parse_recipe(json?.recipe), image: parse_dish_image(json?.image) };
    },
    /** Checks on a cover photo that is still being created. */
    async dish_image(kind: Kind, name: string): Promise<DishImage> {
      const query = `kind=${encodeURIComponent(kind)}&name=${encodeURIComponent(name)}`;
      const json = (await request(`/api/dish-image?${query}`, { method: "GET" })) as { image?: unknown };
      return parse_dish_image(json?.image);
    },
    /** Full address of a library photo, for showing or downloading it. */
    image_uri(path: string | null): string | null {
      return path && baseUrl ? baseUrl.replace(/\/$/, "") + path : null;
    },
    async allowance(): Promise<Allowance> {
      return parse_allowance(await request("/api/allowance", { method: "GET" }));
    },
    /** This account's AI credits: balance, used this month, when they renew, and what creating a recipe costs. */
    async credits(): Promise<CreditBalance> {
      return parse_credits(await request("/api/credits", { method: "GET" }));
    },
    /**
     * "Create a recipe" from a description, using AI credits. `request_key` is made once per attempt: sending the same
     * key again (a retry after a dropped connection) returns the recipe already made and never charges twice.
     */
    async create_recipe(
      input: { kind: Kind; description: string; request_key: string },
      { signal }: { signal?: AbortSignal } = {},
    ): Promise<{ recipe: Recipe; credits: CreditBalance | null }> {
      const json = (await request("/api/create-recipe", { method: "POST", body: input, timeout_ms: RECIPE_TIMEOUT_MS, signal })) as {
        recipe?: unknown;
        credits?: unknown;
      };
      let credits: CreditBalance | null = null;
      try {
        credits = parse_credits(json?.credits);
      } catch {
        credits = null;
      }
      return { recipe: parse_recipe(json?.recipe), credits };
    },
    /** Saves this account's rating for a dish, replacing any earlier one. */
    async rate_recipe(
      input: { kind: Kind; dish: string; stars: number; made: boolean; tags: string[]; note: string },
      expected_uid: string,
    ): Promise<void> {
      await request("/api/recipe-rating", { method: "POST", body: input, expected_uid });
    },
    /** Nutrition for one serving of the recipe on screen, estimated from its ingredients. Premium only. */
    async nutrition(recipe: Recipe): Promise<Nutrition> {
      const body = { title: recipe.title, servings: recipe.servings || 1, ingredients: recipe.ingredients };
      const json = (await request("/api/nutrition", { method: "POST", body })) as { nutrition?: unknown };
      return parse_nutrition(json?.nutrition);
    },
    /** "What can I make?": ingredients in a fridge or pantry photo and dishes that use them. Premium only. */
    async pantry(imageDataUrl: string): Promise<PantryIdeas> {
      return parse_pantry(await request("/api/pantry", { method: "POST", body: { image: imageDataUrl } }));
    },
    /** This account's Saved list as kept on the server (Premium), with its version and removed recipes. */
    async saved_sync_get(expected_uid: string): Promise<SyncedSaved> {
      const json = (await request("/api/saved-sync", { method: "GET", expected_uid })) as Record<string, unknown> | null;
      if (!json || !Number.isSafeInteger(json.version) || !Array.isArray(json.items) || !Array.isArray(json.removed))
        throw new ApiError("Couldn't read your synced recipes. Please try again.", 0);
      return { version: json.version as number, items: json.items, removed: json.removed };
    },
    /** Replaces the account's copy if it is still at base_version; a 409 (SYNC_CONFLICT) means merge again. */
    async saved_sync_put(
      input: { base_version: number; items: SavedRecipe[]; removed: { key: string; at: string }[] },
      expected_uid: string,
    ): Promise<number> {
      const json = (await request("/api/saved-sync", { method: "POST", body: input, expected_uid })) as { version?: unknown };
      if (!Number.isSafeInteger(json?.version)) throw new ApiError("Couldn't sync your recipes. Please try again.", 0);
      return json!.version as number;
    },
    /** Deletes everything the recipe server keeps for this account. Needs a sign-in from the last few minutes. */
    async delete_account(expected_uid: string): Promise<void> {
      await request("/api/account/delete", { method: "POST", body: {}, expected_uid });
    },
    /** Sends a feature request or bug report. Sending again with the same request_id never saves it twice. */
    async send_feedback(input: {
      kind: FeedbackKind;
      title: string;
      description: string;
      request_id: string;
      /** Set only by "Report this recipe": why the recipe was reported. */
      report?: ReportReason;
    }): Promise<string> {
      const json = (await request("/api/feedback", {
        method: "POST",
        body: {
          category: input.kind,
          title: input.title,
          description: input.description,
          requestId: input.request_id,
          ...(input.report ? { report: input.report } : {}),
        },
      })) as { id?: unknown };
      if (typeof json?.id !== "string") throw new ApiError("Couldn't confirm your feedback was received. Please try again.", 0);
      return json.id;
    },
  };
}

export type Api = ReturnType<typeof create_api>;

/** The account's synced Saved list as the server sends it; the app reads the items through parse_saved_list. */
export type SyncedSaved = { version: number; items: unknown[]; removed: unknown[] };
