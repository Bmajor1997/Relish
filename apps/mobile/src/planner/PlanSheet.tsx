// Chooses a day (the next four weeks) and a meal, to add a recipe to the meal plan or move one already on it.
// `inline` shows it in place instead of as a pop-up: on the recipe screen a pop-up never appears (see PR #118).
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { PlanDays } from "./PlanDays";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { day_label, MEAL_LABELS, MEALS, plan_days, type Meal, type PlanTarget } from "./mealPlan";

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
  const days = plan_days(today);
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
      <Text style={[type.body, { marginTop: 12 }]}>Day</Text>
      <PlanDays days={days} day={day} onSelect={set_day} today={today} />
      <Text style={[type.body, { marginTop: 8 }]}>Meal</Text>
      <SegmentedTabs
        accessibility_label="Meal"
        selected_key={meal}
        onSelect={(key) => set_meal(key as Meal)}
        items={MEALS.map((key) => ({ key, label: MEAL_LABELS[key], accessibility_label: MEAL_LABELS[key] }))}
      />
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
    row: { flexDirection: "row", gap: 8, paddingVertical: 8 },
    inline: { marginTop: 12, padding: 16, borderRadius: 16, backgroundColor: colors.surface, gap: 4 },
  });
