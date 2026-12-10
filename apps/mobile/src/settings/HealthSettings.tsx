// Settings → Health & nutrition: the goals ("What would you like more of?", the same answer the first-launch tour
// saves), "Show calories", the daily calorie goal (the same goal as the Log's Today card, kept with the log for this
// account, 1,200 to 6,000) and the water glass size the Log's "+ 1 glass" adds.
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useApp } from "../AppContext";
import { WATER_GLASS_SIZE } from "../health/copy";
import { GOALS_NOTE, toggle_goal } from "../health/goals";
import { check_calorie_goal } from "../health/logFacts";
import { WATER_GLASS_SIZES } from "../health/rules";
import { calorie_input } from "../log/calories";
import { GoalPicker } from "../onboarding/Choices";
import { useOnboarding } from "../onboarding/OnboardingProvider";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { Group } from "./SettingsUI";

export function HealthSettings() {
  const { type, colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { values, update } = useOnboarding();
  const show_calories = values.show_calories !== false;
  return (
    <>
      <Text style={type.muted}>Changes are saved on this phone right away.</Text>
      <Group title="WHAT WOULD YOU LIKE MORE OF?">
        <View style={{ padding: 12 }}>
          <GoalPicker value={values.goals ?? []} onToggle={(choice) => update({ goals: toggle_goal(values.goals ?? [], choice) })} />
        </View>
      </Group>
      <Text style={type.muted}>{GOALS_NOTE}</Text>
      <View style={styles.card}>
        <View style={styles.toggle}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.body}>Show calories</Text>
            <Text style={type.muted}>
              When off, calories are hidden on cards, recipes and the log. Protein, fiber, fruit and veg, and water still show.
            </Text>
          </View>
          <Switch
            accessibilityLabel="Show calories"
            accessibilityHint="When off, calories are hidden on cards, recipes and the log."
            accessibilityState={{ checked: show_calories }}
            value={show_calories}
            onValueChange={(next) => update({ show_calories: next })}
            trackColor={{ true: colors.accentInk, false: colors.raised }}
            thumbColor="#FFFFFF"
          />
        </View>
      </View>
      {show_calories && <CalorieGoal />}
      <Text style={type.heading} accessibilityRole="header">
        {WATER_GLASS_SIZE}
      </Text>
      <View style={styles.sizes} accessibilityRole="radiogroup" accessibilityLabel={WATER_GLASS_SIZE}>
        {WATER_GLASS_SIZES.map((size) => {
          const selected = (values.water_glass_fl_oz ?? 8) === size;
          return (
            <Pressable
              key={size}
              accessibilityRole="radio"
              accessibilityLabel={`${size} fl oz`}
              accessibilityState={{ checked: selected }}
              onPress={() => update({ water_glass_fl_oz: size })}
              style={[
                styles.size,
                { borderColor: selected ? colors.accent : colors.border },
                selected && { backgroundColor: colors.accent },
              ]}
            >
              <Text style={[type.body, { fontWeight: "600", color: selected ? colors.accentText : colors.text }]}>{`${size} fl oz`}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={type.muted}>{"What the Log's “+ 1 glass” adds."}</Text>
    </>
  );
}

/** The Log's daily calorie goal, for the signed-in account. Blank removes it. */
function CalorieGoal() {
  const { type, colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { log } = useApp();
  const [goal, set_goal] = useState<number | null | undefined>(undefined);
  const [draft, set_draft] = useState("");
  const [problem, set_problem] = useState("");
  const [saved, set_saved] = useState(false);
  const [busy, set_busy] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void log?.get_goal().then(
        (value) => {
          if (!live) return;
          set_goal(value);
          set_draft(value === null ? "" : String(value));
        },
        () => live && set_goal(null),
      );
      return () => {
        live = false;
      };
    }, [log]),
  );
  if (!log) return <Text style={[type.muted, { marginTop: 12 }]}>Sign in to set a daily calorie goal.</Text>;
  async function save() {
    if (busy || !log) return;
    const value = calorie_input(draft);
    set_saved(false);
    if (value === undefined || value === 0) return set_problem("Enter a whole number greater than zero, or leave it blank.");
    if (value !== null) {
      const checked = check_calorie_goal(value);
      if (!checked.ok) return set_problem(checked.message);
    }
    set_busy(true);
    set_problem("");
    try {
      await log.set_goal(value);
      set_goal(value);
      set_saved(true);
    } catch {
      set_problem("Couldn't save your goal. Please try again.");
    } finally {
      set_busy(false);
    }
  }
  return (
    <View style={{ marginTop: 16, gap: 8 }} testID="calorie-goal-setting">
      <Text style={type.heading} accessibilityRole="header">
        Daily calorie goal
      </Text>
      <TextInput
        accessibilityLabel="Daily calorie goal"
        accessibilityHint="The same goal the Log shows. Leave blank to remove it."
        value={draft}
        editable={goal !== undefined}
        onChangeText={(text) => {
          set_draft(text);
          set_saved(false);
        }}
        keyboardType="number-pad"
        maxLength={5}
        placeholder="No goal"
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
      <Text style={type.muted}>The same goal as the Log. Leave blank to remove it.</Text>
      {problem !== "" && <Notice>{problem}</Notice>}
      {saved && (
        <Text style={type.muted} accessibilityLiveRegion="polite">
          {goal === null ? "Goal removed." : "Goal saved."}
        </Text>
      )}
      <Button label="Save goal" variant="secondary" busy={busy} disabled={goal === undefined} onPress={() => void save()} />
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    card: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 18,
      backgroundColor: colors.surface,
      overflow: "hidden",
      marginTop: 12,
    },
    toggle: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, minHeight: 56 },
    sizes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    size: {
      minHeight: 44,
      minWidth: 88,
      borderWidth: 1,
      borderRadius: 22,
      paddingHorizontal: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    input: {
      minHeight: 48,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      color: colors.text,
      fontSize: 17,
      backgroundColor: colors.surface,
    },
  });
