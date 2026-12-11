// Settings → Health & nutrition: the goals ("What would you like more of?", the same answer the first-launch tour
// saves), "Show calories", the calorie goals (the same goals as the Log's Today card, kept with the log for this
// account: daily 1,200 to 6,000, weekly 8,400 to 42,000, and which one is tracked) and the water glass size the Log's
// "+ 1 glass" adds.
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { WATER_GLASS_SIZE } from "../health/copy";
import { GOALS_NOTE, toggle_goal } from "../health/goals";
import { NO_GOALS, tracked_goal, type CalorieGoals } from "../health/logFacts";
import { WATER_GLASS_SIZES } from "../health/rules";
import { GoalEditor } from "../log/GoalEditor";
import { GoalPicker } from "../onboarding/Choices";
import { useOnboarding } from "../onboarding/OnboardingProvider";
import { useTheme, useThemedStyles, type Palette } from "../ui/theme";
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

/**
 * The Log's calorie goals for the signed-in account: daily and weekly, both shown, and the same Daily | Weekly editor as
 * the Log's "Edit goal" (the chosen tab is the goal the Log tracks).
 */
function CalorieGoal() {
  const { type } = useTheme();
  const { log } = useApp();
  const [goals, set_goals] = useState<CalorieGoals | undefined>(undefined);
  const [saved, set_saved] = useState(false);
  // A new editor (fresh drafts) each time the stored goals are read again.
  const [round, set_round] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void log?.get_goals().then(
        (value) => {
          if (!live) return;
          set_goals(value);
          set_round((n) => n + 1);
        },
        () => live && set_goals(NO_GOALS),
      );
      return () => {
        live = false;
      };
    }, [log]),
  );
  if (!log) return <Text style={[type.muted, { marginTop: 12 }]}>Sign in to set a calorie goal.</Text>;
  const shown = (n: number | null) => (n === null ? "Not set" : `${n.toLocaleString("en-US")} calories`);
  return (
    <View style={{ marginTop: 16, gap: 8 }} testID="calorie-goal-setting">
      <Text style={type.heading} accessibilityRole="header">
        Calorie goal
      </Text>
      {goals && (
        <View accessible testID="calorie-goals-summary" style={{ gap: 2 }}>
          <Text style={type.body}>{`Daily: ${shown(goals.daily)}${goals.track === "daily" && goals.daily ? " · tracked" : ""}`}</Text>
          <Text
            style={type.body}
          >{`Weekly (Monday to Sunday): ${shown(goals.weekly)}${goals.track === "weekly" && goals.weekly ? " · tracked" : ""}`}</Text>
        </View>
      )}
      <Text style={type.muted}>The same goal as the Log. Choose Daily or Weekly for the one the Log tracks.</Text>
      {goals && (
        <GoalEditor
          key={round}
          goals={goals}
          on_save={async (next) => {
            set_saved(false);
            await log.set_goals(next);
          }}
          on_saved={(next) => {
            set_goals(next);
            set_saved(true);
          }}
        />
      )}
      {saved && (
        <Text style={type.muted} accessibilityLiveRegion="polite">
          {tracked_goal(goals) ? "Goal saved." : "Goal removed."}
        </Text>
      )}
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
    toggle: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, minHeight: 56 },
    sizes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    size: {
      minHeight: 44,
      minWidth: 88,
      borderWidth: 1,
      borderRadius: 22,
      paddingHorizontal: 16,
      alignItems: "center",
      justifyContent: "center",
    },
    input: {
      minHeight: 48,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 16,
      color: colors.text,
      fontSize: 16,
      backgroundColor: colors.surface,
    },
  });
