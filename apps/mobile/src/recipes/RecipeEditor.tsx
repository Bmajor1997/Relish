// The recipe editor: title, servings, ingredients with their amounts, and steps. Editing is free and uses no AI.
// Rows can be added and removed; nothing is saved until the person taps Save, and problems are listed above it.
import Ionicons from "@expo/vector-icons/Ionicons";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { LIMITS, draft_problems, type RecipeDraft } from "./personalRecipe";

type Props = {
  initial: RecipeDraft;
  save_label: string;
  busy: boolean;
  /** A problem from saving (a title already used, the free limit), shown with the form's own problems. */
  problem: string | null;
  on_save: (draft: RecipeDraft) => void;
  on_cancel: () => void;
  /** Shown above the buttons with the draft as it is now, such as the suggestion to Relish for a personal copy. */
  footer?: (draft: RecipeDraft) => ReactNode;
};

export function RecipeEditor({ initial, save_label, busy, problem, on_save, on_cancel, footer }: Props) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [draft, set_draft] = useState<RecipeDraft>(initial);
  const [tried, set_tried] = useState(false);
  const problems = draft_problems(draft);
  const patch = (next: Partial<RecipeDraft>) => set_draft((d) => ({ ...d, ...next }));
  const set_ingredient = (i: number, field: "amount" | "unit" | "item", value: string) =>
    set_draft((d) => ({ ...d, ingredients: d.ingredients.map((row, j) => (j === i ? { ...row, [field]: value } : row)) }));
  const set_step = (i: number, value: string) => set_draft((d) => ({ ...d, steps: d.steps.map((s, j) => (j === i ? value : s)) }));
  const save = () => {
    set_tried(true);
    if (!problems.length) on_save(draft);
  };
  const yield_label = draft.kind === "cocktail" ? "Drinks" : "Servings";

  return (
    <View style={{ gap: 10 }}>
      <Text style={type.label}>TITLE</Text>
      <TextInput
        accessibilityLabel="Recipe title"
        value={draft.title}
        onChangeText={(title) => patch({ title })}
        maxLength={LIMITS.title}
        style={styles.input}
        placeholderTextColor={colors.muted}
        placeholder="Recipe title"
      />
      <Text style={type.label}>{yield_label.toUpperCase()}</Text>
      <TextInput
        accessibilityLabel={yield_label}
        value={draft.servings}
        onChangeText={(servings) => patch({ servings: servings.replace(/[^0-9]/g, "") })}
        keyboardType="number-pad"
        maxLength={3}
        style={[styles.input, { width: 96 }]}
      />

      <Text style={type.heading} accessibilityRole="header">
        Ingredients
      </Text>
      <Text style={type.muted}>Amount, unit and ingredient, such as “2 · cups · cooked rice”. Leave amount and unit blank if none.</Text>
      {draft.ingredients.map((row, i) => (
        <View key={i} style={styles.ingredientRow}>
          <TextInput
            accessibilityLabel={`Ingredient ${i + 1} amount`}
            value={row.amount}
            onChangeText={(v) => set_ingredient(i, "amount", v)}
            placeholder="Amount"
            placeholderTextColor={colors.muted}
            maxLength={LIMITS.amount}
            style={[styles.input, styles.amount]}
          />
          <TextInput
            accessibilityLabel={`Ingredient ${i + 1} unit`}
            value={row.unit}
            onChangeText={(v) => set_ingredient(i, "unit", v)}
            placeholder="Unit"
            placeholderTextColor={colors.muted}
            maxLength={LIMITS.unit}
            style={[styles.input, styles.unit]}
          />
          <TextInput
            accessibilityLabel={`Ingredient ${i + 1}`}
            value={row.item}
            onChangeText={(v) => set_ingredient(i, "item", v)}
            placeholder="Ingredient"
            placeholderTextColor={colors.muted}
            maxLength={LIMITS.item}
            style={[styles.input, { flex: 1, minWidth: 140 }]}
          />
          <RemoveButton
            label={`Remove ingredient ${i + 1}${row.item.trim() ? `, ${row.item.trim()}` : ""}`}
            on_press={() => set_draft((d) => ({ ...d, ingredients: d.ingredients.filter((_, j) => j !== i) }))}
          />
        </View>
      ))}
      <Button
        label="Add an ingredient"
        variant="secondary"
        disabled={draft.ingredients.length >= LIMITS.ingredients}
        onPress={() => set_draft((d) => ({ ...d, ingredients: [...d.ingredients, { amount: "", unit: "", item: "" }] }))}
      />

      <Text style={type.heading} accessibilityRole="header">
        Steps
      </Text>
      {draft.steps.map((step, i) => (
        <View key={i} style={styles.stepRow}>
          <Text style={styles.stepNumber}>{String(i + 1).padStart(2, "0")}</Text>
          <TextInput
            accessibilityLabel={`Step ${i + 1}`}
            value={step}
            onChangeText={(v) => set_step(i, v)}
            multiline
            textAlignVertical="top"
            maxLength={LIMITS.step}
            style={[styles.input, { flex: 1, minHeight: 72 }]}
          />
          <RemoveButton
            label={`Remove step ${i + 1}`}
            on_press={() => set_draft((d) => ({ ...d, steps: d.steps.filter((_, j) => j !== i) }))}
          />
        </View>
      ))}
      <Button
        label="Add a step"
        variant="secondary"
        disabled={draft.steps.length >= LIMITS.steps}
        onPress={() => set_draft((d) => ({ ...d, steps: [...d.steps, ""] }))}
      />

      {footer?.(draft)}
      {tried && problems.length > 0 && <Notice tone="error">{problems.join(" ")}</Notice>}
      {problem && <Notice tone="error">{problem}</Notice>}
      <Button label={save_label} busy={busy} disabled={busy} onPress={save} />
      <Button label="Cancel" variant="secondary" disabled={busy} onPress={on_cancel} />
      <Text style={type.muted}>Editing is free and uses no AI credits.</Text>
    </View>
  );
}

function RemoveButton({ label, on_press }: { label: string; on_press: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={on_press}
      style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
    >
      <Ionicons name="close-circle-outline" size={22} color={colors.muted} />
    </Pressable>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    input: {
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: 12,
      paddingVertical: 8,
      color: colors.text,
      fontSize: 16,
    },
    ingredientRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
    amount: { width: 76 },
    unit: { width: 84 },
    stepRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
    stepNumber: { color: colors.accentInk, fontSize: 16, fontWeight: "700", width: 26, paddingTop: 14 },
  });
