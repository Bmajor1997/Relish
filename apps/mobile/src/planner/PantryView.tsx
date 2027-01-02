import { useLocalClock } from "../ui/useLocalClock";
// The pantry: ingredients the person has, with optional amounts, and the recipes they can make from them.
// Each recipe shows what the pantry certainly has, what to check (only a similar name), and what's missing, which can
// go straight onto the shopping list. Ingredients can also be added from a photo.
import { KitchenHeader, KitchenSheet } from "../ui/KitchenHeader";
import { UndoBar } from "../ui/UndoBar";
import { group_by_aisle } from "./aisles";
import { RecipePreview } from "./RecipePreview";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { type ComponentRef, useCallback, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { usePremium } from "../paywall/usePremium";
import { useApp } from "../AppContext";
import { all_candidates, open_candidate } from "../planner/candidates";
import { open_kitchen } from "../planner/kitchen";
import { pantry_keys, type PantryItem } from "../planner/pantryInventory";
import { best_matches, coverage_text, pantry_groups, use_soon_first, uses_soon, type RecipeMatch } from "../planner/pantryMatch";
import { use_soon } from "../health/produce";
import { ShoppingListFullError } from "../planner/shoppingList";
import { PantryPhoto } from "../planner/PantryPhoto";
import { ActionRow } from "../ui/ActionRow";
import type { Kind, SavedRecipe } from "../recipes/types";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { ListPlaceholder } from "../ui/ListPlaceholder";
import { SwipeRow } from "../ui/SwipeRow";
import { shape } from "../ui/shape";
import { SheetModal } from "../ui/SheetModal";
import { useSheetBottom } from "../ui/useKeyboardHeight";

const ingredient_line = (m: RecipeMatch["have"][number]) => m.ingredient.item;
// The best matches shown at once; the summary counts every match, so its number is never just the ones shown.

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function PantryView() {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { pantry, shopping, saved, set_current } = useApp();
  const { premium, require_premium } = usePremium();
  const [items, set_items] = useState<PantryItem[] | null>(null);
  const [recipes, set_recipes] = useState<SavedRecipe[]>([]);
  const [name, set_name] = useState("");
  const [editing, set_editing] = useState<PantryItem | null>(null);
  const [removed, set_removed] = useState<PantryItem | null>(null);
  const expire_undo = useCallback(() => set_removed(null), []);
  const [show_all, set_show_all] = useState<"ready" | "almost" | null>(null);
  const [kind, set_kind] = useState<Kind | null>(null);
  const [problem, set_problem] = useState<string | null>(null);
  const [note, set_note] = useState<string | null>(null);
  const [load_failed, set_load_failed] = useState(false);
  // Which matches show their Have / Check / Missing lists, and what "Add missing" just did for a recipe (shown on
  // that recipe's card, where the person tapped, with View list).
  const [open_details, set_open_details] = useState<string[]>([]);
  const [list_note, set_list_note] = useState<{ key: string; text: string } | null>(null);
  const name_input = useRef<ComponentRef<typeof TextInput>>(null);

  const { now, refresh: refresh_clock } = useLocalClock();
  const reload = useCallback(async () => {
    try {
      const [list, kept] = await Promise.all([pantry?.list() ?? [], saved.list()]);
      set_items(list);
      set_recipes(kept);
      set_load_failed(false);
    } catch {
      set_items((shown) => shown ?? []);
      set_load_failed(true);
    }
  }, [pantry, saved]);
  useFocusEffect(
    useCallback(() => {
      refresh_clock();
      void reload();
    }, [reload, refresh_clock]),
  );

  const keys = useMemo(() => pantry_keys(items ?? []), [items]);
  // Every match, for the summary; the list below shows the best of them for the chosen kind.
  const all_matches = useMemo(() => best_matches(all_candidates(recipes), keys, { limit: Infinity }), [recipes, keys]);
  const kind_matches = useMemo(() => all_matches.filter((m) => !kind || m.kind === kind), [all_matches, kind]);
  // "Use soon": produce that has been in the pantry its typical days. Ready and Almost recipes using it come first.
  const soon = useMemo(() => new Set((items ?? []).filter((i) => use_soon(i, now)).map((i) => i.name)), [items, now]);
  const groups = pantry_groups(kind_matches);
  const ready = use_soon_first(groups.ready, soon);
  const almost = use_soon_first(groups.almost, soon);

  const guard = async (work: () => Promise<void>) => {
    set_problem(null);
    set_note(null);
    try {
      await work();
    } catch (error) {
      set_problem((error as Error).message || "Something went wrong. Please try again.");
    }
  };
  const add = () =>
    guard(async () => {
      if (!pantry || !name.trim()) return;
      const result = await pantry.add({ name, quantity: "", unit: "" });
      set_items(result.items);
      if (result.duplicate) set_note(`${result.duplicate.name} was already in your pantry.`);
      set_name("");
    });
  // Each missing ingredient goes on the list once for this recipe: tapping again, or coming back later, adds nothing
  // that is already there (see add_missing). The answer shows on the recipe's card, with View list.
  const add_missing = async (m: RecipeMatch) => {
    set_problem(null);
    set_list_note(null);
    if (!shopping) return;
    try {
      if (!(await require_premium("planner"))) return;
      const { added, already } = await shopping.add_missing(
        m.missing.map((x) => x.ingredient),
        m.recipe.title,
      );
      const text = !added.length
        ? `The missing ${already.length === 1 ? "ingredient is" : "ingredients are"} already on your shopping list.`
        : `Added ${plural(added.length, "missing ingredient")} to your shopping list.${
            already.length ? ` ${already.length} ${already.length === 1 ? "was" : "were"} already on it.` : ""
          }`;
      set_list_note({ key: m.key, text });
    } catch (error) {
      set_problem(error instanceof ShoppingListFullError ? error.message : "Couldn't add to your shopping list. Please try again.");
    }
  };
  const toggle_details = (key: string) => set_open_details((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]));

  if (!items)
    return (
      <View style={styles.screen}>
        <ListPlaceholder label="Loading your pantry" thumbnail={false} />
      </View>
    );
  async function remove(item: PantryItem) {
    await guard(async () => {
      if (pantry) {
        set_items(await pantry.remove(item.id));
        set_removed(item);
      }
    });
  }
  async function mark_fresh(item: PantryItem) {
    await guard(async () => {
      if (pantry) {
        set_items(await pantry.mark_fresh(item.id));
        set_note(`${item.name} marked as fresh.`);
      }
    });
  }
  async function undo() {
    await guard(async () => {
      if (pantry && removed) {
        set_items(await pantry.restore(removed));
        set_removed(null);
      }
    });
  }
  function match_card(m: RecipeMatch) {
    const open = open_details.includes(m.key);
    const using = uses_soon(m, soon);
    const summary = `${coverage_text(m)}${m.missing.length ? `, ${m.missing.length} missing` : ""}${using.length ? `. Uses ${using.join(" and ")}, to use soon` : ""}`;
    return (
      <View key={m.key} style={[styles.match, { width: 240 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${m.recipe.title}. ${m.kind === "cocktail" ? "Drink" : "Meal"}. ${summary}`}
          onPress={() => void open_candidate(m, recipes, set_current)}
          style={{ minHeight: 44 }}
        >
          <RecipePreview candidate={m} saved={recipes} width={212} height={120} />
          <Text style={styles.matchTitle}>{m.recipe.title}</Text>
          <Text style={type.muted}>{m.missing.length ? `Missing: ${m.missing.map(ingredient_line).join(", ")}` : "Missing: nothing"}</Text>
          {!!m.maybe.length && <Text style={type.muted}>{`${m.maybe.length} to check`}</Text>}
          {!!using.length && <Text style={[type.muted, { color: colors.accentInk }]}>{`Uses ${using.join(" and ")}`}</Text>}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${open ? "Hide" : "Show"} ingredients for ${m.recipe.title}`}
          onPress={() => toggle_details(m.key)}
          style={styles.details}
        >
          <Text style={[type.body, { color: colors.accentInk }]}>{open ? "Hide ingredients" : "Show ingredients"}</Text>
        </Pressable>
        {open && (
          <View style={{ gap: 4 }}>
            <Text style={type.body}>{`Have: ${m.have.map(ingredient_line).join(", ")}`}</Text>
            {!!m.maybe.length && (
              <Text style={type.body}>{`To check: ${m.maybe.map((x) => `${x.ingredient.item} (you have ${x.with})`).join(", ")}`}</Text>
            )}
            <Text style={type.muted}>Check similar names and amounts before you cook.</Text>
          </View>
        )}
        {!!m.missing.length && (
          <ActionRow
            icon="add"
            title={premium === false ? "Add missing ingredients · Premium" : "Add missing ingredients"}
            onPress={() => void add_missing(m)}
          />
        )}
        {list_note?.key === m.key && (
          <View>
            <Notice>{list_note.text}</Notice>
            <ActionRow icon="list-outline" title="View shopping list" onPress={() => open_kitchen("list")} />
          </View>
        )}
      </View>
    );
  }
  function match_group(title: string, matches: RecipeMatch[], group: "ready" | "almost") {
    if (!matches.length) return null;
    return (
      <View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Text style={[type.heading, { flex: 1 }]} accessibilityRole="header">
            {title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`See all ${title.toLowerCase()} recipes`}
            onPress={() => set_show_all(group)}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <Text style={[type.body, { color: colors.accentInk }]}>See all</Text>
          </Pressable>
        </View>
        {/* "handled": with the keyboard still open after adding an ingredient, the first tap on a card must work. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 12 }}
          keyboardShouldPersistTaps="handled"
        >
          {matches.slice(0, 8).map(match_card)}
        </ScrollView>
      </View>
    );
  }
  return (
    <View style={styles.screen}>
      <ScrollView style={styles.screen} contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <KitchenHeader
          count={`${items.length} in your pantry`}
          help='Add ingredients by typing or from a photo. Tap one to change it; swipe left to remove it. Amounts are optional. Matches compare names, not quantities. "To check" means a similar name: check it before cooking.'
        />
        {load_failed && (
          <View>
            <Notice tone="error">{"Couldn't load your pantry. Nothing in it has been removed."}</Notice>
            <Button label="Try again" variant="secondary" onPress={() => void reload()} />
          </View>
        )}
        <View style={styles.row}>
          <TextInput
            ref={name_input}
            value={name}
            onChangeText={set_name}
            placeholder="Ingredient, e.g. eggs"
            placeholderTextColor={colors.muted}
            style={styles.input}
            accessibilityLabel="Ingredient"
            returnKeyType="done"
            onSubmitEditing={() => void add()}
            maxLength={80}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add to pantry"
            accessibilityState={{ disabled: !name.trim() }}
            disabled={!name.trim()}
            onPress={() => void add()}
            style={{
              width: 48,
              height: 48,
              borderRadius: shape.control,
              backgroundColor: colors.accent,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="add" size={24} color={colors.accentText} accessible={false} />
          </Pressable>
        </View>
        <PantryPhoto
          on_add_ingredients={(names) =>
            guard(async () => {
              if (!pantry) return;
              const result = await pantry.add_many(names);
              set_items(result.items);
              set_note(result.added ? `Added ${result.added} to your pantry.` : "Those are already in your pantry.");
            })
          }
          on_add_missing={(names, title) =>
            guard(async () => {
              await shopping?.add_ingredients(
                names.map((item) => ({ amount: "", unit: "", item })),
                title,
              );
              set_note(`Added what ${title} still needs to your shopping list.`);
            })
          }
        />

        {/* Messages and the summary sit below the form, so adding an ingredient never moves the box or the Add button
          under the person's finger (the summary appearing above it after the first item made the next tap miss). */}
        {problem && <Notice tone="error">{problem}</Notice>}
        {note && <Notice>{note}</Notice>}
        <Text style={type.heading} accessibilityRole="header">
          {`In your pantry (${items.length})`}
        </Text>
        {!items.length && !load_failed && (
          <View>
            <Text style={type.muted}>
              Nothing yet. Add what you have, by typing it or from a photo, and Relish shows the recipes you can make with it.
            </Text>
          </View>
        )}
        {group_by_aisle(items).map((group) => (
          <View key={group.aisle}>
            <Text style={type.heading} accessibilityRole="header">
              {group.aisle}
            </Text>
            {group.items.map((item) => (
              <SwipeRow key={item.id} on_delete={() => void remove(item)}>
                <View style={styles.item}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${[item.quantity, item.unit, item.name].filter(Boolean).join(" ")}`}
                    accessibilityHint="Changes its name or amount. Swipe left or use Delete to remove."
                    accessibilityActions={[{ name: "delete", label: "Delete" }]}
                    onAccessibilityAction={(event) => {
                      if (event.nativeEvent.actionName === "delete") void remove(item);
                    }}
                    onPress={() => set_editing(item)}
                    style={{ flex: 1, minHeight: 44, justifyContent: "center" }}
                  >
                    <Text style={type.body}>{item.name}</Text>
                    {!!(item.quantity || item.unit) && (
                      <Text style={type.muted}>{[item.quantity, item.unit].filter(Boolean).join(" ")}</Text>
                    )}
                  </Pressable>
                  {soon.has(item.name) && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${item.name}: use soon. Mark as fresh`}
                      accessibilityHint="Starts its use soon date again from today"
                      onPress={() => void mark_fresh(item)}
                      style={styles.soon}
                      testID={`use-soon-${item.id}`}
                    >
                      <Text style={[type.muted, { color: colors.accentInk, fontWeight: "600" }]}>Use soon</Text>
                    </Pressable>
                  )}
                  {/* Shows that the row opens. A screen reader has the row itself, so it skips this. */}
                  <Pressable
                    testID="pantry-open"
                    accessible={false}
                    importantForAccessibility="no"
                    onPress={() => set_editing(item)}
                    style={styles.open}
                  >
                    <Ionicons name="chevron-forward" size={18} color={colors.muted} accessible={false} />
                  </Pressable>
                </View>
              </SwipeRow>
            ))}
          </View>
        ))}

        <View>
          <View style={styles.matchesHeader}>
            <Text style={[type.heading, { flexGrow: 1, flexShrink: 1 }]} accessibilityRole="header">
              What you can make
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Find recipes in Explore"
              accessibilityHint="Opens Explore with Use my pantry enabled"
              onPress={() => router.navigate({ pathname: "/explore", params: { pantry: String(Date.now()) } })}
              style={styles.exploreLink}
            >
              <Text style={[type.body, { flexShrink: 1, textDecorationLine: "underline" }]}>Explore recipes</Text>
              <Ionicons name="arrow-forward" size={18} color={colors.muted} accessible={false} />
            </Pressable>
          </View>
          {!!items.length && (
            <>
              <SegmentedTabs
                accessibility_label="Recipe type"
                selected_key={kind ?? "all"}
                items={[
                  { key: "all", label: "All", accessibility_label: "All recipes" },
                  { key: "meal", label: "Meals", accessibility_label: "Meals" },
                  { key: "cocktail", label: "Drinks", accessibility_label: "Drinks" },
                ]}
                onSelect={(key) => set_kind(key === "all" ? null : (key as "meal" | "cocktail"))}
              />
              {!ready.length && !almost.length && (
                <Text style={type.muted}>Add a few more ingredients to find a recipe close to ready.</Text>
              )}
              {match_group("Ready to cook", ready, "ready")}
              {match_group("Almost there", almost, "almost")}
            </>
          )}
          {!items.length && <Text style={type.muted}>Add ingredients above to see recipes that use what you have.</Text>}
        </View>

        {editing && (
          <EditPantryItem
            item={editing}
            on_save={(input) =>
              guard(async () => {
                if (!pantry) return;
                set_items(await pantry.update(editing.id, input));
                set_editing(null);
              })
            }
            on_remove={() => {
              set_editing(null);
              void remove(editing);
            }}
            on_close={() => set_editing(null)}
          />
        )}
        {show_all && (
          <KitchenSheet title={show_all === "ready" ? "Ready to cook" : "Almost there"} on_close={() => set_show_all(null)}>
            {(show_all === "ready" ? ready : almost).map(match_card)}
          </KitchenSheet>
        )}
      </ScrollView>
      {removed && <UndoBar name={removed.name} on_undo={() => void undo()} on_expire={expire_undo} />}
    </View>
  );
}

function EditPantryItem({
  item,
  on_save,
  on_remove,
  on_close,
}: {
  item: PantryItem;
  on_remove: () => void;
  on_save: (input: { name: string; quantity: string; unit: string }) => void;
  on_close: () => void;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const bottom = useSheetBottom();
  const [name, set_name] = useState(item.name);
  const [quantity, set_quantity] = useState(item.quantity);
  const [unit, set_unit] = useState(item.unit);
  return (
    <SheetModal on_close={on_close}>
      <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={on_close} />
      <View style={[styles.sheet, { paddingBottom: bottom }]} accessibilityViewIsModal>
        <Text style={type.heading} accessibilityRole="header">
          Change ingredient
        </Text>
        <TextInput
          value={name}
          onChangeText={set_name}
          style={styles.input}
          accessibilityLabel="Ingredient"
          placeholderTextColor={colors.muted}
          maxLength={80}
        />
        <View style={styles.row}>
          <TextInput
            value={quantity}
            onChangeText={set_quantity}
            style={styles.input}
            accessibilityLabel="Amount, optional"
            placeholder="Amount"
            placeholderTextColor={colors.muted}
            maxLength={20}
          />
          <TextInput
            value={unit}
            onChangeText={set_unit}
            style={styles.input}
            accessibilityLabel="Unit, optional"
            placeholder="Unit"
            placeholderTextColor={colors.muted}
            maxLength={20}
          />
        </View>
        <Button label="Save" disabled={!name.trim()} onPress={() => on_save({ name, quantity, unit })} />
        <Button label="Remove from pantry" variant="secondary" onPress={on_remove} />
        <Button label="Cancel" variant="secondary" onPress={on_close} />
      </View>
    </SheetModal>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    matchesHeader: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12 },
    exploreLink: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "100%" },
    screen: { flex: 1, backgroundColor: colors.background },
    row: { flexDirection: "row", gap: 8, marginTop: 8, alignItems: "center" },
    input: {
      flex: 1,
      minHeight: 48,
      borderRadius: 14,
      backgroundColor: colors.surface,
      paddingHorizontal: 16,
      color: colors.text,
      fontSize: 16,
    },
    item: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    match: { marginTop: 12, padding: 16, borderRadius: 16, backgroundColor: colors.surface, gap: 4 },
    matchTitle: { color: colors.text, fontSize: 18, lineHeight: 24, fontWeight: "700" },
    details: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
    iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    open: { width: 32, minHeight: 44, alignItems: "flex-end", justifyContent: "center" },
    soon: { minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: 8 },
    backdrop: { flex: 1, backgroundColor: colors.scrim },
    sheet: { backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 8 },
  });
