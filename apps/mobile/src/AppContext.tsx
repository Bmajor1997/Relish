// App-wide state: who is signed in, the API client, saved recipes, and the latest photo result.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { type Api, create_api } from "./api/client";
import { type AppUser, firebase, firebaseConfigured, test_server_url } from "./auth/firebase";
import type { Diet, DishImage, Guess, Kind, Recipe } from "./recipes/types";
import { create_ratings, type Ratings } from "./recipes/ratings";
import { create_recently_viewed, type RecentlyViewed } from "./recipes/recentlyViewed";
import { keep_photo, remove_photo } from "./saved/photoStore";
import { create_saved_recipes, SIGNED_OUT_SAVED, type SavedRecipes } from "./saved/savedRecipes";
import { create_saved_sync, type SavedSync } from "./saved/savedSync";
import { create_meal_plan, type MealPlanStore } from "./planner/mealPlan";
import { create_shopping_list, type ShoppingList } from "./planner/shoppingList";
import { create_pantry, type Pantry } from "./planner/pantryInventory";
import { create_portion_log, type PortionLogStore } from "./log/portionLog";
import { create_recipe_requests, type RecipeRequests } from "./recipes/recipeRequests";
import { subscriptions } from "./paywall/subscriptions";

/**
 * What the recipe sheet shows. While a photo is being read it is "loading"; if the photo couldn't be used it is a
 * "problem"; otherwise a recipe with its matches. `image` is the shared cover photo for the selected dish;
 * `localPhoto` is a cover already kept on this phone (for saved recipes).
 */
export type CurrentRecipe =
  | { status: "loading"; photo?: number }
  | { status: "problem"; message: string; source?: "photo" | "wall" }
  /**
   * A dish Recipeak doesn't have, from a photo or a typed name: asks before making a recipe and photo with AI.
   * `typed` is a name typed in; `correction` means it stands in for a photo that couldn't be read (it uses a free
   * photo); `previous` is the screen to go back to if the person says no.
   */
  | { status: "ai-offer"; kind: Kind; guesses: Guess[]; typed?: boolean; correction?: boolean; previous?: CurrentRecipe | null }
  | {
      status: "ready";
      kind: Kind;
      recipe: Recipe;
      guesses: Guess[];
      selected: number;
      image: DishImage;
      localPhoto: string | null;
      savedId: string | null;
      /** True when the person chose the dish (Home wall, Explore), so "Not the right dish?" doesn't apply. */
      picked?: boolean;
      /** The bundled collection dish this recipe came from, so diet versions can be shown without the server. */
      bundledId?: string;
      /** The library cover and Related link for a snapshot that opens with its own recipe identity. */
      coverDishId?: string;
      /** The diet version it opened in on its own (from the person's diet in the tour or Settings), if any. */
      diet?: Diet;
      /** Opened from the Portion log: the version the entry recorded, so logging it again keeps that version. */
      loggedVersion?: string;
      /** The recipe as it was logged, so the logged version applies only while that recipe is showing. */
      loggedRecipe?: Recipe;
      /** Made with AI for a photo Recipeak didn't have, so the screen says so and asks the cook to check it. */
      ai?: boolean;
      /** The AI recipe whose second check didn't finish, so the screen says so only while that recipe is showing. */
      uncheckedRecipe?: Recipe;
      /** The person's own recipe (My Recipes): edited from its page, with no AI versions, estimate or library photo. */
      mine?: boolean;
      /** Stable identity for a personal cover, even after removal from Saved. */
      ownCoverId?: string;
      /** The servings it was planned for (meal planner), so it opens at them rather than the recipe's own yield. */
      servings?: number;
      /** When a tap on a timer's alert opened it, so the recipe page under Cooking Mode takes over its servings. */
      alert_at?: number;
    };

type AppState = {
  user: AppUser | null;
  ready: boolean;
  api: Api;
  /** The signed-in account's own saved recipes. */
  saved: SavedRecipes;
  /** The signed-in account's recipe ratings, or null when signed out. */
  ratings: Ratings | null;
  /** Dishes from the collection this account opened lately, or null when signed out. */
  recent: RecentlyViewed | null;
  /** Premium: keeps Saved with the account; the meal plan and shopping list on this phone. Null when signed out. */
  saved_sync: SavedSync | null;
  plan: MealPlanStore | null;
  shopping: ShoppingList | null;
  pantry: Pantry | null;
  /** The optional Portion log, on this phone for the signed-in account. Null when signed out. */
  log: PortionLogStore | null;
  recipe_requests: RecipeRequests;
  current: CurrentRecipe | null;
  set_current: (value: CurrentRecipe | null) => void;
};

const Context = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, set_user] = useState<AppUser | null>(null);
  const [ready, set_ready] = useState(false);
  const [current, update_current] = useState<CurrentRecipe | null>(null);
  const [recipe_requests] = useState(create_recipe_requests);
  const set_current = useCallback(
    (value: CurrentRecipe | null) => {
      recipe_requests.invalidate();
      update_current(value);
    },
    [recipe_requests],
  );
  useEffect(() => () => recipe_requests.invalidate(), [recipe_requests]);

  useEffect(
    () =>
      firebase.subscribe((next) => {
        set_user(next);
        set_ready(true);
      }),
    [],
  );

  const api = useMemo(
    // Without Firebase there is no signed-in account the server could accept, so the build is treated as not connected
    // (test mode may name a server on this computer).
    () => create_api({ baseUrl: firebaseConfigured ? process.env.EXPO_PUBLIC_API_BASE_URL : test_server_url, id_token: firebase.id_token }),
    [],
  );
  // Each account has its own Saved list, so a new list is opened whenever a different account signs in, and the
  // recipe the last account had open (with its Saved state) is closed.
  const uid = user?.uid ?? null;
  const [current_owner, set_current_owner] = useState(uid);
  if (current_owner !== uid) {
    set_current_owner(uid);
    set_current(null);
  }
  const saved = useMemo(
    () => (uid ? create_saved_recipes(AsyncStorage, uid, { photos: { keep_photo, remove_photo } }) : SIGNED_OUT_SAVED),
    [uid],
  );
  // Purchases belong to the signed-in account, so RevenueCat follows whoever is signed in.
  useEffect(() => {
    void (uid ? subscriptions.identify(uid) : subscriptions.reset());
  }, [uid]);
  const recent = useMemo(() => (uid ? create_recently_viewed(AsyncStorage, uid) : null), [uid]);
  const saved_sync = useMemo(() => (uid ? create_saved_sync({ api, saved, uid }) : null), [api, saved, uid]);
  const plan = useMemo(() => (uid ? create_meal_plan(AsyncStorage, uid) : null), [uid]);
  const shopping = useMemo(() => (uid ? create_shopping_list(AsyncStorage, uid) : null), [uid]);
  const pantry = useMemo(() => (uid ? create_pantry(AsyncStorage, uid) : null), [uid]);
  const log = useMemo(() => (uid ? create_portion_log(AsyncStorage, uid) : null), [uid]);
  const ratings = useMemo(() => (uid ? create_ratings(AsyncStorage, uid, (input) => api.rate_recipe(input, uid)) : null), [uid, api]);
  // Ratings made while offline are sent the next time the app opens with this account.
  useEffect(() => {
    void ratings?.send_pending();
  }, [ratings]);
  const value = useMemo(
    () => ({ user, ready, api, saved, ratings, recent, saved_sync, plan, shopping, pantry, log, current, set_current, recipe_requests }),
    [user, ready, api, saved, ratings, recent, saved_sync, plan, shopping, pantry, log, current, set_current, recipe_requests],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useApp(): AppState {
  const value = useContext(Context);
  if (!value) throw new Error("useApp must be used inside AppProvider");
  return value;
}
