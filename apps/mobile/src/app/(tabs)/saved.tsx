// The Kitchen tab (it was Saved): everything personal in one place, as sections across the top. Saved and the
// optional Portion log, basic list and manual pantry are free. The meal plan is Premium. Kitchen links
// open a section with the `section` parameter. The route keeps its name, so links to /saved still work.
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import Animated, { Easing, SlideInRight } from "react-native-reanimated";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PremiumGate } from "../../paywall/PremiumGate";
import { usePremium } from "../../paywall/usePremium";
import { KITCHEN_SECTIONS, type KitchenSection } from "../../planner/kitchen";
import { PantryView } from "../../planner/PantryView";
import { PlanView } from "../../planner/PlanView";
import { ShoppingView } from "../../planner/ShoppingView";
import { SavedView } from "../../saved/SavedView";
import { LogView } from "../../log/LogView";
import { SegmentedTabs } from "../../ui/SegmentedTabs";
import { shopping_tab_label } from "../../home/kitchenStatus";
import { useUntickedCount } from "../../planner/useUntickedCount";
import { useTheme, useThemedStyles, type Palette } from "../../ui/theme";

const LABELS: Record<KitchenSection, string> = {
  saved: "Saved",
  plan: "Meal plan",
  list: "Shopping list",
  pantry: "Pantry",
  log: "Portion log",
};
const PREMIUM_SECTIONS: readonly KitchenSection[] = ["plan"];
const SHORT_LABELS = { saved: "Saved", plan: "Plan", list: "Shopping", pantry: "Pantry", log: "Log" };

/** How long the section takes to slide in, for a link that asks for it (planner/kitchen.ts). */
const KITCHEN_SLIDE_MS = 280;

export default function KitchenScreen() {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  const { premium } = usePremium();
  const shopping_label = shopping_tab_label(useUntickedCount() ?? 0);
  const params = useLocalSearchParams<{ section?: string; at?: string; slide?: string }>();
  const asked = KITCHEN_SECTIONS.find((s) => s === params.section);
  const [section, set_section] = useState<KitchenSection>(asked ?? "saved");
  const [list_note, set_list_note] = useState<string | null>(null);
  // A shortcut that names a section opens it, also when the tab is already open (`at` makes each tap a new request).
  const request = `${params.section ?? ""}|${params.at ?? ""}`;
  const [seen, set_seen] = useState(request);
  // The request that slides in, if it was the last to ask for it. Its key starts the slide (none with Reduce motion on).
  const [slide, set_slide] = useState(params.slide ? request : "");
  if (seen !== request) {
    set_seen(request);
    if (asked) set_section(asked);
    if (params.slide) set_slide(request);
  }

  const choose = (next: KitchenSection) => {
    set_list_note(null);
    set_section(next);
  };
  const back = () => choose("saved");
  return (
    <Animated.View
      key={slide}
      testID="kitchen-screen"
      entering={slide ? SlideInRight.duration(KITCHEN_SLIDE_MS).easing(Easing.out(Easing.cubic)) : undefined}
      style={[styles.screen, { paddingTop: insets.top + 16 }]}
    >
      <Text style={[type.display, styles.pad]} accessibilityRole="header">
        Kitchen
      </Text>
      <View style={styles.tabsRow}>
        <SegmentedTabs
          accessibility_label="Kitchen sections"
          selected_key={section}
          onSelect={(key) => choose(key as KitchenSection)}
          items={KITCHEN_SECTIONS.map((key) => ({
            key,
            // The Shopping tab says how many items are left to a screen reader (the Kitchen tab itself only shows a dot).
            label: SHORT_LABELS[key],
            accessibility_label:
              key === "list"
                ? shopping_label
                : premium === false && PREMIUM_SECTIONS.includes(key)
                  ? `${LABELS[key]}, part of Premium`
                  : LABELS[key],
          }))}
        />
      </View>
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
        {section === "list" && <ShoppingView key={list_note ?? ""} initial_note={list_note} />}
        {section === "pantry" && <PantryView />}
        {section === "log" && <LogView />}
      </View>
    </Animated.View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    pad: { paddingHorizontal: 20 },
    tabsRow: { marginHorizontal: 16, marginTop: 16, marginBottom: 8 },
  });
