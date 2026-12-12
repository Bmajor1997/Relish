// A rounded photo card with the title written over the picture, in the style of CREME's cocktail cards.
// Without a photo, it shows the app's drink-and-plate art on a warm colour instead. A card with a badge
// ("Healthy choice", "Alcohol-free") keeps its size and gives the badge its own strip under the photo, so nothing
// covers the food, the title or the time. Badges are the same outlined words used everywhere (health/HealthBadges).
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { compact_recipe_title } from "../recipes/compactRecipeTitle";
import { format_minutes } from "../recipes/format";
import type { Kind } from "../recipes/types";
import { RecipeCover } from "./RecipeCover";
import type { Badge } from "../health/badges";
import { CardBadges, spoken_badges } from "../health/HealthBadges";
import { fonts, useTheme } from "./theme";
import { pressed_style } from "./pressed";

export function PhotoCard({
  title,
  kind,
  minutes,
  photoUri,
  photoSource,
  fallbackUri = null,
  width,
  height,
  onPress,
  onLongPress,
  longPressHint,
  badges = [],
}: {
  title: string;
  kind: Kind;
  minutes: number;
  photoUri: string | null;
  /** A photo bundled with the app, used instead of photoUri. */
  photoSource?: number | null;
  /** Tried when photoUri can't be shown (a kept copy that's gone), before the app's art. */
  fallbackUri?: string | null;
  width: number;
  height: number;
  onPress: () => void;
  /** A second action (Saved: move to a folder), also offered to screen readers as a named action. */
  onLongPress?: () => void;
  longPressHint?: string;
  /** Badges shown in a strip under the photo and said once by screen readers after "Meal" (already limited). */
  badges?: readonly Badge[];
}) {
  const { colors } = useTheme();
  const display = compact_recipe_title(title);
  // Said by screen readers only: the photo already shows whether it is a meal or a drink (Ben, 2026-11-20).
  const kind_word = kind === "cocktail" ? "Drink" : "Meal";
  const label = badges.length > 0;
  // Addresses that failed to load, so a missing photo falls back instead of leaving an empty card.
  const [failed, set_failed] = useState<string[]>([]);
  // The photo's own height: the whole card, or less when a label strip sits under it. Bundled photos need an exact
  // size on Android, or they are sized from the picture itself.
  const [photo_height, set_photo_height] = useState(height);
  const uri = [photoUri, fallbackUri].find((u): u is string => !!u && !failed.includes(u)) ?? null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${kind_word}${spoken_badges(badges)}. ${format_minutes(minutes)}.`}
      accessibilityHint={longPressHint}
      accessibilityActions={onLongPress ? [{ name: "longpress", label: longPressHint ?? "More" }] : undefined}
      onAccessibilityAction={onLongPress ? (e) => e.nativeEvent.actionName === "longpress" && onLongPress() : undefined}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.card, { width, height, backgroundColor: colors.surface }, pressed_style(pressed)]}
    >
      <View style={[styles.photo, { backgroundColor: colors.surface }]} onLayout={(e) => set_photo_height(e.nativeEvent.layout.height)}>
        {photoSource ? (
          <Image
            source={photoSource}
            style={[StyleSheet.absoluteFill, { width, height: label ? photo_height : height }]}
            resizeMode="cover"
          />
        ) : uri ? (
          <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => set_failed((list) => [...list, uri])} />
        ) : (
          <View style={styles.fallback}>
            <RecipeCover id={title} title={title} kind={kind} width={width} height={height} />
          </View>
        )}
        <LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.82)"]} locations={[0.35, 1]} style={StyleSheet.absoluteFill} />
        <View style={styles.footer}>
          <Text style={styles.title} numberOfLines={2}>
            {display.name}
          </Text>
          {display.detail && (
            <Text style={styles.meta} numberOfLines={1}>
              {display.detail}
            </Text>
          )}
          <Text style={styles.meta}>{format_minutes(minutes)}</Text>
        </View>
      </View>
      {label && (
        <View style={styles.strip}>
          <CardBadges badges={badges} />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 20, overflow: "hidden" },
  photo: { flex: 1, overflow: "hidden" },
  strip: { paddingHorizontal: 12, paddingVertical: 8 },
  fallback: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 32 },
  footer: { position: "absolute", left: 12, right: 12, bottom: 12 },
  title: { color: "#FFFFFF", fontSize: 16, lineHeight: 20, fontFamily: fonts.display },
  meta: { color: "#D4D4D8", fontSize: 12, marginTop: 2 },
});
