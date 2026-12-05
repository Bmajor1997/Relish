// Home's shortcuts to the Kitchen tab's Meal plan, Shopping list and Pantry (Premium: a lock shows for a free account).
// Each is a small tile, its icon above its label, and all three are always the same width and height. They share the row equally when every label fits on one line;
// on a narrow screen or with large text, they keep a width that fits the longest label and the row scrolls sideways,
// so no label is cut off or wraps, and none stretches across a row of its own.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { type KitchenSection, open_kitchen } from "../planner/kitchen";
import { usePremium } from "../paywall/usePremium";
import { useTheme, useThemedStyles, type Palette } from "./theme";

export const SHORTCUTS: { section: KitchenSection; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { section: "plan", label: "Meal plan", icon: "calendar-outline" },
  { section: "list", label: "Shopping list", icon: "cart-outline" },
  { section: "pantry", label: "Pantry", icon: "nutrition-outline" },
];
const GAP = 8;
const PADDING = 8;
const ICON = 18;
const LOCK = 11;
const INNER_GAP = 6;

/**
 * How the shortcuts are laid out. `available` is the row's width; `label_widths` are the labels' widths as drawn (with
 * the person's text size). Equal shares when the widest button fits in a third of the row; otherwise each is as wide
 * as the widest one needs, in a row that scrolls.
 */
export function shortcut_layout({ available, label_widths, locked }: { available: number; label_widths: number[]; locked: boolean }): {
  mode: "row" | "scroll";
  width: number;
} {
  const count = SHORTCUTS.length;
  const icons = ICON + (locked ? LOCK + INNER_GAP : 0);
  const needed = Math.ceil(Math.max(icons, ...label_widths) + PADDING * 2);
  const share = Math.floor((available - GAP * (count - 1)) / count);
  return needed <= share ? { mode: "row", width: share } : { mode: "scroll", width: needed };
}

export function KitchenShortcuts() {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { premium } = usePremium();
  const locked = premium === false;
  const [available, set_available] = useState(0);
  const [widths, set_widths] = useState<Record<string, number>>({});
  const measured = SHORTCUTS.every((s) => widths[s.section] !== undefined) && available > 0;
  const layout = measured
    ? shortcut_layout({ available, label_widths: SHORTCUTS.map((s) => widths[s.section]), locked })
    : { mode: "row" as const, width: 0 };
  const buttons = SHORTCUTS.map((item) => (
    <Pressable
      key={item.section}
      accessibilityRole="button"
      accessibilityLabel={locked ? `${item.label}, part of Premium` : `Open your ${item.label.toLowerCase()}`}
      onPress={() => open_kitchen(item.section)}
      style={({ pressed }) => [styles.shortcut, layout.width ? { width: layout.width } : { flex: 1 }, pressed && { opacity: 0.7 }]}
    >
      <View style={styles.icons}>
        <Ionicons name={item.icon} size={ICON} color={colors.accentInk} accessible={false} />
        {locked && <Ionicons name="lock-closed" size={LOCK} color={colors.muted} accessible={false} />}
      </View>
      <Text style={styles.shortcutText} numberOfLines={1}>
        {item.label}
      </Text>
    </Pressable>
  ));
  return (
    <View style={styles.wrap} onLayout={(event) => set_available(Math.floor(event.nativeEvent.layout.width))}>
      {/* The labels drawn off screen at the person's text size, to find the widest. Hidden from screen readers. */}
      <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {SHORTCUTS.map((item) => (
          <Text
            key={item.section}
            style={styles.shortcutText}
            onLayout={(event) => {
              const width = Math.ceil(event.nativeEvent.layout.width);
              set_widths((now) => (now[item.section] === width ? now : { ...now, [item.section]: width }));
            }}
          >
            {item.label}
          </Text>
        ))}
      </View>
      {layout.mode === "scroll" ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {buttons}
        </ScrollView>
      ) : (
        <View style={styles.row}>{buttons}</View>
      )}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    wrap: { marginTop: 12 },
    row: { flexDirection: "row", gap: GAP },
    measure: { position: "absolute", opacity: 0, flexDirection: "row", left: -10000 },
    shortcut: {
      paddingHorizontal: PADDING,
      paddingVertical: 8,
      minHeight: 60,
      borderRadius: 16,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
    },
    icons: { flexDirection: "row", alignItems: "center", gap: INNER_GAP },
    shortcutText: { color: colors.text, fontSize: 15, fontWeight: "600" },
  });
