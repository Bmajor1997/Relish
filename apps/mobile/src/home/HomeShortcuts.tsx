import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "react-native-reanimated";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { segment_move } from "../ui/segmentedMotion";
import { KITCHEN_SHORTCUTS, last_kitchen_shortcut, open_kitchen, type KitchenShortcut } from "../planner/kitchen";
import { usePremium } from "../paywall/usePremium";

/**
 * Meal plan, Shopping list and Pantry, with Explore's liquid highlight: it rests on the Kitchen section used last and
 * stretches across to the one tapped, and Kitchen opens once it has landed. Tapping the one it rests on opens at once.
 */
export function HomeShortcuts() {
  const { premium } = usePremium();
  const reduced = useReducedMotion();
  const [selected, set_selected] = useState<KitchenShortcut>(last_kitchen_shortcut);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useFocusEffect(
    useCallback(() => {
      set_selected(last_kitchen_shortcut());
      return () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
      };
    }, []),
  );
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const icon = (normal: "calendar-outline" | "cart-outline" | "basket-outline") => (premium === false ? "lock-closed-outline" : normal);
  return (
    <SegmentedTabs
      role="buttons"
      selected_key={selected}
      accessibility_label="Kitchen shortcuts"
      items={[
        { key: "plan", label: "Meal plan", icon: icon("calendar-outline"), accessibility_label: "Meal plan" },
        { key: "list", label: "Shopping list", icon: icon("cart-outline"), accessibility_label: "Shopping list" },
        { key: "pantry", label: "Pantry", icon: icon("basket-outline"), accessibility_label: "Pantry" },
      ]}
      onSelect={(key) => {
        if (timer.current) return;
        const next = key as KitchenShortcut;
        if (next === selected) return open_kitchen(next);
        const wait = segment_move(KITCHEN_SHORTCUTS.indexOf(selected), KITCHEN_SHORTCUTS.indexOf(next), reduced).total;
        set_selected(next);
        timer.current = setTimeout(() => {
          timer.current = null;
          open_kitchen(next);
        }, wait);
      }}
    />
  );
}
