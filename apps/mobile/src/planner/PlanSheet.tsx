// Chooses a day (the next four weeks) and a meal, to add a recipe to the meal plan or move one already on it.
// `inline` shows it in place instead of as a pop-up: on the recipe screen a pop-up never appears (see PR #118).
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Chip, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { day_label, days_ahead, MEAL_LABELS, MEALS, type Meal, type PlanTarget } from "./mealPlan";

export function PlanSheet({
  title,
  action,
  initial,
  problem,
  busy,
  on_choose,
  on_close,
  inline = false,
}: {
  /** What is being planned, e.g. the recipe's name. */
  title: string;
  /** The button: "Add to plan" or "Move here". */
  action: string;
  initial: PlanTarget;
  problem?: string | null;
  busy?: boolean;
  on_choose: (target: PlanTarget) => void;
  on_close: () => void;
  inline?: boolean;
}) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  const today = new Date();
  const days = days_ahead(today, 28);
  const [day, set_day] = useState(days.includes(initial.day) ? initial.day : days[0]);
  const [meal, set_meal] = useState<Meal>(initial.meal);
  const content = (
    <View style={inline ? styles.inline : [styles.sheet, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal={!inline}>
      <Text style={type.heading} accessibilityRole="header">
        {action}
      </Text>
      <Text style={type.muted} numberOfLines={2}>
        {title}
      </Text>
      <Text style={[type.body, { marginTop: 10 }]}>Day</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} accessibilityLabel="Day">
        {days.map((d) => (
          <Chip key={d} label={day_label(d, today)} selected={d === day} onPress={() => set_day(d)} />
        ))}
      </ScrollView>
      <Text style={[type.body, { marginTop: 6 }]}>Meal</Text>
      <View style={[styles.row, { flexWrap: "wrap" }]} accessibilityLabel="Meal">
        {MEALS.map((m) => (
          <Chip key={m} label={MEAL_LABELS[m]} selected={m === meal} onPress={() => set_meal(m)} />
        ))}
      </View>
      {problem && <Notice tone="error">{problem}</Notice>}
      <Button label={`${action}: ${day_label(day, today)}, ${MEAL_LABELS[meal]}`} busy={busy} onPress={() => on_choose({ day, meal })} />
      <Button label="Cancel" variant="secondary" onPress={on_close} />
    </View>
  );
  if (inline) return content;
  return (
    <Modal transparent visible animationType="slide" onRequestClose={on_close} statusBarTranslucent>
      <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={on_close} />
      {content}
    </Modal>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
    sheet: { backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 4 },
    row: { flexDirection: "row", gap: 8, paddingVertical: 6 },
    inline: { marginTop: 12, padding: 14, borderRadius: 16, backgroundColor: colors.surface, gap: 4 },
  });
