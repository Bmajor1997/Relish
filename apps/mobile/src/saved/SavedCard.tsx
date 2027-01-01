import { useRecipeOpenGuard } from "../recipes/useRecipeOpenGuard";
// A saved recipe's card, on Saved and on Home's "Recently saved", with its own cover photo (see savedCover.ts).
// On Saved, holding a card moves it to a folder (screen readers have it as a named action), and "Select recipes" in the
// menu turns every card into a checkbox, to move several at once.
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useApp } from "../AppContext";
import { total_minutes } from "../recipes/search";
import type { SavedRecipe } from "../recipes/types";
import { recipe_calories } from "../health/cardCalories";
import { PhotoCard } from "../ui/PhotoCard";
import { OwnRecipeCover } from "./OwnRecipeCover";
import { saved_as_current, saved_cover } from "./savedCover";
import { card_badges, recipe_badges } from "../health/badges";
import { health_facts } from "../health/facts";
import { GRID_CARD_BADGE_LIMIT } from "../health/rules";
import { useHealthSettings } from "../health/useHealth";

export function SavedCard({
  item,
  width,
  height,
  on_long_press,
  checked,
  on_check,
  badge_limit = GRID_CARD_BADGE_LIMIT,
}: {
  /** At most this many badges: two in Saved's grid, one in Home's row (health/rules.ts). */
  badge_limit?: number;
  item: SavedRecipe;
  width: number;
  height: number;
  /** Saved: opens "Move to folder", by holding the card. */
  on_long_press?: () => void;
  /** While choosing several recipes: whether this one is chosen, and what tapping it does instead of opening it. */
  checked?: boolean;
  on_check?: () => void;
}) {
  const { api, set_current, recipe_requests } = useApp();
  const { claim, release } = useRecipeOpenGuard(recipe_requests);
  const cover = saved_cover(item, (path) => api.image_uri(path));
  const { goals, show_calories } = useHealthSettings();
  const badges = card_badges(recipe_badges(health_facts(item.recipe, item.kind), show_calories), goals, badge_limit);
  const choosing = on_check !== undefined;
  const open = () => {
    if (!claim()) return;
    const active = recipe_requests?.begin();
    void saved_as_current(item)
      .then((current) => {
        if (active && !active()) return;
        set_current(current);
        router.push("/recipe");
      })
      .catch(release);
  };
  // One card style everywhere: someone's own recipe without a photo shows the app's art filling the card, with the
  // same words over it (its title once).
  return (
    <PhotoCard
      title={item.recipe.title}
      kind={item.kind}
      minutes={total_minutes(item)}
      // Someone's own recipe may leave its times blank: the card then says nothing, rather than "No cooking".
      time={item.mine && total_minutes(item) <= 0 ? "" : undefined}
      photoUri={cover.uri}
      photoSource={cover.source}
      fallbackUri={cover.fallback_uri}
      render_fallback={
        item.mine ? (card_height) => <OwnRecipeCover title={item.recipe.title} width={width} height={card_height} /> : undefined
      }
      cover_id={item.id}
      width={width}
      height={height}
      onLongPress={choosing ? undefined : on_long_press}
      longPressLabel="Move to folder"
      longPressHint={
        on_long_press && !choosing
          ? item.folder
            ? `In ${item.folder}. Hold to move it to another folder`
            : "Hold to move it to a folder"
          : undefined
      }
      onPress={on_check ?? open}
      checked={choosing ? !!checked : undefined}
      badges={badges}
      details={show_calories ? recipe_calories(item.recipe, item.kind) : []}
    >
      {choosing && (
        <View style={styles.tick} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
          <Ionicons name={checked ? "checkmark-circle" : "ellipse-outline"} size={30} color="#FFFFFF" accessible={false} />
        </View>
      )}
    </PhotoCard>
  );
}

const styles = StyleSheet.create({
  tick: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(0,0,0,0.72)",
    alignItems: "center",
    justifyContent: "center",
  },
});
