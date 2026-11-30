// A saved recipe's card, on Saved and on Home's "Recently saved", with its own cover photo (see savedCover.ts).
// On Saved it also has a small folder button in its top corner, the visible way to "Move to folder" (holding the card
// does the same). It sits beside the card, not inside it, so tapping it never opens the recipe and screen readers
// reach it as its own button.
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useApp } from "../AppContext";
import { total_minutes } from "../recipes/search";
import type { SavedRecipe } from "../recipes/types";
import { PhotoCard } from "../ui/PhotoCard";
import { saved_as_current, saved_cover } from "./savedCover";

export function SavedCard({
  item,
  width,
  height,
  on_long_press,
  folders_locked = false,
}: {
  item: SavedRecipe;
  width: number;
  height: number;
  /** Saved: opens "Move to folder", from the folder button or by holding the card. */
  on_long_press?: () => void;
  /** Folders are part of Premium and this account doesn't have it: the button says so (it opens the paywall). */
  folders_locked?: boolean;
}) {
  const { api, set_current } = useApp();
  const cover = saved_cover(item, (path) => api.image_uri(path));
  const card = (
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
      onPress={() => {
        void saved_as_current(item).then((current) => {
          set_current(current);
          router.push("/recipe");
        });
      }}
    />
  );
  if (!on_long_press) return card;
  const title = item.recipe.title;
  return (
    <View style={{ width, height }}>
      {card}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.folder ? `Move ${title} from ${item.folder} to another folder` : `Move ${title} to a folder`}
        accessibilityHint={folders_locked ? "Folders are part of Premium" : undefined}
        onPress={on_long_press}
        hitSlop={6}
        style={({ pressed }) => [styles.folder, pressed && { opacity: 0.7 }]}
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
