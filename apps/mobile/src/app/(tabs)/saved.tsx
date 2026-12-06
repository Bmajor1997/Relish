// The Kitchen tab (it was Saved): everything personal in one place, as sections across the top. Saved and the
// optional Portion log are free; Plan, List and Pantry are Premium, each checked when shown, with the paywall for a free account. Home's shortcuts
// open a section with the `section` parameter. The route keeps its name, so links to /saved still work.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams } from "expo-router";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PremiumGate } from "../../paywall/PremiumGate";
import { usePremium } from "../../paywall/usePremium";
import { KITCHEN_SECTIONS, type KitchenSection } from "../../planner/kitchen";
import { PantryView } from "../../planner/PantryView";
import { PlanView } from "../../planner/PlanView";
import { ShoppingView } from "../../planner/ShoppingView";
import { SavedView } from "../../saved/SavedView";
import { LogView } from "../../log/LogView";
import { useTheme, useThemedStyles, type Palette } from "../../ui/theme";

const LABELS: Record<KitchenSection, string> = {
  saved: "Saved",
  plan: "Meal plan",
  list: "Shopping list",
  pantry: "Pantry",
  log: "Portion log",
};
const PREMIUM_SECTIONS: readonly KitchenSection[] = ["plan", "list", "pantry"];

export default function KitchenScreen() {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  const { premium } = usePremium();
  const params = useLocalSearchParams<{ section?: string; at?: string }>();
  const asked = KITCHEN_SECTIONS.find((s) => s === params.section);
  const [section, set_section] = useState<KitchenSection>(asked ?? "saved");
  const [list_note, set_list_note] = useState<string | null>(null);
  // A shortcut that names a section opens it, also when the tab is already open (`at` makes each tap a new request).
  const request = `${params.section ?? ""}|${params.at ?? ""}`;
  const [seen, set_seen] = useState(request);
  if (seen !== request) {
    set_seen(request);
    if (asked) set_section(asked);
  }

  const choose = (next: KitchenSection) => {
    set_list_note(null);
    set_section(next);
  };
  const back = () => choose("saved");
  // Bring the open section into view, so one opened from elsewhere ("View log") isn't hidden off the edge of the row.
  const tabs_ref = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    const at = KITCHEN_SECTIONS.indexOf(section);
    tabs_ref.current?.scrollTo({ x: Math.max(0, at * (TAB_WIDTH + TAB_GAP) - TAB_WIDTH), animated: true });
  }, [section]);
  return (
    <View style={[styles.screen, { paddingTop: insets.top + 16 }]}>
      <Text style={[type.display, styles.pad]} accessibilityRole="header">
        Kitchen
      </Text>
      {/* One row that scrolls sideways, every section the same width, so none drops onto a line of its own. */}
      <ScrollView
        ref={tabs_ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabs}
        contentContainerStyle={styles.tabsRow}
        accessibilityRole="tablist"
      >
        {KITCHEN_SECTIONS.map((s) => {
          const selected = s === section;
          const locked = premium === false && PREMIUM_SECTIONS.includes(s);
          return (
            <Pressable
              key={s}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={locked ? `${LABELS[s]}, part of Premium` : LABELS[s]}
              onPress={() => choose(s)}
              style={[styles.tab, selected && { backgroundColor: colors.accent }]}
            >
              <Text style={[styles.tabLabel, selected && { color: colors.accentText }]}>{LABELS[s]}</Text>
              {locked && <Ionicons name="lock-closed" size={11} color={selected ? colors.accentText : colors.muted} accessible={false} />}
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={{ flex: 1 }}>
        {section === "saved" && <SavedView />}
        {section === "plan" && (
          <PremiumGate reason="planner" kept="Your meal plan stays on this phone and comes back when Premium is on." on_back={back}>
            <PlanView
              on_list_ready={(note) => {
                set_section("list");
                set_list_note(note);
              }}
            />
          </PremiumGate>
        )}
        {section === "list" && (
          <PremiumGate reason="planner" kept="Your shopping list stays on this phone and comes back when Premium is on." on_back={back}>
            <ShoppingView key={list_note ?? ""} initial_note={list_note} />
          </PremiumGate>
        )}
        {section === "pantry" && (
          <PremiumGate reason="pantry" kept="Your pantry stays on this phone and comes back when Premium is on." on_back={back}>
            <PantryView />
          </PremiumGate>
        )}
        {section === "log" && <LogView />}
      </View>
    </View>
  );
}

// Wide enough for "Shopping list" with its lock at the app's text size; the same for every section.
const TAB_WIDTH = 136;
const TAB_GAP = 6;

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    pad: { paddingHorizontal: 20 },
    tabs: { flexGrow: 0, marginTop: 12, marginBottom: 6 },
    tabsRow: { paddingHorizontal: 20, gap: TAB_GAP },
    tab: {
      width: TAB_WIDTH,
      minHeight: 44,
      paddingHorizontal: 8,
      borderRadius: 20,
      backgroundColor: colors.surface,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
    },
    tabLabel: { color: colors.text, fontSize: 15, fontWeight: "600", flexShrink: 1 },
  });
