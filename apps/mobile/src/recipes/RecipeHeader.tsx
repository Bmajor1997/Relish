// The recipe page's top bar once the photo has scrolled away: a solid bar in the page's own colour, with a hairline at
// its bottom, holding the close button, the recipe's title on one line and the share button. Over the photo, the round
// floating buttons are used instead (recipe.tsx). It fades in; with Reduce motion on it simply switches.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { pressed_style } from "../ui/pressed";
import { useTheme, useThemedStyles, type Palette } from "../ui/theme";

export const RECIPE_HEADER_HEIGHT = 56;
export const HEADER_FADE_MS = 160;

/** Whether the solid bar shows: once the photo's bottom edge has gone under the bar. */
export function header_shown(scrolled: number, cover_height: number, top_space: number): boolean {
  return scrolled >= cover_height - top_space - RECIPE_HEADER_HEIGHT;
}

export function RecipeHeader({
  shown,
  title,
  top,
  on_close,
  on_share,
}: {
  shown: boolean;
  title: string;
  /** Space above the bar (Android's status bar). */
  top: number;
  on_close: () => void;
  on_share?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const reduced = useReducedMotion();
  const opacity = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    const target = shown ? 1 : 0;
    if (reduced) opacity.set(target);
    else opacity.set(withTiming(target, { duration: HEADER_FADE_MS }));
  }, [shown, reduced, opacity]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Animated.View
      testID="recipe-header"
      pointerEvents={shown ? "box-none" : "none"}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
      style={[styles.bar, { top }, fade]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close recipe"
        onPress={on_close}
        style={({ pressed }) => [styles.button, pressed_style(pressed)]}
      >
        <Ionicons name="chevron-down" size={24} color={colors.text} accessible={false} />
      </Pressable>
      <Text style={styles.title} numberOfLines={1} accessibilityRole="header" testID="recipe-header-title">
        {title}
      </Text>
      {on_share ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Share recipe"
          onPress={on_share}
          style={({ pressed }) => [styles.button, pressed_style(pressed)]}
        >
          <Ionicons name="share-outline" size={22} color={colors.text} accessible={false} />
        </Pressable>
      ) : (
        <View style={styles.button} />
      )}
    </Animated.View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    bar: {
      position: "absolute",
      left: 0,
      right: 0,
      height: RECIPE_HEADER_HEIGHT,
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      backgroundColor: colors.background,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    button: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    title: { flex: 1, color: colors.text, fontSize: 16, lineHeight: 22, fontWeight: "700", textAlign: "center" },
  });
