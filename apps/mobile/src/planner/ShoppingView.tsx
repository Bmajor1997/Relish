// The shopping list combines ingredients from recipes with typed items the person can edit or check off.
// Premium can pull ingredients from the meal plan and skip pantry matches.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { type ComponentRef, useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, BackHandler, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePremium } from "../paywall/usePremium";
import { useApp } from "../AppContext";
import { open_kitchen } from "../planner/kitchen";
import { match_ingredient } from "../planner/ingredientNames";
import type { PlannedRecipe } from "../planner/mealPlan";
import { week_ahead } from "../planner/mealPlan";
import { pantry_keys } from "../planner/pantryInventory";
import { add_planned_to_list, planned_not_on_list } from "../planner/planToList";
import type { Candidate } from "../planner/pantryMatch";
import { RecipePicker } from "../planner/RecipePicker";
import {
  shopping_amount,
  shopping_list_text,
  ShoppingListFullError,
  spoken_amount,
  spoken_label,
  with_fraction_glyphs,
  type ShoppingItem,
} from "../planner/shoppingList";
import { KitchenHeader, KitchenSheet } from "../ui/KitchenHeader";
import { UndoBar } from "../ui/UndoBar";
import { SwipeRow } from "../ui/SwipeRow";
import { ActionRow } from "../ui/ActionRow";
import { IconAction } from "../ui/IconAction";
import { group_by_aisle } from "./aisles";
import { format_quantity } from "../recipes/scale";
import type { SavedRecipe } from "../recipes/types";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { EmptyState } from "../ui/EmptyState";
import { ListPlaceholder } from "../ui/ListPlaceholder";
import { SheetModal } from "../ui/SheetModal";

/** `initial_note`: a message from where the person came from (the planner's "Added this week's ingredients..."). */
export function ShoppingView({ initial_note }: { initial_note?: string | null } = {}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { shopping, saved, pantry, plan } = useApp();
  const { premium, require_premium } = usePremium();
  const params = useLocalSearchParams<{ note?: string }>();
  const [items, set_items] = useState<ShoppingItem[] | null>(null);
  const [recipes, set_recipes] = useState<SavedRecipe[]>([]);
  const [picking, set_picking] = useState(false);
  const [editing, set_editing] = useState<ShoppingItem | null>(null);
  // "Clear the list" asks first, in place under the button (no pop-up), and clears only on "Yes, clear the list".
  const [confirming_clear, set_confirming_clear] = useState(false);
  const [menu, set_menu] = useState(false);
  // "Remove" in the selection bar asks first, in place in the bar.
  const [confirming_remove, set_confirming_remove] = useState(false);
  // Which items' "For 3 recipes" lines are opened to show every recipe.
  const [open_from, set_open_from] = useState<ReadonlySet<string>>(new Set());
  const [text, set_text] = useState("");
  const [problem, set_problem] = useState<string | null>(null);
  const [note, set_note] = useState<string | null>(initial_note ?? (typeof params.note === "string" ? params.note.slice(0, 400) : null));
  // The items just removed and where they were, for Undo (one by a swipe, or every checked one by "Remove"). Any other
  // change to the list ends the chance to undo it, so Undo always puts back exactly what was removed, once.
  const [removed, set_removed] = useState<{ item: ShoppingItem; index: number }[] | null>(null);
  const expire_undo = useCallback(() => set_removed(null), []);
  // A message from adding ingredients shows for a few seconds as a passing notice (read out), not a lasting paragraph.
  const expire_note = useCallback(() => set_note(null), []);
  // The list couldn't be read: say so with Try again, instead of showing an empty list.
  const [load_failed, set_load_failed] = useState(false);
  // Planned meals remembered as already added. With an empty list this is the only way to add them again.
  const [planned_meals, set_planned_meals] = useState(0);
  // This week's planned meals not on the list yet: an empty list offers to add them right here.
  const [pending, set_pending] = useState<PlannedRecipe[]>([]);
  const [adding_planned, set_adding_planned] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [list, kept, planned, entries, on_list] = await Promise.all([
        shopping?.list() ?? [],
        saved.list(),
        premium === true ? (shopping?.planned_meals() ?? 0) : 0,
        premium === true ? (plan?.list().catch(() => []) ?? []) : [],
        premium === true ? (shopping?.planned_on_list() ?? {}) : {},
      ]);
      const week = new Set(week_ahead(new Date()));
      set_items(list);
      set_planned_meals(planned);
      set_pending(
        planned_not_on_list(
          entries.filter((e) => week.has(e.day)),
          on_list,
        ),
      );
      set_recipes(kept);
      set_load_failed(false);
    } catch {
      set_items((shown) => shown ?? []);
      set_load_failed(true);
    }
  }, [shopping, saved, plan, premium]);

  async function add_pending() {
    if (!shopping || adding_planned || !pending.length) return;
    set_adding_planned(true);
    set_problem(null);
    try {
      if (!(await require_premium("planner"))) return;
      set_note(await add_planned_to_list(shopping, (await pantry?.list()) ?? [], pending));
      await reload();
    } catch (error) {
      set_problem(error instanceof ShoppingListFullError ? error.message : "Couldn't add the planned meals. Please try again.");
    } finally {
      set_adding_planned(false);
    }
  }
  useFocusEffect(
    useCallback(() => {
      void reload();
      // Leaving the list (another tab, or the app) closes an unanswered "Clear the list?", so it is never waiting
      // there on return; nothing is removed unless "Yes, clear the list" is tapped.
      return () => {
        set_confirming_clear(false);
        set_confirming_remove(false);
        set_menu(false);
      };
    }, [reload]),
  );
  // While "Clear the list?" is open, Android's back button closes it instead of leaving the Kitchen tab.
  useFocusEffect(
    useCallback(() => {
      if (!confirming_clear) return undefined;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        set_confirming_clear(false);
        return true;
      });
      return () => sub.remove();
    }, [confirming_clear]),
  );
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  // Every change returns the new list, which replaces the one on screen.
  const apply = async (change: Promise<ShoppingItem[]> | undefined) => {
    set_problem(null);
    set_removed(null);
    try {
      if (change) set_items(await change);
      return true;
    } catch (error) {
      set_problem((error as Error).message || "Couldn't change the list. Please try again.");
      return false;
    }
  };
  function add_typed() {
    if (!text.trim()) return;
    set_note(null);
    void apply(shopping?.add_item(text));
    set_text("");
  }
  async function add_recipe(c: Candidate) {
    set_picking(false);
    set_note(null);
    set_problem(null);
    set_removed(null);
    try {
      const have = pantry_keys(premium === true ? ((await pantry?.list()) ?? []) : []);
      const result = await shopping?.add_recipes([{ recipe: c.recipe }], {
        skip: (item) => match_ingredient(item, have).strength === "have",
      });
      if (!result) return;
      set_items(result.items);
      set_note(
        result.skipped.length
          ? `Added ${c.recipe.title}. Left out what your pantry has: ${result.skipped.join(", ")}.`
          : `Added ${c.recipe.title}.`,
      );
    } catch (error) {
      set_problem(error instanceof ShoppingListFullError ? error.message : "Couldn't add that recipe. Please try again.");
    }
  }
  async function share() {
    try {
      await Share.share({ title: "Shopping list", message: shopping_list_text(items ?? []) });
    } catch {
      // Closing the share sheet isn't a problem worth a message.
    }
  }

  async function remove(item: ShoppingItem) {
    const index = (items ?? []).findIndex((i) => i.id === item.id);
    if (await apply(shopping?.remove(item.id))) set_removed([{ item, index }]);
  }
  async function remove_checked() {
    set_confirming_remove(false);
    if (!shopping) return;
    set_problem(null);
    try {
      const result = await shopping.remove_checked();
      set_items(result.items);
      set_removed(result.removed.length ? result.removed : null);
    } catch (error) {
      set_problem((error as Error).message || "Couldn't change the list. Please try again.");
    }
  }
  async function undo() {
    if (!removed) return;
    const entries = removed;
    await apply(entries.length === 1 ? shopping?.restore(entries[0].item, entries[0].index) : shopping?.restore_many(entries));
  }
  const toggle_from = (id: string) =>
    set_open_from((open) => {
      const next = new Set(open);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (!items)
    return (
      <View style={styles.screen}>
        <ListPlaceholder label="Loading your shopping list" thumbnail={false} />
      </View>
    );
  const left = items.filter((i) => !i.checked);
  const checked_count = items.length - left.length;
  function row(item: ShoppingItem) {
    const done = item.checked;
    const struck = done ? { textDecorationLine: "line-through" as const, color: colors.muted } : null;
    const many = item.from.length >= 3;
    const from_open = open_from.has(item.id);
    return (
      <SwipeRow key={item.id} on_delete={() => void remove(item)}>
        <View style={styles.row}>
          {/* Checking keeps the item where it is, in its aisle: the box fills and the words are struck through. */}
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            accessibilityLabel={spoken_label(item)}
            accessibilityHint={done ? "Double-tap to uncheck" : "Double-tap to check off"}
            onPress={() => void apply(shopping?.toggle(item.id))}
            style={styles.iconButton}
          >
            <View testID="shopping-checkbox" style={[styles.box, done ? styles.boxChecked : styles.boxEmpty]}>
              {done && <Ionicons name="checkmark" size={18} color={colors.accentText} accessible={false} />}
            </View>
          </Pressable>
          <View style={{ flex: 1 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit ${spoken_label(item)}`}
              accessibilityHint="Tap to edit. Swipe left or use Delete to remove."
              accessibilityActions={[{ name: "delete", label: "Delete" }]}
              onAccessibilityAction={(event) => {
                if (event.nativeEvent.actionName === "delete") void remove(item);
              }}
              onPress={() => set_editing(item)}
              style={styles.itemText}
            >
              <Text style={[type.body, struck]}>{item.label ?? item.name}</Text>
              {!!item.from.length && !many && (
                <Text style={[type.muted, struck]} numberOfLines={2}>
                  For {item.from.join(", ")}
                </Text>
              )}
            </Pressable>
            {many && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`For ${item.from.length} recipes`}
                accessibilityHint={from_open ? "Hides the recipe names" : "Shows the recipe names"}
                accessibilityState={{ expanded: from_open }}
                onPress={() => toggle_from(item.id)}
                style={styles.fromToggle}
              >
                <Text style={[type.muted, struck]}>{`For ${item.from.length} recipes`}</Text>
                <Ionicons name={from_open ? "chevron-up" : "chevron-down"} size={16} color={colors.muted} accessible={false} />
              </Pressable>
            )}
            {many && from_open && <Text style={[type.muted, struck, { paddingBottom: 4 }]}>{item.from.join(", ")}</Text>}
          </View>
          <Text style={[type.muted, { maxWidth: "35%", textAlign: "right" }, struck]} accessibilityLabel={spoken_amount(item) || undefined}>
            {with_fraction_glyphs(shopping_amount(item))}
          </Text>
        </View>
      </SwipeRow>
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        ref={scroll}
        style={styles.screen}
        contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <KitchenHeader
          count={`${left.length} ${left.length === 1 ? "item" : "items"} to buy`}
          help="The same ingredient in the same unit is added together. Tap an item to edit it; swipe left or use Delete to remove it."
          action_label="Shopping list actions"
          action_word="More"
          on_action={() => set_menu(true)}
          extra={
            !!items.length && (
              <IconAction
                icon="share-outline"
                word="Share"
                accessibility_label="Share list"
                hint="Sends the list to another app"
                on_press={() => void share()}
              />
            )
          }
        />
        {load_failed && (
          <View style={styles.confirm}>
            <Text style={type.error} accessibilityRole="alert">
              {"Couldn't load your shopping list. Nothing on it has been removed."}
            </Text>
            <Button label="Try again" variant="secondary" onPress={() => void reload()} />
          </View>
        )}
        {problem && <Notice tone="error">{problem}</Notice>}
        {/* Type a single item and send it with the arrow. Adding a whole recipe is a small link under the list
          (most people do it from the recipe's own page). */}
        <View style={styles.addRow}>
          <TextInput
            value={text}
            onChangeText={set_text}
            placeholder="Type an item to add"
            placeholderTextColor={colors.muted}
            style={styles.input}
            accessibilityLabel="Type an item to add"
            returnKeyType="done"
            onSubmitEditing={add_typed}
            maxLength={120}
          />
          <Pressable accessibilityRole="button" accessibilityLabel="Add item" onPress={add_typed} style={styles.addButton}>
            <Ionicons name="arrow-forward" size={22} color={colors.accentInk} />
          </Pressable>
        </View>
        {!items.length && !load_failed && (
          <View style={{ marginTop: 16 }}>
            <EmptyState
              icon="cart-outline"
              title="Your list is empty"
              body={
                premium === true
                  ? "Type an item above, or add ingredients from a saved recipe or your meal plan."
                  : "Type an item above or add ingredients from a saved recipe."
              }
            />

            {premium === true && pending.length > 0 && (
              <Button
                label={`Add ingredients for ${pending.length} planned ${pending.length === 1 ? "meal" : "meals"}`}
                hint="From your meal plan for the next 7 days; what your pantry has is left out"
                busy={adding_planned}
                onPress={() => void add_pending()}
              />
            )}
          </View>
        )}
        {group_by_aisle(items).map((group) => (
          <View key={group.aisle}>
            <Text style={type.heading} accessibilityRole="header">
              {group.aisle}
            </Text>
            {group.items.map(row)}
          </View>
        ))}
        {(items.length > 0 || pending.length === 0 || premium !== true) && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add from a saved recipe"
            accessibilityHint={
              premium === true ? "Adds that recipe’s ingredients, leaving out what your pantry has" : "Adds that recipe’s ingredients"
            }
            onPress={() => set_picking(true)}
            style={styles.recipeLink}
            hitSlop={8}
          >
            <Ionicons name="add" size={18} color={colors.accentInk} />
            <Text style={[type.body, { color: colors.accentInk, fontWeight: "600", flexShrink: 1 }]}>Add from a saved recipe</Text>
          </Pressable>
        )}
        {menu && (
          <KitchenSheet
            title="Shopping list actions"
            on_close={() => {
              set_menu(false);
              set_confirming_clear(false);
            }}
          >
            <Text style={type.muted}>
              The same ingredient in the same unit is added together. Tap to edit; swipe left or use Delete to remove.
            </Text>
            {premium === true && pending.length > 0 && items.length > 0 && (
              <ActionRow
                title={`Add ingredients for ${pending.length} planned ${pending.length === 1 ? "meal" : "meals"}`}
                icon="add"
                busy={adding_planned}
                onPress={() => {
                  set_menu(false);
                  void add_pending();
                }}
              />
            )}
            {items.length === 0 && pending.length > 0 && (
              <ActionRow
                title="Add from a saved recipe"
                icon="book-outline"
                onPress={() => {
                  set_menu(false);
                  set_picking(true);
                }}
              />
            )}
            {premium === true && (
              <ActionRow
                title="Open meal plan"
                icon="calendar-outline"
                onPress={() => {
                  set_menu(false);
                  open_kitchen("plan");
                }}
              />
            )}
            {premium === true && !items.length && planned_meals > 0 && (
              <View style={{ gap: 8 }}>
                <Text
                  style={type.muted}
                >{`${planned_meals} previously added planned ${planned_meals === 1 ? "meal is" : "meals are"} remembered to prevent duplicate ingredients. Reset this record to add them again. No ingredients are added by resetting.`}</Text>
                <ActionRow
                  title="Reset planned meal additions"
                  icon="refresh-outline"
                  hint="Lets previously added planned meals be added again; does not add any ingredients now"
                  onPress={async () => {
                    if (await apply(shopping?.reset_planned_additions())) {
                      await reload();
                      set_menu(false);
                      set_note("Planned meal additions reset. You can add ingredients from Meal plan again.");
                    }
                  }}
                />
              </View>
            )}
            {!!items.length && (
              <ActionRow
                title="Share list"
                icon="share-outline"
                onPress={() => {
                  set_menu(false);
                  void share();
                }}
              />
            )}
            {!!items.length &&
              (!confirming_clear ? (
                <ActionRow title="Clear the list" icon="trash-outline" onPress={() => set_confirming_clear(true)} />
              ) : (
                <View accessibilityLiveRegion="polite">
                  <Text
                    style={type.body}
                    accessibilityRole="alert"
                  >{`Remove all ${items.length} ${items.length === 1 ? "item" : "items"} from your shopping list, ticked or not? This can't be undone.`}</Text>
                  <Button label="Cancel" variant="secondary" onPress={() => set_confirming_clear(false)} />
                  <Button
                    label="Yes, clear the list"
                    onPress={() => {
                      set_confirming_clear(false);
                      set_menu(false);
                      set_note(null);
                      void apply(shopping?.clear_all()).then((ok) => {
                        if (ok) {
                          void reload();
                          set_note("Cleared your shopping list.");
                        }
                      });
                    }}
                  />
                </View>
              ))}
          </KitchenSheet>
        )}
        {picking && (
          <RecipePicker
            title="Add ingredients from"
            items={recipes}
            on_pick={(c) => void add_recipe(c)}
            on_close={() => set_picking(false)}
          />
        )}
        {editing && (
          <EditItem
            item={editing}
            on_save={async (input) => {
              if (await apply(shopping?.update(editing.id, input))) set_editing(null);
            }}
            on_close={() => set_editing(null)}
          />
        )}
      </ScrollView>
      {note && !removed && <UndoBar name="note" message={note} on_expire={expire_note} />}
      {removed && (
        <UndoBar
          name={removed.length === 1 ? (removed[0].item.label ?? removed[0].item.name) : `${removed.length} items`}
          undo_label={removed.length === 1 ? undefined : `Undo removing ${removed.length} items`}
          on_undo={() => void undo()}
          on_expire={expire_undo}
        />
      )}
      {checked_count > 0 && (
        <SelectionBar
          count={checked_count}
          all_checked={checked_count === items.length}
          confirming={confirming_remove}
          on_uncheck_all={() => void apply(shopping?.set_all_checked(false))}
          on_check_all={() => void apply(shopping?.set_all_checked(true))}
          on_remove={() => set_confirming_remove(true)}
          on_cancel={() => set_confirming_remove(false)}
          on_confirm={() => void remove_checked()}
        />
      )}
    </View>
  );
}

/**
 * Shown while anything is checked, above the tab bar: how many, Uncheck all, Check all and Remove. Remove asks first,
 * in the bar ("Remove 3 items from your list?"). It slides up (or simply appears with Reduce motion on) and says its
 * count when it appears.
 */
function SelectionBar({
  count,
  all_checked,
  confirming,
  on_uncheck_all,
  on_check_all,
  on_remove,
  on_cancel,
  on_confirm,
}: {
  count: number;
  all_checked: boolean;
  confirming: boolean;
  on_uncheck_all: () => void;
  on_check_all: () => void;
  on_remove: () => void;
  on_cancel: () => void;
  on_confirm: () => void;
}) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const reduced = useReducedMotion();
  const rise = useSharedValue(reduced ? 0 : 24);
  const counted = `${count} checked`;
  const items_word = `${count} ${count === 1 ? "item" : "items"}`;
  useEffect(() => {
    rise.value = withTiming(0, { duration: reduced ? 0 : 200 });
  }, [reduced, rise]);
  // Said once as the bar appears; later counts are read from the live region.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(`${count} checked. Selection actions below.`);
    // Only when the bar first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const motion = useAnimatedStyle(() => ({ transform: [{ translateY: rise.value }] }));
  return (
    <Animated.View style={[styles.selectionBar, motion]} testID="selection-bar">
      {confirming ? (
        <>
          <Text style={[type.body, { flexBasis: "100%" }]} accessibilityRole="alert">
            {`Remove ${items_word} from your list?`}
          </Text>
          <BarButton label="Cancel" onPress={on_cancel} />
          <BarButton label="Remove" strong onPress={on_confirm} />
        </>
      ) : (
        <>
          <Text style={[type.body, { fontWeight: "600", flexBasis: "100%" }]} accessibilityLiveRegion="polite">
            {counted}
          </Text>
          <BarButton label="Uncheck all" onPress={on_uncheck_all} />
          {!all_checked && <BarButton label="Check all" onPress={on_check_all} />}
          <BarButton label="Remove" hint={`Asks before removing ${items_word}`} onPress={on_remove} />
        </>
      )}
    </Animated.View>
  );
}

/** A neutral outlined button in the selection bar (the accent stays for the one primary button and checked boxes). */
function BarButton({ label, hint, strong = false, onPress }: { label: string; hint?: string; strong?: boolean; onPress: () => void }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={onPress} style={styles.barButton}>
      <Text style={[type.body, { fontWeight: strong ? "700" : "600" }]}>{label}</Text>
    </Pressable>
  );
}

function EditItem({
  item,
  on_save,
  on_close,
}: {
  item: ShoppingItem;
  on_save: (input: { name: string; amount: string; unit: string }) => void;
  on_close: () => void;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  const [name, set_name] = useState(item.label ?? item.name);
  const [amount, set_amount] = useState(
    item.quantity === null
      ? (item.extra[0] ?? "")
      : item.high !== undefined
        ? `${format_quantity(item.quantity)}-${format_quantity(item.high)}`
        : format_quantity(item.quantity),
  );
  const [unit, set_unit] = useState(item.unit);
  return (
    <SheetModal on_close={on_close}>
      <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={on_close} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal>
        <Text style={type.heading} accessibilityRole="header">
          Change item
        </Text>
        <TextInput
          value={name}
          onChangeText={set_name}
          style={styles.input}
          accessibilityLabel="Item"
          placeholder="Item"
          placeholderTextColor={colors.muted}
          maxLength={120}
        />
        <View style={styles.addRow}>
          <TextInput
            value={amount}
            onChangeText={set_amount}
            style={styles.input}
            accessibilityLabel="Amount"
            placeholder="Amount, e.g. 1 1/2"
            placeholderTextColor={colors.muted}
            maxLength={40}
          />
          <TextInput
            value={unit}
            onChangeText={set_unit}
            style={styles.input}
            accessibilityLabel="Unit"
            placeholder="Unit, e.g. cup"
            placeholderTextColor={colors.muted}
            maxLength={40}
          />
        </View>
        <Button label="Save" disabled={!name.trim()} onPress={() => on_save({ name, amount, unit })} />
        <Button label="Cancel" variant="secondary" onPress={on_close} />
      </View>
    </SheetModal>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    row: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 4 },
    addRow: { flexDirection: "row", gap: 8, marginTop: 16, alignItems: "center" },
    input: {
      flex: 1,
      minHeight: 48,
      borderRadius: 14,
      backgroundColor: colors.surface,
      paddingHorizontal: 16,
      color: colors.text,
      fontSize: 16,
    },
    addButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
    planLink: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start", marginTop: 4 },
    recipeLink: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      alignSelf: "flex-start",
      maxWidth: "100%",
      minHeight: 44,
      marginTop: 8,
    },
    backdrop: { flex: 1, backgroundColor: colors.scrim },
    iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    // Unchecked: a gray outline (muted, 3:1 or more on the page in both themes), never the accent. Checked: filled with
    // the accent, edged with accentInk (3:1 or more on the page even for light accents) and a check mark in accentText,
    // the accent's own paired ink (4.5:1 or more on every accent; white on a pale accent would not be readable).
    box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: "center", justifyContent: "center" },
    boxEmpty: { borderColor: colors.muted, backgroundColor: colors.transparent },
    boxChecked: { borderColor: colors.accentInk, backgroundColor: colors.accent },
    itemText: { minHeight: 44, justifyContent: "center" },
    fromToggle: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, alignSelf: "flex-start" },
    selectionBar: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 8,
      backgroundColor: colors.raised,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    // The count on its own line, then the buttons sharing the row equally (wrapping at large text sizes).
    barButton: {
      flexGrow: 1,
      minHeight: 44,
      minWidth: 44,
      paddingHorizontal: 12,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    confirm: { marginTop: 12, padding: 16, borderRadius: 16, backgroundColor: colors.surface, gap: 4 },
    sheet: { backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 8 },
  });
