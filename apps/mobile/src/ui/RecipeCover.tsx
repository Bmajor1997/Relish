import Ionicons from "@expo/vector-icons/Ionicons";
import { useState, type ReactNode } from "react";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { Image, View, type ImageSourcePropType } from "react-native";
import { is_everyday_drink } from "../recipes/everydayDrinks";
import type { Kind } from "../recipes/types";
import { WaterGlassIcon } from "./icons";
import { useTheme, type Palette } from "./theme";

/** Stable across sessions; colors are semantic theme tokens, never persisted color values. */
export function cover_color(id: string, colors: Palette): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  // Neutral tones only (palette.ts keeps the accent for the primary button and selected states).
  return [colors.raised, colors.surface, colors.raised][hash % 3];
}
/**
 * A recipe's cover: its photo, or (with none) a plain tile with the meal or drink icon (a plain glass
 * for iced tea, lemonade and the other everyday drinks). The cover never prints the
 * title: each card shows it once, under the cover (G2), so a recipe without a photo doesn't show its name twice.
 * Someone's own recipe passes its journal (OwnRecipeCover) as `fallback`, shown instead of the icon.
 */
export function RecipeCover({
  id,
  title,
  kind,
  uri,
  source,
  width,
  height = 120,
  fade_in = false,
  fallback,
}: {
  id: string;
  /** Shown by the card, under the cover, never on it. */
  title: string;
  kind: Kind;
  uri?: string | null;
  source?: ImageSourcePropType | null;
  width?: number;
  height?: number;
  fade_in?: boolean;
  /** Shown instead of the icon when there is no photo, or it can't be loaded. */
  fallback?: ReactNode;
}) {
  const { colors } = useTheme();
  const [failed, set_failed] = useState(false);
  const reduced = useReducedMotion();
  const opacity = useSharedValue(fade_in && !reduced ? 0 : 1);
  const image_style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const photo = (
    <Image
      source={source ?? { uri: uri! }}
      style={{ width: "100%", height }}
      resizeMode="cover"
      onLoadStart={() => {
        if (fade_in && !reduced) opacity.set(0);
      }}
      onLoad={() => {
        if (fade_in) opacity.set(reduced ? 1 : withTiming(1, { duration: 180 }));
      }}
      onError={() => set_failed(true)}
      accessible={false}
    />
  );
  return (
    <View
      accessible={false}
      style={{
        width,
        minHeight: height,
        ...(fade_in ? { height } : {}),
        borderRadius: 16,
        overflow: "hidden",
        backgroundColor: cover_color(id, colors),
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      {(source || uri) && !failed ? (
        fade_in ? (
          <Animated.View style={[{ width: "100%", height }, image_style]}>{photo}</Animated.View>
        ) : (
          photo
        )
      ) : (
        (fallback ?? (
          <View testID="recipe-cover-icon" style={{ padding: 12, alignItems: "center" }}>
            {kind === "cocktail" && is_everyday_drink(title) ? (
              <WaterGlassIcon size={28} color={colors.muted} />
            ) : (
              <Ionicons
                name={kind === "cocktail" ? "wine-outline" : "restaurant-outline"}
                size={28}
                color={colors.muted}
                accessible={false}
              />
            )}
          </View>
        ))
      )}
    </View>
  );
}
