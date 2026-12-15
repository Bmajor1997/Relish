import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Children, type ReactNode, useState } from "react";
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
    <View style={styles.screen}>
      <View testID="settings-status-bar" accessible={false} style={{ height: insets.top, backgroundColor: colors.background }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingTop: 24, paddingBottom: insets.bottom + 32 }]}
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
    </View>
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
  danger = false,
}: {
  label: string;
  detail: string;
  icon: keyof typeof Ionicons.glyphMap;
  /**
   * The small mark on the right: a chevron for screens in the app, open-outline for pages outside it, and null for an
   * action that happens right here (Sign out), so it doesn't look like it opens another screen.
   */
  trailing?: keyof typeof Ionicons.glyphMap | null;
  onPress: () => void;
  /** A destructive action (Delete account): its label in the danger color. */
  danger?: boolean;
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
        <Ionicons name={icon} size={21} color={danger ? colors.danger : colors.muted} accessible={false} />
      </View>
      <View style={styles.copy}>
        <Text style={[styles.label, danger && { color: colors.danger }]}>{label}</Text>
        <Text style={type.muted}>{detail}</Text>
      </View>
      {trailing && <Ionicons name={trailing} size={18} color={colors.muted} accessible={false} />}
    </Pressable>
  );
}

/** A row that opens in place to show more (Help topics, "How free photos count"). */
export function Disclosure({
  label,
  icon,
  children,
  testID,
}: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  children: ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [open, set_open] = useState(false);
  return (
    <View testID={testID}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={() => set_open(!open)}
        style={({ pressed }) => [styles.disclosure, pressed_style(pressed)]}
      >
        {icon && (
          <View style={styles.icon}>
            <Ionicons name={icon} size={21} color={colors.muted} accessible={false} />
          </View>
        )}
        <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
        {/* Turned, not animated, so it's the same with Reduce motion on. */}
        <Ionicons
          name="chevron-down"
          size={18}
          color={colors.muted}
          accessible={false}
          style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}
        />
      </Pressable>
      {open && <View style={styles.disclosureBody}>{children}</View>}
    </View>
  );
}

/**
 * Pill choices in a wrapping row. `single`: radio buttons (one at a time); otherwise checkboxes. Selected is the accent
 * (palette.ts: selected states); the rest a neutral outline.
 */
export function ChoiceChips<T extends string>({
  label,
  choices,
  selected,
  single = false,
  on_press,
}: {
  label: string;
  choices: readonly { value: T; label: string }[];
  selected: (value: T) => boolean;
  single?: boolean;
  on_press: (value: T) => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View style={styles.chips} accessibilityRole={single ? "radiogroup" : undefined} accessibilityLabel={label}>
      {choices.map((choice) => {
        const on = selected(choice.value);
        return (
          <Pressable
            key={choice.value}
            accessibilityRole={single ? "radio" : "checkbox"}
            accessibilityLabel={choice.label}
            accessibilityState={{ checked: on }}
            onPress={() => on_press(choice.value)}
            style={({ pressed }) => [
              styles.chip,
              on && { backgroundColor: colors.accent, borderColor: colors.accent },
              pressed_style(pressed),
            ]}
          >
            {on && !single && <Ionicons name="checkmark" size={16} color={colors.accentText} accessible={false} />}
            <Text style={[styles.chipText, on && { color: colors.accentText }]}>{choice.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
const create_styles = (colors: Palette, type = create_type(colors)) =>
  StyleSheet.create({
    scroll: { flex: 1 },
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
    disclosure: { minHeight: 56, paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12 },
    disclosureBody: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      minHeight: 44,
      paddingHorizontal: 16,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
    },
    chipText: { ...type.body, fontWeight: "600" },
  });
