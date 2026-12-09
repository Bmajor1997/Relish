import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { open_kitchen, type KitchenSection } from "../planner/kitchen";
import { usePremium } from "../paywall/usePremium";
export function HomeShortcuts() {
  const { premium } = usePremium();
  const [pressed, set_pressed] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useFocusEffect(
    useCallback(() => {
      set_pressed(null);
    }, []),
  );
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <SegmentedTabs
      role="buttons"
      selected_key={pressed}
      accessibility_label="Kitchen shortcuts"
      items={[
        {
          key: "plan",
          label: "Meal plan",
          icon: premium === false ? "lock-closed-outline" : "calendar-outline",
          accessibility_label: "Meal plan",
        },
        {
          key: "list",
          label: "Shopping list",
          icon: premium === false ? "lock-closed-outline" : "cart-outline",
          accessibility_label: "Shopping list",
        },
        {
          key: "pantry",
          label: "Pantry",
          icon: premium === false ? "lock-closed-outline" : "basket-outline",
          accessibility_label: "Pantry",
        },
      ]}
      onSelect={(key) => {
        if (timer.current) return;
        set_pressed(key);
        timer.current = setTimeout(() => {
          timer.current = null;
          open_kitchen(key as KitchenSection);
        }, 120);
      }}
    />
  );
}
