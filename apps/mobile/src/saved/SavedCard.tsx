import { useRecipeOpenGuard } from "../recipes/useRecipeOpenGuard";
// A saved recipe's card, on Saved and on Home's "Recently saved", with its own cover photo (see savedCover.ts).
// On Saved it also has a small folder button in its top corner, the visible way to "Move to folder" (holding the card
// does the same). It sits beside the card, not inside it, so tapping it never opens the recipe and screen readers
// reach it as its own button.
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../ui/theme";
import { pressed_style } from "../ui/pressed";
import { useApp } from "../AppContext";
import { total_minutes } from "../recipes/search";
import type { SavedRecipe } from "../recipes/types";
import { RecipeCover } from "../ui/RecipeCover";
import { PhotoCard } from "../ui/PhotoCard";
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
  folders_locked = false,
  kitchen = false,
  badge_limit = GRID_CARD_BADGE_LIMIT,
}: {
  /** At most this many badges: two in Saved's grid, one in Home's row (health/rules.ts). */
  badge_limit?: number;
  kitchen?: boolean;
  item: SavedRecipe;
  width: number;
  height: number;
  /** Saved: opens "Move to folder", from the folder button or by holding the card. */
  on_long_press?: () => void;
  /** Folders are part of Premium and this account doesn't have it: the button says so (it opens the paywall). */
  folders_locked?: boolean;
}) {
  const { api, set_current, recipe_requests } = useApp();
  const { colors, type } = useTheme();
  const { claim, release } = useRecipeOpenGuard(recipe_requests);
  const cover = saved_cover(item, (path) => api.image_uri(path));
  const { goals, show_calories } = useHealthSettings();
  const badges = card_badges(recipe_badges(health_facts(item.recipe, item.kind), show_calories), goals, badge_limit);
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
  const card =
    kitchen && item.mine && !cover.uri && !cover.source ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.recipe.title}`}
        accessibilityHint={on_long_press ? "Hold to move to a folder" : undefined}
        accessibilityActions={on_long_press ? [{ name: "longpress", label: "Move to folder" }] : undefined}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "longpress") on_long_press?.();
        }}
        onPress={open}
        onLongPress={on_long_press}
        style={({ pressed }) => [
          { width, minHeight: height, borderRadius: 16, overflow: "hidden", backgroundColor: colors.surface },
          pressed_style(pressed),
        ]}
      >
        {/* The icon on the cover and the title once, under it, as on the other cards (G2). */}
        <RecipeCover id={item.id} title={item.recipe.title} kind={item.kind} width={width} height={Math.round(height * 0.6)} />
        <Text testID="own-cover-title" style={[type.body, { fontWeight: "600", padding: 12 }]}>
          {item.recipe.title}
        </Text>
      </Pressable>
    ) : (
      <PhotoCard
        title={item.recipe.title}
        kind={item.kind}
        minutes={total_minutes(item)}
        photoUri={cover.uri}
        photoSource={cover.source}
        fallbackUri={cover.fallback_uri}
        width={width}
        height={height}
        onLongPress={on_long_press}
        longPressHint={
          on_long_press ? (item.folder ? `In ${item.folder}. Hold to move it to another folder` : "Hold to move it to a folder") : undefined
        }
        onPress={open}
        badges={badges}
      />
    );
  if (!on_long_press) return card;
  const title = item.recipe.title;
  return (
    <View style={{ width, minHeight: height }}>
      {card}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.folder ? `Move ${title} from ${item.folder} to another folder` : `Move ${title} to a folder`}
        accessibilityHint={folders_locked ? "Folders are part of Premium" : undefined}
        onPress={on_long_press}
        hitSlop={6}
        style={({ pressed }) => [styles.folder, pressed_style(pressed)]}
      >
        <Ionicons name={item.folder ? "folder" : "folder-outline"} size={18} color="#FFFFFF" accessible={false} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  // 38 points plus 6 of hit slop on each side: a 50-point touch target that stays small on the photo.
  folder: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
});
