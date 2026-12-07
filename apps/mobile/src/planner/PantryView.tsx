// The pantry (Premium): ingredients the person has, with optional amounts, and the recipes they can make from them.
// Each recipe shows what the pantry certainly has, what to check (only a similar name), and what's missing, which can
// go straight onto the shopping list. Ingredients can also be added from a photo.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { type ComponentRef, useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../AppContext";
import { all_candidates, open_candidate } from "../planner/candidates";
import { open_kitchen } from "../planner/kitchen";
import { pantry_keys, type PantryItem } from "../planner/pantryInventory";
import { best_matches, coverage_text, type RecipeMatch } from "../planner/pantryMatch";
import { ShoppingListFullError } from "../planner/shoppingList";
import { PantryPhoto } from "../planner/PantryPhoto";
import { ActionRow } from "../ui/ActionRow";
import type { Kind, SavedRecipe } from "../recipes/types";
import { Button, Chip, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";

const ingredient_line = (m: RecipeMatch["have"][number]) => m.ingredient.item;
// The best matches shown at once; the summary counts every match, so its number is never just the ones shown.
const MAX_SHOWN = 30;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function PantryView() {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { pantry, shopping, saved, set_current } = useApp();
  const [items, set_items] = useState<PantryItem[] | null>(null);
  const [recipes, set_recipes] = useState<SavedRecipe[]>([]);
  const [name, set_name] = useState("");
  const [quantity, set_quantity] = useState("");
  const [unit, set_unit] = useState("");
  const [editing, set_editing] = useState<PantryItem | null>(null);
  const [kind, set_kind] = useState<Kind | null>(null);
  const [problem, set_problem] = useState<string | null>(null);
  const [note, set_note] = useState<string | null>(null);
  const [load_failed, set_load_failed] = useState(false);
  // Which matches show their Have / Check / Missing lists, and what "Add missing" just did for a recipe (shown on
  // that recipe's card, where the person tapped, with View list).
  const [open_details, set_open_details] = useState<string[]>([]);
  const [list_note, set_list_note] = useState<{ key: string; text: string } | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const name_input = useRef<ComponentRef<typeof TextInput>>(null);
  const matches_at = useRef(0);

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
      void reload();
    }, [reload]),
  );

  const keys = useMemo(() => pantry_keys(items ?? []), [items]);
  // Every match, for the summary; the list below shows the best of them for the chosen kind.
  const all_matches = useMemo(() => best_matches(all_candidates(recipes), keys, { limit: Infinity }), [recipes, keys]);
  const kind_matches = useMemo(() => all_matches.filter((m) => !kind || m.kind === kind), [all_matches, kind]);
  const matches = kind_matches.slice(0, MAX_SHOWN);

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
      const result = await pantry.add({ name, quantity, unit });
      set_items(result.items);
      if (result.duplicate)
        set_note(`${result.duplicate.name} was already in your pantry${quantity.trim() ? ", so its amount was updated" : ""}.`);
      set_name("");
      set_quantity("");
      set_unit("");
    });
  // Each missing ingredient goes on the list once for this recipe: tapping again, or coming back later, adds nothing
  // that is already there (see add_missing). The answer shows on the recipe's card, with View list.
  const add_missing = async (m: RecipeMatch) => {
    set_problem(null);
    set_list_note(null);
    if (!shopping) return;
    try {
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
      <View style={[styles.screen, { justifyContent: "center" }]}>
        <ActivityIndicator size="large" color={colors.accentInk} accessibilityLabel="Loading your pantry" />
      </View>
    );
  const view_list = (
    <Button label="View shopping list" variant="secondary" hint="Opens your shopping list" onPress={() => open_kitchen("list")} />
  );
  return (
    <ScrollView
      ref={scroll}
      style={styles.screen}
      contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={type.muted}>Keep track of what you have, and see what you can make with it.</Text>
      {load_failed && (
        <View>
          <Notice tone="error">{"Couldn't load your pantry. Nothing in it has been removed."}</Notice>
          <Button label="Try again" variant="secondary" onPress={() => void reload()} />
        </View>
      )}
      <TextInput
        ref={name_input}
        value={name}
        onChangeText={set_name}
        placeholder="Ingredient, e.g. eggs"
        placeholderTextColor={colors.muted}
        style={[styles.input, { marginTop: 14 }]}
        accessibilityLabel="Ingredient"
        returnKeyType="done"
        onSubmitEditing={() => void add()}
        maxLength={80}
      />
      <View style={styles.row}>
        <TextInput
          value={quantity}
          onChangeText={set_quantity}
          placeholder="Amount (optional)"
          placeholderTextColor={colors.muted}
          style={styles.input}
          accessibilityLabel="Amount, optional"
          maxLength={20}
        />
        <TextInput
          value={unit}
          onChangeText={set_unit}
          placeholder="Unit (optional)"
          placeholderTextColor={colors.muted}
          style={styles.input}
          accessibilityLabel="Unit, optional"
          maxLength={20}
        />
      </View>
      <Button label="Add to pantry" disabled={!name.trim()} onPress={() => void add()} />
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
      {/* The summary is the way to the matches: one tappable row instead of a summary plus a button. */}
      {!!items.length &&
        (all_matches.length ? (
          <ActionRow
            icon="restaurant-outline"
            title={`${plural(all_matches.length, "recipe")} you can make`}
            detail={`From your ${plural(items.length, "ingredient")}`}
            hint="Scrolls to the recipes that use your ingredients"
            onPress={() => scroll.current?.scrollTo({ y: matches_at.current, animated: true })}
          />
        ) : (
          <View style={styles.summary}>
            <Text style={[type.body, { fontWeight: "600" }]}>{`${plural(items.length, "ingredient")} · no recipe matches yet`}</Text>
          </View>
        ))}

      <Text style={type.heading} accessibilityRole="header">
        {`In your pantry (${items.length})`}
      </Text>
      {!items.length && !load_failed && (
        <View>
          <Text style={type.muted}>
            Nothing yet. Add what you have, by typing it or from a photo, and Relish shows the recipes you can make with it.
          </Text>
          <Button label="Add your first ingredient" variant="secondary" onPress={() => name_input.current?.focus()} />
        </View>
      )}
      {items.map((item) => (
        <View key={item.id} style={styles.item}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Edit ${[item.quantity, item.unit, item.name].filter(Boolean).join(" ")}`}
            onPress={() => set_editing(item)}
            style={{ flex: 1 }}
          >
            <Text style={type.body}>{item.name}</Text>
            {!!(item.quantity || item.unit) && <Text style={type.muted}>{[item.quantity, item.unit].filter(Boolean).join(" ")}</Text>}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${item.name}`}
            onPress={() => void guard(async () => set_items((await pantry?.remove(item.id)) ?? items))}
            style={styles.iconButton}
          >
            <Ionicons name="close" size={20} color={colors.muted} />
          </Pressable>
        </View>
      ))}

      {!!items.length && (
        <View onLayout={(event) => (matches_at.current = event.nativeEvent.layout.y)}>
          <Text style={type.heading} accessibilityRole="header">
            What you can make
          </Text>
          <View style={styles.row} accessibilityRole="tablist">
            <Chip label="All" selected={kind === null} onPress={() => set_kind(null)} />
            <Chip label="Meals" selected={kind === "meal"} onPress={() => set_kind("meal")} />
            <Chip label="Drinks" selected={kind === "cocktail"} onPress={() => set_kind("cocktail")} />
          </View>
          {!matches.length && (
            <Text style={type.muted}>
              {all_matches.length
                ? `No ${kind === "cocktail" ? "drinks" : "meals"} use what's in your pantry yet.`
                : "No recipes use what's in your pantry yet. Add a few more ingredients."}
            </Text>
          )}
          {!!matches.length && (
            <Text style={type.muted}>
              {
                'Counts compare ingredient names, not amounts. "To check" means your pantry has something with a similar name; make sure it\'s the same thing before you cook.'
              }
            </Text>
          )}
          {kind_matches.length > matches.length && (
            <Text style={type.muted}>{`Showing the best ${matches.length} of ${kind_matches.length}.`}</Text>
          )}
          {matches.map((m) => {
            const total = m.have.length + m.maybe.length + m.missing.length;
            const open = open_details.includes(m.key);
            const summary = `${coverage_text(m)}${m.missing.length ? `, ${m.missing.length} missing` : ""}`;
            return (
              <View key={m.key} style={styles.match}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${m.recipe.title}. ${m.kind === "cocktail" ? "Drink" : "Meal"}. ${summary}`}
                  onPress={() => void open_candidate(m, recipes, set_current)}
                >
                  <Text style={styles.matchTitle}>{m.recipe.title}</Text>
                  <Text style={[type.body, { marginTop: 2 }]}>{`${m.kind === "cocktail" ? "Drink" : "Meal"} · ${summary}`}</Text>
                </Pressable>
                <View style={styles.bar} accessible={false}>
                  <View style={{ flex: m.have.length, backgroundColor: colors.accentInk }} />
                  <View style={{ flex: m.maybe.length, backgroundColor: colors.muted }} />
                  <View style={{ flex: Math.max(total - m.have.length - m.maybe.length, 0), backgroundColor: colors.border }} />
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  accessibilityLabel={`${open ? "Hide" : "Show"} ingredients for ${m.recipe.title}`}
                  onPress={() => toggle_details(m.key)}
                  style={styles.details}
                >
                  <Text style={[type.body, { color: colors.accentInk, fontWeight: "600" }]}>
                    {open ? "Hide ingredients" : "Show ingredients"}
                  </Text>
                  <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={colors.accentInk} accessible={false} />
                </Pressable>
                {open && (
                  <View style={{ gap: 4 }}>
                    <Text style={type.body}>{`Have: ${m.have.map(ingredient_line).join(", ")}`}</Text>
                    {!!m.maybe.length && (
                      <Text style={type.body}>
                        {`To check: ${m.maybe.map((x) => `${x.ingredient.item} (you have ${x.with})`).join(", ")}`}
                      </Text>
                    )}
                    <Text style={type.body}>
                      {m.missing.length ? `Missing: ${m.missing.map(ingredient_line).join(", ")}` : "Missing: nothing"}
                    </Text>
                  </View>
                )}
                {!!m.missing.length && <Button label="Add missing ingredients" variant="secondary" onPress={() => void add_missing(m)} />}
                {list_note?.key === m.key && (
                  <View>
                    <Notice>{list_note.text}</Notice>
                    {view_list}
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}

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
          on_close={() => set_editing(null)}
        />
      )}
    </ScrollView>
  );
}

function EditPantryItem({
  item,
  on_save,
  on_close,
}: {
  item: PantryItem;
  on_save: (input: { name: string; quantity: string; unit: string }) => void;
  on_close: () => void;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  const [name, set_name] = useState(item.name);
  const [quantity, set_quantity] = useState(item.quantity);
  const [unit, set_unit] = useState(item.unit);
  return (
    <Modal transparent visible animationType="slide" onRequestClose={on_close} statusBarTranslucent>
      <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={on_close} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal>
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
        <Button label="Cancel" variant="secondary" onPress={on_close} />
      </View>
    </Modal>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    row: { flexDirection: "row", gap: 8, marginTop: 8, alignItems: "center" },
    input: {
      flex: 1,
      minHeight: 48,
      borderRadius: 14,
      backgroundColor: colors.surface,
      paddingHorizontal: 14,
      color: colors.text,
      fontSize: 16,
    },
    item: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    match: { marginTop: 12, padding: 14, borderRadius: 16, backgroundColor: colors.surface, gap: 4 },
    matchTitle: { color: colors.text, fontSize: 18, lineHeight: 24, fontWeight: "700" },
    bar: { flexDirection: "row", height: 6, borderRadius: 3, overflow: "hidden", marginTop: 6, gap: 2 },
    details: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
    summary: { marginTop: 12, padding: 14, borderRadius: 16, backgroundColor: colors.surface },
    iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
    sheet: { backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 6 },
  });
