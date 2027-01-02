import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { Pressable, Text, View } from "react-native";
import { pressed_style } from "./pressed";
import { shape } from "./shape";
import { useTheme } from "./theme";

/**
 * An icon button with its word ("Share", "Log it", "Plan"): neutral (never the accent), at least 44 by 44, and read out
 * by the same words. In a header the word is under the icon; in the recipe page's action row each is a soft rounded tile
 * with the word beside it.
 */
export function IconAction({
  icon,
  word,
  accessibility_label,
  hint,
  on_press,
  disabled = false,
  busy = false,
  stretch = false,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  /** The short word shown with the icon. */
  word: string;
  /** What a screen reader says; starts with the visible word. Defaults to the word. */
  accessibility_label?: string;
  hint?: string;
  on_press: () => void;
  disabled?: boolean;
  busy?: boolean;
  /** A tile that takes an equal share of its row (the recipe page's action row). */
  stretch?: boolean;
}) {
  const { colors, type } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibility_label ?? word}
      accessibilityHint={hint}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={on_press}
      hitSlop={4}
      style={({ pressed }) => [
        {
          minWidth: 44,
          minHeight: 44,
          paddingHorizontal: 4,
          paddingVertical: 4,
          alignItems: "center",
          justifyContent: "center",
          opacity: disabled ? 0.5 : 1,
        },
        stretch && { flex: 1, minHeight: 48, borderRadius: shape.control, backgroundColor: colors.surface },
        pressed_style(pressed),
      ]}
    >
      <View accessible={false} style={stretch ? { flexDirection: "row", alignItems: "center", gap: 8 } : { alignItems: "center", gap: 2 }}>
        <Ionicons name={icon} size={stretch ? 20 : 22} color={colors.text} accessible={false} />
        <Text
          style={[type.muted, { color: colors.text, textAlign: "center" }, stretch ? { fontWeight: "600" } : { fontSize: 12 }]}
          accessible={false}
        >
          {word}
        </Text>
      </View>
    </Pressable>
  );
}
