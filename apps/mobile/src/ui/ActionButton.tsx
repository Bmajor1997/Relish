import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from "react-native";
import { pressed_style } from "./pressed";
import { shape } from "./shape";
import { useThemedStyles, type Palette } from "./theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

/**
 * A button whose look says how much it matters: "primary" is the one filled (accent) action of a screen, "secondary" is
 * outlined, and "control" is a small tool with an icon and a word. Rounded rectangles, never pills (shape.ts).
 */
export function ActionButton({
  label,
  accessibility_label = label,
  hint,
  icon,
  icon_after = false,
  variant = "primary",
  disabled = false,
  max_text = 1.5,
  on_press,
  style,
}: {
  /** The words on the button. */
  label: string;
  /** What a screen reader says, when it should say more. Keep the visible words in it, for voice control. */
  accessibility_label?: string;
  hint?: string;
  icon?: IconName;
  /** After the words, for what leads on ("Next ›"). */
  icon_after?: boolean;
  variant?: "primary" | "secondary" | "control";
  disabled?: boolean;
  /** How far the words grow with the phone's text size, where two buttons share a row. */
  max_text?: number;
  on_press: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useThemedStyles(create_styles);
  const text = variant === "primary" ? styles.onAccent : styles.onPage;
  const mark = icon && <Ionicons name={icon} size={20} color={text?.color} accessible={false} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibility_label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={on_press}
      style={({ pressed }) => [styles.button, styles[variant], style, disabled && { opacity: 0.45 }, pressed_style(pressed)]}
    >
      {!icon_after && mark}
      <Text style={[variant === "control" ? styles.small : styles.label, text]} maxFontSizeMultiplier={max_text}>
        {label}
      </Text>
      {icon_after && mark}
    </Pressable>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
    primary: { minHeight: 52, paddingHorizontal: 16, paddingVertical: 8, borderRadius: shape.action, backgroundColor: colors.accent },
    secondary: {
      minHeight: 52,
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: shape.action,
      borderWidth: 1,
      borderColor: colors.control,
    },
    control: {
      minHeight: 48,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: shape.control,
      backgroundColor: colors.surface,
    },
    label: { fontSize: 18, fontWeight: "700", flexShrink: 1, textAlign: "center" },
    small: { fontSize: 14, fontWeight: "600" },
    onAccent: { color: colors.accentText },
    onPage: { color: colors.text },
  });
