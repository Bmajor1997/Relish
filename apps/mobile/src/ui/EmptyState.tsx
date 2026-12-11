// A finished-looking empty screen: a quiet icon in a soft circle, a heading, one helpful line, then any actions.
// The icon is decorative; screen readers hear the heading and the line.
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme, useThemedStyles, type Palette } from "./theme";

export function EmptyState({
  icon,
  title,
  body,
  children,
  testID,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  children?: ReactNode;
  testID?: string;
}) {
  const { type, colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View style={styles.box} testID={testID}>
      <View style={styles.circle} accessible={false} importantForAccessibility="no-hide-descendants">
        <Ionicons name={icon} size={28} color={colors.accentInk} />
      </View>
      <Text style={[type.heading, styles.title]} accessibilityRole="header">
        {title}
      </Text>
      <Text style={[type.muted, styles.body]}>{body}</Text>
      {children}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    box: { alignItems: "center", paddingVertical: 24, gap: 8 },
    circle: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.accentTint,
      marginBottom: 4,
    },
    title: { marginTop: 0, marginBottom: 0, textAlign: "center" },
    body: { textAlign: "center", maxWidth: 320 },
  });
