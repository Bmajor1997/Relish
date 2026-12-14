import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { Image, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import Svg, { Circle } from "react-native-svg";
import type { Kind } from "../recipes/types";
import { fonts, useTheme, type Palette } from "./theme";

/** Stable across sessions; colors are semantic theme tokens, never persisted color values. */
export function cover_color(id: string, colors: Palette): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  // Neutral tones only (palette.ts keeps the accent for the primary button and selected states).
  return [colors.raised, colors.surface, colors.raised][hash % 3];
}
/**
 * A recipe's cover: its photo, or (with none) a designed tile: a plate drawn from above with the title's first letter and
 * a small meal or drink icon. The cover never prints the whole title: each card shows it once, under the cover (G2).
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
}) {
  const { colors } = useTheme();
  const [failed, set_failed] = useState(false);
  // The first letter or digit of the title, for the cover's center (never the whole title: the card prints that).
  const initial = /[\p{L}\p{N}]/u.exec(title ?? "")?.[0]?.toUpperCase() ?? "";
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
        // No photo: a designed cover, not a bare icon. A plate (or glass rim) seen from above, the title's first letter
        // in the serif display face at its center, and the meal or drink icon small in the corner. Neutral tones only.
        <View testID="recipe-cover-icon" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
          <Svg width="100%" height="100%" viewBox="0 0 200 120" preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
            <Circle cx={100} cy={60} r={52} stroke={colors.border} strokeWidth={10} fill="none" />
            <Circle cx={100} cy={60} r={34} stroke={colors.border} strokeWidth={2} fill="none" />
            <Circle cx={176} cy={8} r={30} stroke={colors.border} strokeWidth={6} fill="none" />
          </Svg>
          {initial ? (
            <Text style={{ fontFamily: fonts.display, fontSize: 32, lineHeight: 40, color: colors.muted }} accessible={false}>
              {initial}
            </Text>
          ) : null}
          <Ionicons
            name={kind === "cocktail" ? "wine-outline" : "restaurant-outline"}
            size={initial ? 16 : 28}
            color={colors.muted}
            accessible={false}
            style={initial ? { position: "absolute", right: 12, bottom: 12 } : undefined}
          />
        </View>
      )}
    </View>
  );
}
