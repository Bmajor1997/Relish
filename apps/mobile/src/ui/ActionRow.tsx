// A compact tappable row: an icon, a bold title, one short line under it, and an arrow (or a spinner while busy).
// Used for secondary actions that would otherwise be another full-width button: "Read a recipe card", "Add from a
// photo" in the Pantry, and the Pantry's "recipes you can make" summary. Primary actions stay Buttons. `grouped` rows
// stack inside one card (Home's "Your kitchen"), which draws the background and the dividers between them.
import type { ComponentRef, Ref } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme, useThemedStyles, type Palette } from "./theme";
import { pressed_style } from "./pressed";

export function ActionRow({
  icon,
  button_ref,
  title,
  detail,
  onPress,
  busy = false,
  hint,
  label,
  grouped = false,
  pending = false,
  disabled = false,
}: {
  button_ref?: Ref<ComponentRef<typeof Pressable>>;
  /** An Ionicons name. */
  icon: string;
  title: string;
  detail?: string;
  onPress: () => void;
  busy?: boolean;
  hint?: string;
  /** What screen readers say, when it should differ from the title and detail as written. */
  label?: string;
  /** Inside a card with other rows: no background, corners or gap of its own, and the detail wraps in full. */
  grouped?: boolean;
  /** The detail is still loading: a quiet placeholder line shows in its place (no spinner, nothing read aloud). */
  pending?: boolean;
  /** Not tappable for now (another action is still running); unlike `busy`, no spinner. */
  disabled?: boolean;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <Pressable
      ref={button_ref}
      accessibilityRole="button"
      accessibilityLabel={label ?? (detail ? `${title}. ${detail}` : title)}
      accessibilityHint={hint}
      accessibilityState={{ busy, disabled: busy || disabled }}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, grouped && styles.grouped, pressed_style(pressed), disabled && { opacity: 0.5 }]}
    >
      <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={20} color={colors.text} accessible={false} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        {pending && !detail ? (
          <View style={styles.placeholder} accessible={false} />
        ) : (
          !!detail && (
            <Text style={type.muted} numberOfLines={grouped ? undefined : 2}>
              {detail}
            </Text>
          )
        )}
      </View>
      {busy ? (
        <ActivityIndicator color={colors.muted} accessible={false} />
      ) : (
        <Ionicons name="chevron-forward" size={18} color={colors.muted} accessible={false} />
      )}
    </Pressable>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 56,
      marginTop: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 14,
      backgroundColor: colors.surface,
    },
    grouped: { marginTop: 0, borderRadius: 0, backgroundColor: "transparent" },
    title: { color: colors.text, fontSize: 16, fontWeight: "700" },
    // About the height of one muted line, so the row doesn't jump when the status arrives.
    placeholder: { width: 110, height: 10, marginVertical: 4, borderRadius: 5, backgroundColor: colors.raised },
  });
