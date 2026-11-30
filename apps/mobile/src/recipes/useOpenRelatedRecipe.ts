import { router } from "expo-router";
import { useRef } from "react";
import { useApp, type CurrentRecipe } from "../AppContext";
import { useCamera } from "../camera/CameraProvider";
import { automatic_diet, diets_for_kind } from "../onboarding/onboarding";
import { useOnboarding } from "../onboarding/OnboardingProvider";
import { bundled_photo_uri, bundled_recipe, bundled_version } from "./bundled";
import type { CollectionDish } from "./collectionPhotos";
import { NO_IMAGE } from "./types";

export function useOpenRelatedRecipe(before_open: () => void) {
  const { set_current, recipe_requests } = useApp();
  const { photosLeft } = useCamera();
  const diets = useOnboarding().values.diets;
  const opening = useRef(false);
  return async (dish: CollectionDish) => {
    if (opening.current) return;
    opening.current = true;
    const active = recipe_requests.capture();
    try {
      const regular = bundled_recipe(dish);
      if (!regular) return;
      const diet = photosLeft === null ? automatic_diet(diets_for_kind(diets, dish.kind)) : null;
      const version = diet ? bundled_version(dish.id, diet) : null;
      const photo = await bundled_photo_uri(dish);
      // Prepare before pushing, so a late photo load cannot overwrite the recipe after Back.
      if (!active()) return;
      const next: CurrentRecipe = {
        status: "ready",
        kind: dish.kind,
        recipe: version && !version.already ? version.recipe : regular,
        guesses: [{ name: dish.name, confidence: "high", image: NO_IMAGE }],
        selected: 0,
        image: NO_IMAGE,
        localPhoto: photo,
        savedId: null,
        picked: true,
        bundledId: dish.id,
        ...(version && !version.already && diet ? { diet } : {}),
      };
      before_open();
      set_current(next);
      router.push("/recipe");
    } finally {
      opening.current = false;
    }
  };
}
