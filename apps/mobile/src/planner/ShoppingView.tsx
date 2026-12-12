// The shopping list combines ingredients from recipes with typed items the person can edit or check off.
// Premium can pull ingredients from the meal plan and skip pantry matches.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { type ComponentRef, useCallback, useRef, useState } from "react";
import { BackHandler, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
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
import { shopping_amount, shopping_label, shopping_list_text, ShoppingListFullError, type ShoppingItem } from "../planner/shoppingList";
import { KitchenHeader, KitchenSheet } from "../ui/KitchenHeader";
import { UndoBar } from "../ui/UndoBar";
import { SwipeRow } from "../ui/SwipeRow";
import { ActionRow } from "../ui/ActionRow";
import { group_by_aisle } from "./aisles";
import { format_quantity } from "../recipes/scale";
import type { SavedRecipe } from "../recipes/types";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { EmptyState } from "../ui/EmptyState";
import { ListPlaceholder } from "../ui/ListPlaceholder";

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
  const [cart_open, set_cart_open] = useState(false);
  const [text, set_text] = useState("");
  const [problem, set_problem] = useState<string | null>(null);
  const [note, set_note] = useState<string | null>(initial_note ?? (typeof params.note === "string" ? params.note.slice(0, 400) : null));
  // The item just removed and where it was, for Undo. Any other change to the list ends the chance to undo it, so
  // Undo always puts back exactly what was removed, once.
  const [removed, set_removed] = useState<{ item: ShoppingItem; index: number } | null>(null);
  const expire_undo = useCallback(() => set_removed(null), []);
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
    if (await apply(shopping?.remove(item.id))) set_removed({ item, index });
  }
  async function undo() {
    if (!removed) return;
    const { item, index } = removed;
    await apply(shopping?.restore(item, index));
  }

  if (!items)
    return (
      <View style={styles.screen}>
        <ListPlaceholder label="Loading your shopping list" thumbnail={false} />
      </View>
    );
  const left = items.filter((i) => !i.checked);
  const done = items.filter((i) => i.checked);
  function row(item: ShoppingItem) {
    return (
      <SwipeRow key={item.id} on_delete={() => void remove(item)}>
        <View style={styles.row}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: item.checked }}
            accessibilityLabel={shopping_label(item)}
            onPress={() => void apply(shopping?.toggle(item.id))}
            style={styles.iconButton}
          >
            <Ionicons
              name={item.checked ? "checkbox" : "square-outline"}
              size={24}
              color={item.checked ? colors.muted : colors.accentInk}
              accessible={false}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Edit ${shopping_label(item)}`}
            accessibilityHint="Tap to edit. Swipe left or use Delete to remove."
            accessibilityActions={[{ name: "delete", label: "Delete" }]}
            onAccessibilityAction={(event) => {
              if (event.nativeEvent.actionName === "delete") void remove(item);
            }}
            onPress={() => set_editing(item)}
            style={{ flex: 1, minHeight: 44, justifyContent: "center" }}
          >
            <Text style={[type.body, item.checked && { textDecorationLine: "line-through", color: colors.muted }]}>
              {item.label ?? item.name}
            </Text>
            {!!item.from.length && <Text style={type.muted}>For {item.from.join(", ")}</Text>}
          </Pressable>
          <Text style={[type.muted, { maxWidth: "35%", textAlign: "right" }]}>{shopping_amount(item)}</Text>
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
          on_action={() => set_menu(true)}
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
        {note && <Notice>{note}</Notice>}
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

            {premium === true && pending.length > 0 ? (
              <Button
                label={`Add ingredients for ${pending.length} planned ${pending.length === 1 ? "meal" : "meals"}`}
                hint="From your meal plan for the next 7 days; what your pantry has is left out"
                busy={adding_planned}
                onPress={() => void add_pending()}
              />
            ) : (
              premium === true &&
              planned_meals === 0 && (
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="Plan your week"
                  onPress={() => open_kitchen("plan")}
                  style={styles.planLink}
                  hitSlop={8}
                >
                  <Text style={type.muted}>
                    {"Nothing planned? "}
                    <Text style={{ color: colors.accentInk, fontWeight: "600" }}>Plan your week →</Text>
                  </Text>
                </Pressable>
              )
            )}
            {premium === true && planned_meals > 0 && (
              <>
                <Text style={type.muted}>
                  {`${planned_meals} planned ${planned_meals === 1 ? "meal was" : "meals were"} added before, so ${planned_meals === 1 ? "it isn't" : "they aren't"} added again.`}
                </Text>
                <Button
                  label="Let planned meals be added again"
                  variant="secondary"
                  onPress={async () => {
                    if (await apply(shopping?.clear_all())) {
                      // Re-read the plan too, so this week's meals are offered again instead of "Nothing planned?".
                      await reload();
                      set_note("List cleared. You can add ingredients from Meal plan again.");
                    }
                  }}
                />
              </>
            )}
          </View>
        )}
        {group_by_aisle(left).map((group) => (
          <View key={group.aisle}>
            <Text style={type.heading} accessibilityRole="header">
              {group.aisle}
            </Text>
            {group.items.map(row)}
          </View>
        ))}
        {!!done.length && (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`In the cart (${done.length})`}
              accessibilityState={{ expanded: cart_open }}
              onPress={() => set_cart_open(!cart_open)}
              style={{ minHeight: 48, justifyContent: "center" }}
            >
              <Text style={type.heading}>{`In the cart (${done.length}) ${cart_open ? "−" : "+"}`}</Text>
            </Pressable>
            {cart_open && done.map(row)}
          </>
        )}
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
          <Text style={[type.body, { color: colors.accentInk, fontWeight: "600" }]}>Add from a saved recipe</Text>
        </Pressable>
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
            {!!done.length && (
              <ActionRow
                title="Clear ticked items"
                icon="checkmark-done-outline"
                onPress={() => {
                  set_menu(false);
                  void apply(shopping?.clear_checked());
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
      {removed && <UndoBar name={removed.item.label ?? removed.item.name} on_undo={() => void undo()} on_expire={expire_undo} />}
    </View>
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
    <Modal transparent visible animationType="slide" onRequestClose={on_close} statusBarTranslucent>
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
    </Modal>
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
    recipeLink: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", minHeight: 44, marginTop: 8 },
    backdrop: { flex: 1, backgroundColor: colors.scrim },
    iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    confirm: { marginTop: 12, padding: 16, borderRadius: 16, backgroundColor: colors.surface, gap: 4 },
    sheet: { backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 8 },
  });
