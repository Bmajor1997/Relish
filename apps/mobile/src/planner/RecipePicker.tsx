// Picks one recipe, from Saved or from Relish's whole library, for the meal planner and the shopping list.
// The sheet rises above the keyboard while you search: Android draws this pop-up edge to edge, so its window doesn't
// shrink for the keyboard on its own, and the whole sheet used to sit hidden behind it.
import { useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { filter_by_words } from "../recipes/textSearch";
import type { SavedRecipe } from "../recipes/types";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { Button, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { library_candidates, saved_candidates } from "./candidates";
import type { Candidate } from "./pantryMatch";
import { health_facts } from "../health/facts";
import { goal_score, tilt_by_goals } from "../health/goals";
import { useHealthSettings } from "../health/useHealth";
import { pressed_style } from "../ui/pressed";

const MAX_SHOWN = 60;

export function RecipePicker({
  title,
  items,
  on_pick,
  on_close,
}: {
  title: string;
  /** The account's Saved recipes. */
  items: SavedRecipe[];
  on_pick: (candidate: Candidate) => void;
  on_close: () => void;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  const [query, set_query] = useState("");
  const [source, set_source] = useState<"saved" | "library">(items.length ? "saved" : "library");
  const { goals } = useHealthSettings();
  const shown = useMemo(() => {
    const all = source === "saved" ? saved_candidates(items) : library_candidates();
    // Suggestions lean gently toward the person's health goals; with none, or while searching, the order is unchanged.
    const list = goals.length && !query.trim() ? tilt_by_goals(all, (c) => goal_score(health_facts(c.recipe, c.kind), goals)) : all;
    // Word-aware, as in Explore and Saved (textSearch.ts): "gin" finds gin, not ginger.
    return filter_by_words(list, query, (c) => [c.recipe.title, ...c.recipe.ingredients.map((i) => i.item)].join(" ")).slice(0, MAX_SHOWN);
  }, [items, query, source, goals]);
  return (
    <Modal transparent visible animationType="slide" onRequestClose={on_close} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={on_close} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal>
          <Text style={type.heading} accessibilityRole="header">
            {title}
          </Text>
          <SegmentedTabs
            accessibility_label="Recipe source"
            selected_key={source}
            onSelect={(key) => set_source(key as "saved" | "library")}
            items={[
              { key: "saved", label: "Saved", accessibility_label: "Saved" },
              { key: "library", label: "All recipes", accessibility_label: "All recipes" },
            ]}
          />
          <TextInput
            value={query}
            onChangeText={set_query}
            placeholder={source === "saved" ? "Search your recipes" : "Search Relish's recipes"}
            placeholderTextColor={colors.muted}
            style={styles.input}
            accessibilityLabel="Search recipes"
            autoCorrect={false}
          />
          <FlatList
            data={shown}
            keyExtractor={(c) => `${c.saved_id ?? c.bundled_id ?? ""}|${c.recipe.title}`}
            // Shrinks on a short screen or above the keyboard, so the search box and Cancel stay in view.
            style={{ maxHeight: 340, flexShrink: 1 }}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Choose ${item.recipe.title}`}
                onPress={() => on_pick(item)}
                style={({ pressed }) => [styles.row, pressed_style(pressed)]}
              >
                <Text style={[type.body, { flex: 1 }]}>{item.recipe.title}</Text>
                <Text style={type.muted}>{item.kind === "cocktail" ? "Drink" : "Meal"}</Text>
              </Pressable>
            )}
            ListEmptyComponent={
              <Text style={[type.muted, { paddingVertical: 12 }]}>
                {source === "saved" && !items.length ? "Nothing in Saved yet. Try All recipes." : "No recipes match that search."}
              </Text>
            }
          />
          <Button label="Cancel" variant="secondary" onPress={on_close} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    fill: { flex: 1 },
    backdrop: { flex: 1, minHeight: 24, backgroundColor: "rgba(0,0,0,0.45)" },
    sheet: { flexShrink: 1, backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 8 },
    tabs: { flexDirection: "row", gap: 8 },
    input: { minHeight: 48, borderRadius: 14, backgroundColor: colors.surface, paddingHorizontal: 16, color: colors.text, fontSize: 16 },
    row: {
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 12,
    },
  });
