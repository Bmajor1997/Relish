import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { type ReactNode, useCallback, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { WATER_GLASS_SIZE } from "../health/copy";
import { GOAL_CHOICES, toggle_goal } from "../health/goals";
import type { CalorieGoals } from "../health/logFacts";
import { WATER_GLASS_SIZES } from "../health/rules";
import { GoalEditor } from "../log/GoalEditor";
import { useOnboarding } from "../onboarding/OnboardingProvider";
import { pressed_style } from "../ui/pressed";
import { Notice, type Palette, useTheme, useThemedStyles } from "../ui/theme";
import { Group } from "./SettingsUI";

type Editor = "recommendations" | "calorie-goal" | "water";

export function HealthSettings() {
  const { type, colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { values, update } = useOnboarding();
  const [editor, set_editor] = useState<Editor | null>(null);
  const goals = values.goals ?? [];
  const glass = values.water_glass_fl_oz ?? 8;
  const show_calories = values.show_calories !== false;
  const goal_summary =
    goals.length > 1 ? `${goals.length} selected` : (GOAL_CHOICES.find((choice) => choice.goal === goals[0])?.label ?? "None selected");
  const toggle_editor = (next: Editor) => set_editor((current) => (current === next ? null : next));

  return (
    <>
      <Group title="Recipe discovery">
        <Preference
          label="Recommendation goals"
          value={goal_summary}
          expanded={editor === "recommendations"}
          on_press={() => toggle_editor("recommendations")}
        >
          <Text style={[type.muted, styles.hint]}>Choose what appears higher in your recipe suggestions.</Text>
          {GOAL_CHOICES.map(({ goal, label }) => (
            <Choice
              key={goal ?? "none"}
              label={label}
              role="checkbox"
              selected={goal === null ? goals.length === 0 : goals.includes(goal)}
              on_press={() => update({ goals: toggle_goal(goals, goal) })}
            />
          ))}
        </Preference>
      </Group>
      <Group title="Nutrition & hydration">
        <View style={styles.row}>
          <Text style={[type.body, styles.label]}>Show calories</Text>
          <Switch
            accessibilityLabel="Show calories"
            accessibilityHint="Controls calories on recipe cards, recipe details, and the Log."
            accessibilityState={{ checked: show_calories }}
            value={show_calories}
            onValueChange={(next) => {
              if (!next) set_editor((current) => (current === "calorie-goal" ? null : current));
              update({ show_calories: next });
            }}
            trackColor={{ true: colors.accentInk, false: colors.raised }}
            thumbColor="#FFFFFF"
          />
        </View>
        {show_calories && (
          <CalorieGoal
            expanded={editor === "calorie-goal"}
            on_toggle={() => toggle_editor("calorie-goal")}
            on_close={() => set_editor((current) => (current === "calorie-goal" ? null : current))}
          />
        )}
        <Preference label={WATER_GLASS_SIZE} value={`${glass} fl oz`} expanded={editor === "water"} on_press={() => toggle_editor("water")}>
          <Text style={[type.muted, styles.hint]}>Amount added by “+ 1 glass” in the Log.</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={WATER_GLASS_SIZE}>
            {WATER_GLASS_SIZES.map((size) => (
              <Choice
                key={size}
                label={`${size} fl oz`}
                role="radio"
                selected={glass === size}
                on_press={() => {
                  update({ water_glass_fl_oz: size });
                  set_editor(null);
                }}
              />
            ))}
          </View>
        </Preference>
      </Group>
    </>
  );
}

function Preference({
  label,
  value,
  expanded,
  on_press,
  children,
}: {
  label: string;
  value: string;
  expanded: boolean;
  on_press: () => void;
  children: ReactNode;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={value}
        accessibilityState={{ expanded }}
        onPress={on_press}
        style={({ pressed }) => [styles.row, pressed_style(pressed)]}
      >
        <Text style={[type.body, styles.label]}>{label}</Text>
        <Text style={[type.muted, styles.value]}>{value}</Text>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={16} color={colors.muted} accessible={false} />
      </Pressable>
      {expanded && <View style={styles.expanded}>{children}</View>}
    </View>
  );
}

function Choice({
  label,
  role,
  selected,
  on_press,
}: {
  label: string;
  role: "checkbox" | "radio";
  selected: boolean;
  on_press: () => void;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const icon = role === "radio" ? (selected ? "radio-button-on" : "radio-button-off") : selected ? "checkbox" : "square-outline";
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      onPress={on_press}
      style={({ pressed }) => [styles.choice, pressed_style(pressed)]}
    >
      <Text style={[type.body, styles.label]}>{label}</Text>
      <Ionicons name={icon} size={22} color={selected ? colors.accentInk : colors.muted} accessible={false} />
    </Pressable>
  );
}

/** Read the same daily goal the Log uses. Only mount the editor when someone asks to change it. */
function CalorieGoal({ expanded, on_toggle, on_close }: { expanded: boolean; on_toggle: () => void; on_close: () => void }) {
  const { log } = useApp();
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [snapshot, set_snapshot] = useState<{ store: typeof log; value: CalorieGoals | "error" } | null>(null);
  const [notice, set_notice] = useState<{ store: typeof log; text: string } | null>(null);
  const [attempt, set_attempt] = useState(0);
  const result = snapshot?.store === log ? snapshot?.value : null;
  const goals = result === "error" ? null : result;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void attempt;
      set_notice(null);
      void log?.get_goals().then(
        (value) => {
          if (active) set_snapshot({ store: log, value });
        },
        () => {
          if (active) set_snapshot({ store: log, value: "error" });
        },
      );
      return () => {
        active = false;
      };
    }, [log, attempt]),
  );

  const summary =
    result === "error"
      ? "Unavailable"
      : !log
        ? "Sign in to edit"
        : !goals
          ? "Loading…"
          : goals.daily === null
            ? "Not set"
            : `${goals.daily.toLocaleString()} cal/day`;
  return (
    <View testID="calorie-goal-setting">
      <Preference label="Daily calorie goal" value={summary} expanded={expanded} on_press={on_toggle}>
        {result === "error" ? (
          <Pressable
            accessibilityLabel="Retry loading calorie goal"
            accessibilityRole="button"
            onPress={() => {
              set_snapshot(null);
              set_attempt((n) => n + 1);
            }}
            style={styles.choice}
          >
            <Text style={type.body}>Couldn’t load the goal. Try again</Text>
          </Pressable>
        ) : log && goals ? (
          <View style={styles.form}>
            <GoalEditor
              goals={goals}
              on_save={(next) => log.set_goals(next)}
              on_cancel={on_close}
              on_saved={(value) => {
                set_snapshot({ store: log, value });
                set_notice({ store: log, text: value.daily === null ? "Goal removed." : "Goal saved." });
                on_close();
              }}
            />
          </View>
        ) : (
          <Notice>{log ? "Loading your goal…" : "Sign in to set a calorie goal."}</Notice>
        )}
      </Preference>
      {notice && notice.store === log && !expanded && (
        <Text style={[type.muted, styles.feedback]} accessibilityLiveRegion="polite">
          {notice.text}
        </Text>
      )}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    row: { minHeight: 52, paddingHorizontal: 16, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 8 },
    label: { flex: 1 },
    value: { maxWidth: "45%", textAlign: "right" },
    expanded: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingHorizontal: 16, paddingBottom: 8 },
    choice: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
    hint: { paddingTop: 8, paddingBottom: 4 },
    form: { paddingTop: 12 },
    feedback: { paddingHorizontal: 16, paddingBottom: 8 },
  });
