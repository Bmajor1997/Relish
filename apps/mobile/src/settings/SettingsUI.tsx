import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Children, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme, useThemedStyles, type Palette, create_type } from "../ui/theme";
import { HEALTH_AND_NUTRITION, TASTE_AND_DIET } from "../health/copy";
import { pressed_style } from "../ui/pressed";

export const CATEGORIES = {
  account: "Account",
  usage: "Premium",
  "ai-usage": "AI usage",
  preferences: "Appearance & photos",
  taste: TASTE_AND_DIET,
  health: HEALTH_AND_NUTRITION,
  help: "Help",
  feedback: "Send feedback",
} as const;
export type Category = keyof typeof CATEGORIES;
export const is_category = (value: unknown): value is Category => typeof value === "string" && Object.hasOwn(CATEGORIES, value);

export function SettingsScreen({
  title,
  back = false,
  back_label = "Settings",
  on_back,
  children,
}: {
  title: string;
  back?: boolean;
  /** Where the back button returns to, as its label says (Settings unless given). */
  back_label?: string;
  on_back?: () => void;
  children: ReactNode;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 32 }]}
    >
      {back && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={back_label === "Back" ? back_label : `Back to ${back_label}`}
          onPress={on_back ?? (() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/settings")))}
          style={styles.back}
        >
          <Ionicons name="chevron-back" size={22} color={colors.accentInk} />
          <Text style={type.body}>{back_label}</Text>
        </Pressable>
      )}
      <Text accessibilityRole="header" style={type.display}>
        {title}
      </Text>
      {children}
    </ScrollView>
  );
}
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View style={styles.group}>
      {title && (
        <Text accessibilityRole="header" style={[type.heading, styles.sectionTitle]}>
          {title}
        </Text>
      )}
      <View style={styles.card}>
        {Children.toArray(children).map((child, index) => (
          <View key={index}>
            {index > 0 && <View style={styles.separator} accessible={false} />}
            {child}
          </View>
        ))}
      </View>
    </View>
  );
}
export function Row({
  label,
  detail,
  icon,
  trailing = "chevron-forward",
  onPress,
}: {
  label: string;
  detail: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** The small mark on the right: a chevron for screens in the app, open-outline for pages outside it. */
  trailing?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={detail}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed_style(pressed)]}
    >
      <View style={styles.icon}>
        <Ionicons name={icon} size={21} color={colors.muted} accessible={false} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.label}>{label}</Text>
        <Text style={type.muted}>{detail}</Text>
      </View>
      <Ionicons name={trailing} size={18} color={colors.muted} accessible={false} />
    </Pressable>
  );
}
const create_styles = (colors: Palette, type = create_type(colors)) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { paddingHorizontal: 20, gap: 24, width: "100%", maxWidth: 720, alignSelf: "center" },
    back: { flexDirection: "row", alignItems: "center", minHeight: 48, gap: 8, alignSelf: "flex-start" },
    group: { gap: 8 },
    sectionTitle: { marginTop: 0, marginBottom: 0, paddingHorizontal: 4 },
    separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginStart: 60, marginEnd: 16 },
    icon: { width: 30, alignItems: "center", flexShrink: 0 },
    card: { borderRadius: 18, overflow: "hidden", backgroundColor: colors.surface },
    row: {
      minHeight: 76,
      paddingHorizontal: 16,
      paddingVertical: 16,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    copy: { flex: 1, flexShrink: 1, gap: 4 },
    label: { ...type.body, fontWeight: "600" },
  });
