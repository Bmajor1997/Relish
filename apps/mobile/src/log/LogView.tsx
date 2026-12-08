// Kitchen's Log section: the portions a person chose to log, newest first, grouped by day. Tapping one opens it to
// edit the entry, delete it, or go back to the original recipe snapshot.
import { KitchenHeader } from "../ui/KitchenHeader";
import { UndoBar } from "../ui/UndoBar";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { day_key, day_label } from "../planner/mealPlan";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { entry_calories } from "./calories";
import { calorie_total, DailyCalories, ManualLogForm } from "./CalorieLogControls";
import { amount_label, at_date, type LogEntry, type PortionLogStore } from "./portionLog";

/** Entries grouped under their day, in the order given (newest first). */
export function group_by_day(entries: LogEntry[]): { day: string; entries: LogEntry[] }[] {
  const groups: { day: string; entries: LogEntry[] }[] = [];
  for (const e of entries) {
    const day = e.at.slice(0, 10);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.entries.push(e);
    else groups.push({ day, entries: [e] });
  }
  return groups;
}

/** "Chana Masala, 1½ servings, 7:30 PM" and, for a version, "Vegan" / "Alcohol-free". */
export function entry_summary(e: LogEntry): string {
  const time = at_date(e.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (e.manual) return `Manual entry · ${time}`;
  const version = e.version === "Regular" ? "" : ` · ${e.version}`;
  return `${amount_label(e.kind, e.amount)}${version} · ${time}`;
}

// Relish never sends the log anywhere, but Android's own backup (and iCloud on iPhone), when it's on, copies app data,
// so the note doesn't promise that nothing ever backs it up (2026-12-07 audit F5).
export const LOG_STORAGE_NOTE =
  "Only you can see your log in Relish. It's kept on this phone for your account and never sent to Relish's servers. Your phone's own backup may include it if you've turned that on.";

const entry_title = (entry: LogEntry) => (entry.manual ? entry.name : entry.recipe.title);

export function LogView() {
  const { log, user } = useApp();
  return <AccountLog key={user?.uid} log={log} />;
}

function AccountLog({ log }: { log: PortionLogStore | null }) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [entries, set_entries] = useState<LogEntry[] | null>(null);
  const [goal, set_goal] = useState<number | null>();
  const [manual, set_manual] = useState(false);
  const [removed, set_removed] = useState<LogEntry | null>(null);
  const expire_undo = useCallback(() => set_removed(null), []);
  const [failed, set_failed] = useState(false);
  const reload = useCallback(async () => {
    if (!log) return;
    try {
      set_entries(await log.list());
      set_failed(false);
    } catch {
      set_failed(true);
    }
  }, [log]);
  useFocusEffect(
    useCallback(() => {
      void reload();
      let focused = true;
      void log?.get_goal().then(
        (next) => {
          if (focused) set_goal(next);
        },
        () => {
          if (focused) set_failed(true);
        },
      );
      return () => {
        focused = false;
      };
    }, [log, reload]),
  );

  if (!log) {
    return (
      <View style={styles.pad}>
        <Text style={type.body}>Sign in to keep a log of what you make.</Text>
        <Button label="Sign in" onPress={() => router.push("/sign-in")} />
      </View>
    );
  }
  async function remove(entry: LogEntry) {
    try {
      if (log) {
        set_entries(await log.remove(entry.id));
        set_removed(entry);
      }
    } catch {
      set_failed(true);
    }
  }
  async function undo() {
    try {
      if (log && removed) {
        set_entries(await log.restore(removed));
        set_removed(null);
      }
    } catch {
      set_failed(true);
    }
  }
  const now = new Date();
  const today = day_key(now);
  const today_entries = (entries ?? []).filter((entry) => entry.at.slice(0, 10) === today);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <KitchenHeader
          count={`${today_entries.length} ${today_entries.length === 1 ? "entry" : "entries"} today`}
          help={`An optional record of what you had. Log a portion from a recipe or enter food and drinks here. ${LOG_STORAGE_NOTE}`}
        />
        {failed && <Notice tone="error">{"Couldn't open your log. Please try again."}</Notice>}
        {entries !== null && (
          <DailyCalories
            entries={today_entries}
            goal={goal}
            on_goal={async (next) => {
              await log.set_goal(next);
              set_goal(next);
            }}
          />
        )}
        {manual ? (
          <ManualLogForm
            log={log}
            on_saved={async () => {
              set_manual(false);
              await reload();
            }}
            on_cancel={() => set_manual(false)}
          />
        ) : (
          <Button label="Add food or drink" onPress={() => set_manual(true)} variant="secondary" />
        )}
        {entries?.length === 0 && (
          <Text style={[type.body, { marginTop: 16 }]} testID="log-empty">
            Nothing logged yet.
          </Text>
        )}
        {group_by_day(entries ?? []).map((group) => (
          <View key={group.day}>
            <Text style={type.heading} accessibilityRole="header">
              {day_label(group.day, now)}
            </Text>
            {group.day !== today && <Text style={type.muted}>{calorie_total(group.entries)}</Text>}
            {group.entries.map((e) => {
              const calories = entry_calories(e);
              const prefix =
                e.manual || e.calories !== undefined ? "" : e.nutrition?.at_least.includes("calories") ? "At least " : "About ";
              const calorie_label = calories === null ? "Calories unknown" : `${prefix}${calories.toLocaleString()} calories`;
              return (
                <Pressable
                  key={e.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${entry_title(e)}. ${entry_summary(e)}. ${calorie_label}. Open to change or delete.`}
                  accessibilityActions={[{ name: "delete", label: "Delete" }]}
                  onAccessibilityAction={(event) => {
                    if (event.nativeEvent.actionName === "delete") void remove(e);
                  }}
                  onPress={() => router.push({ pathname: "/log-entry", params: { id: e.id } })}
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
                  testID={`log-entry-${e.id}`}
                >
                  <Ionicons name={e.kind === "cocktail" ? "wine-outline" : "restaurant-outline"} size={22} color={colors.accentInk} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{entry_title(e)}</Text>
                    <Text style={type.muted}>
                      {entry_summary(e)} · {calorie_label}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
      {removed && <UndoBar name={entry_title(removed)} on_undo={() => void undo()} on_expire={expire_undo} />}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    pad: { paddingHorizontal: 20, paddingBottom: 40, paddingTop: 8 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 56,
      padding: 12,
      borderRadius: 14,
      backgroundColor: colors.surface,
      marginBottom: 8,
    },
    title: { color: colors.text, fontSize: 16, fontWeight: "600" },
  });
