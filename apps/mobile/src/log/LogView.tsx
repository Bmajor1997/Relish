// Kitchen's Log section, in three parts: how today is going (one card: the ring and numbers, macro bars, water,
// Details), today's meals (a header with the one Add button, then the entries or one quiet line with one-tap re-log
// chips), and earlier days (one header line each, a week shown, then "See earlier days"). Tapping an entry opens it to
// edit it, delete it, or go back to the original recipe snapshot.
import { UndoBar } from "../ui/UndoBar";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { day_key, day_label } from "../planner/mealPlan";
import { Button, Chip, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { done_haptic } from "../ui/haptics";
import { useLocalClock } from "../ui/useLocalClock";
import { calorie_summary, entry_calories } from "./calories";
import { ManualLogForm, MissingCalorieAction } from "./CalorieLogControls";
import { added_message, entry_title } from "./logDisplay";
import { quick_picks, relog } from "./quickRelog";
import { resume_pending } from "./pendingEstimates";
import { take_removal } from "./removalUndo";
import { LogSheet } from "./LogSheet";
import { amount_label, at_date, LogSaveError, sort_log, type LogEntry, type PortionLogStore, type WaterDay } from "./portionLog";
import { day_extras, entry_alcohol_calories, entry_extras } from "./extras";
import { macro_bars, TodaySummary } from "./TodaySummary";
import { bar_summary, macro_legend, macro_sections, with_shares } from "../health/macros";
import { tracked_goal, type CalorieGoals } from "../health/logFacts";
import { useHealthSettings } from "../health/useHealth";
import { is_everyday_drink } from "../recipes/everydayDrinks";
import { WaterGlassIcon } from "../ui/icons";
import { pressed_style } from "../ui/pressed";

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

/** "1½ servings · Vegan · 7:30 PM" for a recipe; just "7:30 PM" for something typed in (no "Entered" label). */
export function entry_summary(e: LogEntry): string {
  const time = at_date(e.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (e.manual) return time;
  const version = e.version === "Regular" ? "" : ` · ${e.version}`;
  return `${amount_label(e.kind, e.amount)}${version} · ${time}`;
}

// Relish never sends the log anywhere, but Android's own backup (and iCloud on iPhone), when it's on, copies app data,
// so the note doesn't promise that nothing ever backs it up (2026-12-07 audit F5).
const LOAD_PROBLEM = "Couldn't open your log. Please try again.";
/** What to say when a change (add, remove, undo, water) didn't save. */
const change_problem = (error: unknown) => (error instanceof LogSaveError ? error.message : "Couldn't save that change. Please try again.");
/** Days shown before "See earlier days": this week. */
export const RECENT_DAYS = 7;
/** Days added each time "See earlier days" is tapped, so a log of any length opens quickly. */
export const EARLIER_DAYS = 28;

/** "150 cal", "About 943 cal", "≥ 400 cal", "No calories yet" for a day's header line. */
export function day_total(entries: LogEntry[]): string {
  const { total, missing, at_least, estimated } = calorie_summary(entries);
  if (entries.length > 0 && missing === entries.length) return "Calories not known";
  const amount = `${total.toLocaleString("en-US")} cal`;
  return missing > 0 || at_least ? `≥ ${amount}` : estimated ? `About ${amount}` : amount;
}

export const LOG_STORAGE_NOTE =
  "Only you can see your log in Relish. It's kept on this phone for your account. Automatic calorie estimates send your food or drink description to the server and its AI provider. Your phone's own backup may include it if you've turned that on.";

function open_entry(entry: LogEntry, calories = false) {
  router.push({ pathname: "/log-entry", params: { id: entry.id, ...(calories ? { focus: "calories" } : {}) } });
}

export function LogView() {
  const { log, user } = useApp();
  return <AccountLog key={user?.uid} log={log} />;
}

function AccountLog({ log }: { log: PortionLogStore | null }) {
  const { api, user } = useApp();
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [entries, set_entries] = useState<LogEntry[] | null>(null);
  const [goals, set_goals] = useState<CalorieGoals>();
  // A new number for each water undo notice.
  const glasses_added = useRef(0);
  const [sheet, set_sheet] = useState<"manual" | { day: string } | null>(null);
  // A "Log again" chip held down opens "Add food or drink" with that entry filled in, to change it first.
  const [prefill, set_prefill] = useState<LogEntry | null>(null);
  const relogging = useRef(false);
  const [history, set_history] = useState<
    { action: "add" | "remove"; entry: LogEntry; message?: string } | { action: "water"; day: string; token: number } | null
  >(null);
  const { show_calories, water_glass_fl_oz } = useHealthSettings();
  const [water, set_water] = useState<Record<string, WaterDay>>({});
  const undoing = useRef(false);
  const expire_undo = useCallback(() => set_history(null), []);
  const [problem, set_problem] = useState<string | null>(null);
  // Days older than a week stay folded until "See earlier days".
  const [days_shown, set_days_shown] = useState(RECENT_DAYS);
  // "Today" moves on at midnight and when the app comes back to the front, even if this screen stays open.
  const { now, refresh: refresh_clock } = useLocalClock();
  const today = day_key(now);
  const reload = useCallback(async () => {
    if (!log) return;
    try {
      const [list, glasses] = await Promise.all([log.list(), log.water_days([today])]);
      set_entries(list);
      set_water(glasses);
      set_problem(null);
    } catch {
      set_problem(LOAD_PROBLEM);
    }
  }, [log, today]);
  useEffect(
    () =>
      log?.subscribe(() => {
        void reload();
      }),
    [log, reload],
  );
  useFocusEffect(
    useCallback(() => {
      refresh_clock();
      if (log) {
        const removed = take_removal(log);
        if (removed) set_history({ action: "remove", entry: removed });
      }
      void reload();
      if (log && api && user) void resume_pending(log, api, user.uid).catch(() => undefined);
      let focused = true;
      void log?.get_goals().then(
        (next) => {
          if (focused) set_goals(next);
        },
        () => {
          if (focused) set_problem(LOAD_PROBLEM);
        },
      );
      return () => {
        focused = false;
      };
    }, [log, reload, refresh_clock, api, user]),
  );

  const goal = tracked_goal(goals);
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
        set_history({ action: "remove", entry });
        set_problem(null);
      }
    } catch (error) {
      set_problem(change_problem(error));
    }
  }
  async function undo() {
    if (!log || !history || undoing.current) return;
    undoing.current = true;
    try {
      if (history.action === "water") {
        await log.change_water(history.day, -1);
        const left = await log.water_days([history.day]);
        set_water((current) => ({ ...current, ...left }));
        set_history((current) => (current === history ? null : current));
        return;
      }
      const next = history.action === "add" ? await log.remove(history.entry.id) : await log.restore(history.entry);
      set_entries(next);
      set_history((current) => (current === history ? null : current));
      set_problem(null);
    } catch (error) {
      set_problem(change_problem(error));
    } finally {
      undoing.current = false;
    }
  }
  function show_missing(day: string) {
    const unknown = (entries ?? []).filter((entry) => entry.at.startsWith(day) && entry_calories(entry) === null);
    if (unknown.length === 1) open_entry(unknown[0], true);
    else if (unknown.length > 1) set_sheet({ day });
  }
  const today_entries = (entries ?? []).filter((entry) => entry.at.slice(0, 10) === today);
  const today_totals = day_extras(today_entries);
  // The bar's colored sections: where today's calories came from, toward the goal.
  const bar = macro_sections(
    today_entries.map((entry) => ({
      calories: entry_calories(entry),
      extras: entry_extras(entry),
      alcohol_calories: entry_alcohol_calories(entry),
    })),
    goal,
  );
  const section_calories = (key: "alcohol" | "other") => bar.sections.find((section) => section.key === key)?.calories ?? 0;
  // Each color's share of today's calories sits under its amount, so the legend reads like the ring.
  const counted = with_shares(
    macro_legend(today_totals, section_calories("other"), true, section_calories("alcohol")),
    bar.sections,
    bar.total,
  );
  // With nothing logged yet, the bars and the ring's sentence read "0 g" (nothing yet), not "—" (not known).
  const legend = today_entries.length ? counted : counted.map((item) => ({ ...item, value: "0 g", spoken: "0 grams" }));
  const bars = macro_bars(legend, bar.sections, show_calories);
  async function change_glasses(change: 1 | -1) {
    if (!log) return;
    try {
      await log.change_water(today, change, water_glass_fl_oz);
      const left = await log.water_days([today]);
      set_water((current) => ({ ...current, ...left }));
      // Taking a glass out also ends the chance to undo adding it, so it is never taken out twice.
      if (change === 1) set_history({ action: "water", day: today, token: ++glasses_added.current });
      else set_history((current) => (current?.action === "water" ? null : current));
    } catch (error) {
      set_problem(change_problem(error));
    }
  }
  const picks = quick_picks(entries ?? [], now);
  async function log_again(entry: LogEntry) {
    if (!log || relogging.current) return;
    relogging.current = true;
    try {
      const added = await relog(log, entry);
      set_entries((current) => sort_log([...(current ?? []), added]));
      set_history({ action: "add", entry: added, message: `Logged ${entry_title(added)}` });
      done_haptic();
      set_problem(null);
    } catch (error) {
      set_problem(change_problem(error));
    } finally {
      relogging.current = false;
    }
  }
  const log_again_row = picks.length > 0 && (
    <View testID="log-again" style={styles.again}>
      <View style={styles.againChips}>
        {picks.map((pick) => (
          <Chip
            key={pick.key}
            label={pick.label}
            accessibility_label={`Log ${pick.label} again`}
            hint="Logs it now with the same calories. Hold to change it first."
            onPress={() => void log_again(pick.entry)}
            onLongPress={() => {
              set_prefill(pick.entry);
              set_sheet("manual");
            }}
          />
        ))}
      </View>
    </View>
  );
  function row(e: LogEntry) {
    const calories = entry_calories(e);
    const prefix = e.manual
      ? e.estimated
        ? "About "
        : ""
      : e.calories !== undefined
        ? ""
        : e.nutrition?.at_least.includes("calories")
          ? "At least "
          : "About ";
    const calorie_label =
      calories === null ? (e.manual && e.pending ? "Pending" : "—") : `${prefix}${calories.toLocaleString("en-US")} cal`;
    const spoken_calories =
      calories === null
        ? e.manual && e.pending
          ? "Calories pending"
          : "Calories unknown"
        : `${prefix}${calories.toLocaleString("en-US")} calories`;
    return (
      <Pressable
        key={e.id}
        accessibilityRole="button"
        accessibilityLabel={`${entry_title(e)}. ${entry_summary(e)}. ${show_calories ? `${spoken_calories}. ` : ""}Open to change or delete.`}
        accessibilityActions={[{ name: "delete", label: "Delete" }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "delete") void remove(e);
        }}
        onPress={() => open_entry(e)}
        style={({ pressed }) => [styles.row, pressed_style(pressed)]}
        testID={`log-entry-${e.id}`}
      >
        <View style={styles.icon}>
          {e.kind === "cocktail" && is_everyday_drink(entry_title(e)) ? (
            <WaterGlassIcon size={18} color={colors.muted} />
          ) : (
            <Ionicons
              name={e.kind === "cocktail" ? "wine-outline" : "restaurant-outline"}
              size={18}
              color={colors.muted}
              accessible={false}
            />
          )}
        </View>
        <View style={styles.rowContent}>
          <View style={styles.entryDetails}>
            <Text style={styles.title} numberOfLines={2}>
              {entry_title(e)}
            </Text>
            <Text style={type.muted}>{entry_summary(e)}</Text>
          </View>
          {show_calories && <Text style={[type.body, styles.rowCalories]}>{calorie_label}</Text>}
        </View>
      </Pressable>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        {problem && <Notice tone="error">{problem}</Notice>}
        {/* 1. How today is going: one card. */}
        {entries !== null && (
          <TodaySummary
            entries={today_entries}
            goals={goals}
            on_goals={async (next) => {
              await log.set_goals(next);
              set_goals(next);
            }}
            on_missing={() => show_missing(today)}
            show_calories={show_calories}
            sections={bar.sections}
            summary={bar_summary(bar.total, goal, legend)}
            bars={bars}
            totals={today_totals}
            water={water[today] ?? { glasses: 0, fl_oz: 0 }}
            glass_fl_oz={water_glass_fl_oz}
            on_water={(change) => void change_glasses(change)}
            about={`An optional record of what you had. ${LOG_STORAGE_NOTE}`}
          />
        )}
        {/* 2. What today's meals were: a header with the one Add button, then the entries (or one quiet line and
            the person's usual entries as one-tap chips). */}
        <View style={styles.sectionHeader}>
          <Text style={[type.heading, styles.sectionTitle]} accessibilityRole="header">
            {"Today's meals"}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add food or drink"
            onPress={() => {
              set_prefill(null);
              set_sheet("manual");
            }}
            style={({ pressed }) => [styles.addPill, pressed_style(pressed)]}
            testID="log-add"
          >
            <Ionicons name="add" size={20} color={colors.accentText} accessible={false} />
            <Text style={styles.addText}>Add</Text>
          </Pressable>
        </View>
        {entries !== null && today_entries.length === 0 && (
          <View testID="log-empty" style={styles.empty}>
            <Text style={type.muted}>Nothing yet today.</Text>
            {log_again_row}
          </View>
        )}
        {today_entries.map(row)}
        {/* 3. Earlier days: one header line each ("Yesterday · 150 cal"); after a week, behind "See earlier days". */}
        {(() => {
          const past = group_by_day(entries ?? []).filter((group) => group.day !== today);
          const shown = past.slice(0, days_shown);
          return (
            <>
              {shown.map((group) => (
                <View key={group.day} style={styles.day}>
                  <View style={styles.dayHeader} accessible accessibilityRole="header">
                    <Text style={[type.heading, styles.sectionTitle]}>{day_label(group.day, now)}</Text>
                    {show_calories && <Text style={[type.muted, styles.dayTotal]}>{day_total(group.entries)}</Text>}
                  </View>
                  {show_calories && group.entries.some((entry) => entry_calories(entry) === null) && (
                    <MissingCalorieAction
                      count={group.entries.filter((entry) => entry_calories(entry) === null).length}
                      on_press={() => show_missing(group.day)}
                    />
                  )}
                  {group.entries.map(row)}
                </View>
              ))}
              {past.length > days_shown && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`See earlier days, ${past.length - days_shown} more`}
                  onPress={() => set_days_shown((days) => days + EARLIER_DAYS)}
                  style={({ pressed }) => [styles.earlier, pressed_style(pressed)]}
                >
                  <Text style={[type.body, { fontWeight: "600" }]}>See earlier days</Text>
                  <Ionicons name="chevron-down" size={18} color={colors.muted} accessible={false} />
                </Pressable>
              )}
            </>
          );
        })()}
      </ScrollView>
      {history?.action === "water" && (
        <UndoBar
          key={`water:${history.token}`}
          name="a glass of water"
          message="Added a glass of water"
          undo_label="Undo adding a glass of water"
          on_undo={() => void undo()}
          on_expire={expire_undo}
        />
      )}
      {history && history.action !== "water" && (
        <UndoBar
          key={`${history.action}:${history.entry.id}`}
          name={entry_title(history.entry)}
          message={history.action === "add" ? (history.message ?? added_message(history.entry)) : undefined}
          undo_label={history.action === "add" ? `Undo adding ${entry_title(history.entry)}` : undefined}
          on_undo={() => void undo()}
          on_expire={expire_undo}
        />
      )}
      {sheet === "manual" && (
        <ManualLogForm
          log={log}
          initial={prefill ?? undefined}
          on_saved={(entry) => {
            set_sheet(null);
            set_prefill(null);
            set_entries((current) => sort_log([...(current ?? []).filter((item) => item.id !== entry.id), entry]));
            set_history({ action: "add", entry });
            void reload();
          }}
          on_cancel={() => {
            set_sheet(null);
            set_prefill(null);
          }}
        />
      )}
      {sheet && sheet !== "manual" && (
        <LogSheet title="Missing calories" busy={false} close={() => set_sheet(null)} footer={null}>
          {(entries ?? [])
            .filter((entry) => entry.at.startsWith(sheet.day) && entry_calories(entry) === null)
            .map((entry) => (
              <Pressable
                key={entry.id}
                accessibilityRole="button"
                accessibilityLabel={`Edit calories for ${entry_title(entry)}, ${entry_summary(entry)}`}
                style={styles.row}
                onPress={() => {
                  set_sheet(null);
                  open_entry(entry, true);
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{entry_title(entry)}</Text>
                  <Text style={type.muted}>{entry_summary(entry)}</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.muted} accessible={false} />
              </Pressable>
            ))}
        </LogSheet>
      )}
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
    rowContent: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 4 },
    entryDetails: { flexGrow: 1, flexShrink: 1, flexBasis: 145 },
    rowCalories: { marginStart: "auto", flexShrink: 1, textAlign: "right", fontWeight: "600", fontVariant: ["tabular-nums"] },
    title: { color: colors.text, fontSize: 16, fontWeight: "600" },
    again: { gap: 8 },
    againChips: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start" },
    sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 16, marginBottom: 8 },
    sectionTitle: { marginTop: 0, marginBottom: 0, flexShrink: 1 },
    addPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      minHeight: 44,
      paddingHorizontal: 16,
      borderRadius: 22,
      backgroundColor: colors.accent,
    },
    addText: { color: colors.accentText, fontSize: 16, fontWeight: "700" },
    empty: { gap: 12, paddingVertical: 4, marginBottom: 8 },
    day: { marginTop: 16 },
    dayHeader: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12, marginBottom: 8 },
    dayTotal: { fontVariant: ["tabular-nums"] },
    icon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.raised, alignItems: "center", justifyContent: "center" },
    earlier: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 48, marginTop: 8 },
  });
