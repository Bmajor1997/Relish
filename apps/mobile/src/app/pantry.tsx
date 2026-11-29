// The pantry (Premium): ingredients the person has, with optional amounts, and the recipes they can make from them.
// Each recipe shows what the pantry certainly has, what to check (only a similar name), and what's missing, which can
// go straight onto the shopping list. Ingredients can also be added from a photo.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../AppContext";
import { PremiumGate } from "../paywall/PremiumGate";
import { all_candidates, open_candidate } from "../planner/candidates";
import { pantry_keys, type PantryItem } from "../planner/pantryInventory";
import { best_matches, coverage_text, type RecipeMatch } from "../planner/pantryMatch";
import { PantryPhoto } from "../planner/PantryPhoto";
import type { Kind, SavedRecipe } from "../recipes/types";
import { Button, Chip, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";

export default function PantryScreen() {
  return (
    <PremiumGate reason="pantry" kept="Your pantry stays on this phone and comes back when Premium is on.">
      <PantryView />
    </PremiumGate>
  );
}

const ingredient_line = (m: RecipeMatch["have"][number]) => m.ingredient.item;

function PantryView() {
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

  const reload = useCallback(async () => {
    const [list, kept] = await Promise.all([pantry?.list() ?? [], saved.list()]);
    set_items(list);
    set_recipes(kept);
  }, [pantry, saved]);
  useFocusEffect(
    useCallback(() => {
      reload().catch(() => {
        set_items([]);
        set_problem("Couldn't load your pantry. Please try again.");
      });
    }, [reload]),
  );

  const keys = useMemo(() => pantry_keys(items ?? []), [items]);
  const matches = useMemo(() => best_matches(all_candidates(recipes), keys, { kind }), [recipes, keys, kind]);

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
  const add_missing = (m: RecipeMatch) =>
    guard(async () => {
      if (!shopping) return;
      await shopping.add_ingredients(
        m.missing.map((x) => x.ingredient),
        m.recipe.title,
      );
      set_note(
        `Added ${m.missing.length} missing ${m.missing.length === 1 ? "ingredient" : "ingredients"} for ${m.recipe.title} to your shopping list.`,
      );
    });

  if (!items)
    return (
      <View style={[styles.screen, { justifyContent: "center" }]}>
        <ActivityIndicator size="large" color={colors.accentInk} accessibilityLabel="Loading your pantry" />
      </View>
    );
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Text style={type.muted}>Keep track of what you have, and see what you can make with it.</Text>
      {problem && <Notice tone="error">{problem}</Notice>}
      {note && <Notice>{note}</Notice>}

      <TextInput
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

      <Text style={type.heading} accessibilityRole="header">
        {`In your pantry (${items.length})`}
      </Text>
      {!items.length && <Text style={type.muted}>Nothing yet. Add what you have, and Relish shows recipes you can make.</Text>}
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
            hitSlop={8}
            onPress={() => void guard(async () => set_items((await pantry?.remove(item.id)) ?? items))}
          >
            <Ionicons name="close" size={20} color={colors.muted} />
          </Pressable>
        </View>
      ))}

      <Text style={type.heading} accessibilityRole="header">
        What you can make
      </Text>
      <View style={styles.row} accessibilityRole="tablist">
        <Chip label="All" selected={kind === null} onPress={() => set_kind(null)} />
        <Chip label="Meals" selected={kind === "meal"} onPress={() => set_kind("meal")} />
        <Chip label="Drinks" selected={kind === "cocktail"} onPress={() => set_kind("cocktail")} />
      </View>
      {!!items.length && !matches.length && (
        <Text style={type.muted}>{"No recipes use what's in your pantry yet. Add a few more ingredients."}</Text>
      )}
      {!!matches.length && (
        <Text style={type.muted}>
          {'"Check" means your pantry has something with a similar name; make sure it\'s the same thing before you cook.'}
        </Text>
      )}
      {matches.map((m) => (
        <View key={m.key} style={styles.match}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${m.recipe.title}. ${coverage_text(m)}`}
            onPress={() => void open_candidate(m, recipes, set_current)}
          >
            <Text style={[type.body, { fontWeight: "600" }]}>{m.recipe.title}</Text>
            <Text style={type.muted}>{`${m.kind === "cocktail" ? "Drink" : "Meal"} · ${coverage_text(m)}`}</Text>
          </Pressable>
          <Text style={type.body}>{`Have: ${m.have.map(ingredient_line).join(", ")}`}</Text>
          {!!m.maybe.length && (
            <Text style={type.body}>{`Check: ${m.maybe.map((x) => `${x.ingredient.item} (you have ${x.with})`).join(", ")}`}</Text>
          )}
          <Text style={type.body}>{m.missing.length ? `Missing: ${m.missing.map(ingredient_line).join(", ")}` : "Missing: nothing"}</Text>
          {!!m.missing.length && <Button label="Add missing to my list" variant="secondary" onPress={() => void add_missing(m)} />}
        </View>
      ))}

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
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
    sheet: { backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 6 },
  });
