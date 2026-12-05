// The "Choose ingredients" sheet: the recipe's ingredients for the version and servings on screen, with what's missing
// already ticked. The shopping list only changes when the person taps "Add N ingredients"; Cancel changes nothing.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { choice_note, confirm_label, type IngredientChoice } from "./ingredientChoices";

type Props = {
  title: string;
  servings: number;
  /** null while the Pantry and list are being read. */
  choices: IngredientChoice[] | null;
  /** Reading the Pantry or list failed: shown with Try again instead of the choices. */
  load_problem: string | null;
  on_retry: () => void;
  /** Adding failed: shown above the buttons, with the choices kept so the person can try again. */
  problem: string | null;
  busy: boolean;
  on_confirm: (chosen: IngredientChoice[]) => void;
  on_cancel: () => void;
};

export function ChooseIngredientsSheet({ title, servings, choices, load_problem, on_retry, problem, busy, on_confirm, on_cancel }: Props) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  // The starting selection comes from the choices (the parent remounts this sheet when they arrive); after that the
  // person's own taps decide.
  const [picked, set_picked] = useState<Set<number>>(() => new Set((choices ?? []).filter((c) => c.selected).map((c) => c.index)));
  const selected = picked;
  const count = choices ? choices.filter((c) => selected.has(c.index)).length : 0;
  const toggle = (index: number) =>
    set_picked((now) => {
      const next = new Set(now);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  const all_selected = !!choices?.length && count === choices.length;
  return (
    <Modal transparent visible animationType="slide" onRequestClose={on_cancel} statusBarTranslucent>
      <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Cancel" onPress={on_cancel} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal>
        <Text style={type.heading} accessibilityRole="header">
          Choose ingredients
        </Text>
        <Text style={type.muted} numberOfLines={2}>
          {`${title} · amounts for ${servings} ${servings === 1 ? "serving" : "servings"}`}
        </Text>
        {load_problem ? (
          <View style={{ gap: 8, paddingVertical: 12 }}>
            <Notice tone="error">{load_problem}</Notice>
            <Button label="Try again" variant="secondary" onPress={on_retry} />
          </View>
        ) : !choices ? (
          <Notice>Checking your Pantry and shopping list…</Notice>
        ) : choices.length === 0 ? (
          <Notice>This recipe has nothing to buy.</Notice>
        ) : (
          <>
            <View style={styles.toolbar}>
              <Text style={type.muted}>{`${count} of ${choices.length} selected`}</Text>
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => set_picked(all_selected ? new Set() : new Set(choices.map((c) => c.index)))}
              >
                <Text style={styles.link}>{all_selected ? "Clear all" : "Select all"}</Text>
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
              {choices.map((choice) => (
                <ChoiceRow key={choice.index} choice={choice} checked={selected.has(choice.index)} on_toggle={() => toggle(choice.index)} />
              ))}
            </ScrollView>
          </>
        )}
        {problem && <Notice tone="error">{problem}</Notice>}
        <View style={{ gap: 8, marginTop: 8 }}>
          <Button
            label={confirm_label(count)}
            busy={busy}
            disabled={count === 0 || busy || !choices}
            onPress={() => choices && on_confirm(choices.filter((c) => selected.has(c.index)))}
          />
          <Button label="Cancel" variant="secondary" disabled={busy} onPress={on_cancel} />
        </View>
      </View>
    </Modal>
  );
}

function ChoiceRow({ choice, checked, on_toggle }: { choice: IngredientChoice; checked: boolean; on_toggle: () => void }) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const note = choice_note(choice);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={note ? `${choice.label}. ${note}` : choice.label}
      onPress={on_toggle}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
    >
      <Ionicons
        name={checked ? "checkbox" : "square-outline"}
        size={24}
        color={checked ? colors.accentInk : colors.muted}
        accessible={false}
      />
      <View style={{ flex: 1 }}>
        <Text style={type.body}>{choice.label}</Text>
        {note && <Text style={type.muted}>{note}</Text>}
      </View>
    </Pressable>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
    sheet: { backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 6 },
    toolbar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 8 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 6 },
    link: { color: colors.accentInk, fontSize: 15, fontWeight: "700" },
  });
