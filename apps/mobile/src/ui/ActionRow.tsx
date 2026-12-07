// A compact tappable row: an icon, a bold title, one short line under it, and an arrow (or a spinner while busy).
// Used for secondary actions that would otherwise be another full-width button: "Read a recipe card", "Add from a
// photo" in the Pantry, and the Pantry's "recipes you can make" summary. Primary actions stay Buttons.
import Ionicons from "@expo/vector-icons/Ionicons";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme, useThemedStyles, type Palette } from "./theme";

export function ActionRow({
  icon,
  title,
  detail,
  onPress,
  busy = false,
  hint,
}: {
  /** An Ionicons name. */
  icon: string;
  title: string;
  detail?: string;
  onPress: () => void;
  busy?: boolean;
  hint?: string;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail ? `${title}. ${detail}` : title}
      accessibilityHint={hint}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
    >
      <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={20} color={colors.accentInk} accessible={false} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        {!!detail && (
          <Text style={type.muted} numberOfLines={2}>
            {detail}
          </Text>
        )}
      </View>
      {busy ? (
        <ActivityIndicator color={colors.accentInk} accessible={false} />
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
      marginTop: 10,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 14,
      backgroundColor: colors.surface,
    },
    title: { color: colors.text, fontSize: 16, fontWeight: "700" },
  });
