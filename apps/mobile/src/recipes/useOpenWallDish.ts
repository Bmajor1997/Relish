import { router } from "expo-router";
import { useCallback, useRef } from "react";
import { useApp } from "../AppContext";
import { useCamera } from "../camera/CameraProvider";
import { ApiError } from "../api/client";
import { automatic_diet, diets_for_kind } from "../onboarding/onboarding";
import { useOnboarding } from "../onboarding/OnboardingProvider";
import { bundled_photo_uri, find_bundled_dish } from "./bundled";
import { card_label, opening_recipe } from "./cardLabel";
import type { CollectionDish } from "./collectionPhotos";
import { type Diet, NO_IMAGE, type Kind } from "./types";

/**
 * The diet a bundled dish of this kind opens in on its own: vegetarian or vegan for a Premium member who chose it,
 * otherwise none. Vegetarian and vegan versions are Premium, so everyone else sees the standard recipe and its
 * "Make it…" options. Cards use this too, so their label matches the recipe that opens.
 */
export function useOpeningDiet(): (kind: Kind) => Diet | null {
  const diets = useOnboarding().values.diets;
  // null means a subscriber (unlimited photos).
  const subscriber = useCamera().photosLeft === null;
  return useCallback((kind: Kind) => (subscriber ? automatic_diet(diets_for_kind(diets, kind)) : null), [diets, subscriber]);
}

/**
 * Opens the recipe for a dish tapped on the Home photo wall or in Explore. It works like taking a photo: the recipe
 * screen slides up and shows the recipe. Dishes in the bundled collection open instantly with their own photo;
 * anything else is fetched from the server. It never uses a free photo.
 *
 * Only the latest open may publish: a later tap, Back, or a change of account makes an earlier open's late photo or
 * server reply do nothing, so the recipe on screen is always the one chosen last.
 */
export function useOpenWallDish() {
  const { api, set_current, recipe_requests } = useApp();
  const opening_diet = useOpeningDiet();
  // The latest open's guard. While it is still active, the recipe screen is already showing for it, so a second quick
  // tap replaces the recipe there instead of pushing the screen again.
  const latest = useRef<(() => boolean) | null>(null);
  return useCallback(
    async (dish: { name: string; kind: Kind }) => {
      const bundled = find_bundled_dish(dish.kind, dish.name);
      const showing = latest.current?.() ?? false;
      // set_current ends any earlier request; this open owns the recipe flow from here.
      set_current({ status: "loading", photo: bundled?.source });
      const active = recipe_requests.capture();
      latest.current = active;
      if (!showing) router.push("/recipe");
      // A subscriber who eats vegetarian or vegan sees that version straight away: it is built in, so it costs nothing.
      // When the dish already fits, the regular recipe opens as it is.
      const opened = bundled ? opening_recipe(bundled, opening_diet(dish.kind)) : null;
      if (bundled && opened) {
        const { recipe, diet } = opened;
        const photo = await bundled_photo_uri(bundled);
        if (!active()) return;
        set_current({
          status: "ready",
          kind: dish.kind,
          recipe,
          guesses: [{ name: bundled.name, confidence: "high", image: NO_IMAGE }],
          selected: 0,
          image: NO_IMAGE,
          localPhoto: photo,
          savedId: null,
          picked: true,
          bundledId: bundled.id,
          ...(diet ? { diet } : {}),
        });
        return;
      }
      try {
        const { recipe: fetched, image } = await api.featured_recipe(dish.name, dish.kind);
        if (!active()) return;
        set_current({
          status: "ready",
          kind: dish.kind,
          recipe: fetched,
          guesses: [{ name: dish.name, confidence: "high", image }],
          selected: 0,
          image,
          localPhoto: null,
          savedId: null,
          picked: true,
          // Not in the bundled collection, so the server wrote it with AI.
          ai: true,
        });
      } catch (error) {
        if (!active()) return;
        set_current({
          status: "problem",
          source: "wall",
          message: error instanceof ApiError ? error.message : "That recipe couldn't be loaded. Please try again.",
        });
      }
    },
    [api, set_current, opening_diet, recipe_requests],
  );
}

/** A card's label in Home and Explore ("Plant-packed" or null), for the recipe that card opens for this person. */
export function useCardLabel(): (dish: CollectionDish) => string | null {
  const opening_diet = useOpeningDiet();
  return useCallback((dish: CollectionDish) => card_label(dish, opening_diet(dish.kind)), [opening_diet]);
}
