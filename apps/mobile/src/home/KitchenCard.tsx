// Home's "Your kitchen" card: the meal plan, the shopping list and the pantry as three rows in one card, each with a
// live status, each opening its Kitchen tab. The statuses are read again whenever Home comes back into view.
import { useFocusEffect } from "expo-router";
import { Fragment, useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useApp } from "../AppContext";
import { usePremium } from "../paywall/usePremium";
import { all_candidates } from "../planner/candidates";
import { type KitchenSection, open_kitchen } from "../planner/kitchen";
import type { PlannedRecipe } from "../planner/mealPlan";
import { type PantryItem, pantry_keys } from "../planner/pantryInventory";
import { best_matches, pantry_groups } from "../planner/pantryMatch";
import type { ShoppingItem } from "../planner/shoppingList";
import type { SavedRecipe } from "../recipes/types";
import { ActionRow } from "../ui/ActionRow";
import { useThemedStyles, type Palette } from "../ui/theme";
import { list_status, pantry_status, plan_status, spoken_status } from "./kitchenStatus";

// undefined: still loading the first time; null: couldn't be read (or signed out), so the row shows just its name.
type Loaded<T> = T | null | undefined;

const ROWS: { section: KitchenSection; title: string; icon: string; hint: string }[] = [
  { section: "plan", title: "Meal plan", icon: "calendar-outline", hint: "Opens your meal plan" },
  { section: "list", title: "Shopping list", icon: "cart-outline", hint: "Opens your shopping list" },
  { section: "pantry", title: "Pantry", icon: "basket-outline", hint: "Opens your pantry" },
];

export function KitchenCard({ today }: { today: Date }) {
  const styles = useThemedStyles(create_styles);
  const { plan, shopping, pantry, saved } = useApp();
  const { premium } = usePremium();
  const [entries, set_entries] = useState<Loaded<PlannedRecipe[]>>(undefined);
  const [items, set_items] = useState<Loaded<ShoppingItem[]>>(undefined);
  const [stock, set_stock] = useState<Loaded<PantryItem[]>>(undefined);
  const [recipes, set_recipes] = useState<SavedRecipe[]>([]);

  // Each store is read on its own, so one that fails never hides the others. A refresh keeps the last statuses on
  // screen until the new ones arrive (no placeholder flash each time Home comes back).
  useFocusEffect(
    useCallback(() => {
      let live = true;
      const load = <T,>(read: (() => Promise<T>) | null, set: (value: T | null) => void) => {
        if (!read) return set(null);
        read().then(
          (value) => live && set(value),
          () => live && set(null),
        );
      };
      load(plan && (() => plan.list()), set_entries);
      load(shopping && (() => shopping.list()), set_items);
      load(pantry && (() => pantry.list()), set_stock);
      load(
        () => saved.list(),
        (value) => set_recipes(value ?? []),
      );
      return () => {
        live = false;
      };
    }, [plan, shopping, pantry, saved]),
  );

  // "Ready to cook" exactly as the Pantry tab counts it: every saved and library recipe, then its ready group.
  const ready = useMemo(
    () => (stock?.length ? pantry_groups(best_matches(all_candidates(recipes), pantry_keys(stock), { limit: Infinity })).ready.length : 0),
    [stock, recipes],
  );

  const status = (section: KitchenSection): Loaded<string> => {
    if (premium === false) return "Part of Premium";
    if (section === "plan") return entries && plan_status(entries, today);
    if (section === "list") return items && list_status(items);
    return stock && pantry_status(stock.length, ready);
  };

  return (
    <View style={styles.card}>
      {ROWS.map((row, i) => {
        const detail = status(row.section);
        return (
          <Fragment key={row.section}>
            {i > 0 && <View style={styles.divider} />}
            <ActionRow
              grouped
              icon={row.icon}
              title={row.title}
              detail={detail ?? undefined}
              pending={detail === undefined}
              // One item for a screen reader: "Shopping list, 6 items to buy", then "button" and the hint.
              label={detail ? `${row.title}, ${spoken_status(detail)}` : row.title}
              hint={row.hint}
              onPress={() => open_kitchen(row.section)}
            />
          </Fragment>
        );
      })}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    card: { backgroundColor: colors.surface, borderRadius: 18, overflow: "hidden" },
    // Starts under the titles, past the icons, like a list's row separators.
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 46 },
  });
