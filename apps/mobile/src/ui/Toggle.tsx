import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { pressed_style } from "./pressed";
import { useTheme, useThemedStyles, type Palette } from "./theme";

/**
 * A row that turns something on or off. Drawn here because Android's own switch has no outline, so its off track melts
 * into a dark page. Off: an outlined track with a small dot on the left. On: a filled track with a tick on the right.
 * Disabled: dimmed. Focused (keyboard): a ring around the track. None of them is told by colour alone.
 */
export function Toggle({
  label,
  value,
  on_change,
  hint,
  disabled = false,
}: {
  label: string;
  value: boolean;
  on_change: (value: boolean) => void;
  hint?: string;
  disabled?: boolean;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [focused, set_focused] = useState(false);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => on_change(!value)}
      onFocus={() => set_focused(true)}
      onBlur={() => set_focused(false)}
      style={({ pressed }) => [styles.row, disabled && { opacity: 0.45 }, pressed_style(pressed)]}
    >
      <Text style={[type.body, { flex: 1 }]}>{label}</Text>
      <View style={[styles.ring, focused && { borderColor: colors.text }]} testID="toggle-ring">
        <View style={[styles.track, value && styles.trackOn]} testID="toggle-track">
          <View style={[styles.dot, value && styles.dotOn]}>
            {value && <Ionicons name="checkmark" size={16} color={colors.accentInk} accessible={false} />}
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12 },
    ring: { padding: 2, borderRadius: 20, borderWidth: 2, borderColor: colors.transparent },
    track: {
      width: 52,
      height: 32,
      borderRadius: 16,
      borderWidth: 2,
      // At least 3:1 against the page and the sheet in both themes (tests/toggle.component.test.ts).
      borderColor: colors.muted,
      backgroundColor: colors.raised,
      justifyContent: "center",
      alignItems: "flex-start",
      paddingHorizontal: 4,
    },
    trackOn: { borderColor: colors.accentInk, backgroundColor: colors.accentInk, alignItems: "flex-end", paddingHorizontal: 2 },
    dot: { width: 16, height: 16, borderRadius: 8, backgroundColor: colors.muted, alignItems: "center", justifyContent: "center" },
    dotOn: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.background },
  });
