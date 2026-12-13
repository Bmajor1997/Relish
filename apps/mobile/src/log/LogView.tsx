// Kitchen's Log section: the portions a person chose to log, newest first, grouped by day. Tapping one opens it to
// edit the entry, delete it, or go back to the original recipe snapshot.
import { KitchenHeader } from "../ui/KitchenHeader";
import { UndoBar } from "../ui/UndoBar";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { day_key, day_label } from "../planner/mealPlan";
import { Button, Chip, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { useLocalClock } from "../ui/useLocalClock";
import { calorie_summary, entry_calories } from "./calories";
import { calorie_total, DailyCalories, ManualLogForm, MissingCalorieAction, WeeklyProgress } from "./CalorieLogControls";
import { LogTextAction } from "./LogControls";
import { EmptyState } from "../ui/EmptyState";
import { focus_on } from "../ui/a11yFocus";
import { useReducedMotion } from "react-native-reanimated";
import { added_message, entry_source, entry_title } from "./logDisplay";
import { quick_picks, relog } from "./quickRelog";
import { resume_pending } from "./pendingEstimates";
import { take_removal } from "./removalUndo";
import { LogSheet } from "./LogSheet";
import { amount_label, at_date, sort_log, type LogEntry, type PortionLogStore, type WaterDay } from "./portionLog";
import { day_extras, entry_alcohol_calories, entry_extras } from "./extras";
import { AllNutrition, MacroLegend, MacroRow, TodayCard, WeekLookBack } from "./LogExtras";
import { bar_summary, macro_legend, macro_sections, with_shares } from "../health/macros";
import { NUTRITION_DISCLAIMER } from "../health/copy";
import { monday_to_sunday, tracked_goal, week_stats, type CalorieGoals } from "../health/logFacts";
import { useHealthSettings } from "../health/useHealth";
import { IntroCard } from "../health/IntroCard";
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

/** "Chana Masala, 1½ servings, 7:30 PM" and, for a version, "Vegan" / "Alcohol-free". */
export function entry_summary(e: LogEntry): string {
  const time = at_date(e.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (e.manual) return `${entry_source(e)} · ${time}`;
  const version = e.version === "Regular" ? "" : ` · ${e.version}`;
  return `${amount_label(e.kind, e.amount)}${version} · ${time}`;
}

// Relish never sends the log anywhere, but Android's own backup (and iCloud on iPhone), when it's on, copies app data,
// so the note doesn't promise that nothing ever backs it up (2026-12-07 audit F5).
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
  // "This week" at the bottom: opened, and scrolled to, from the Today card's "This week" button.
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const week_at = useRef(0);
  const week_toggle = useRef<ComponentRef<typeof View>>(null);
  const [week_open, set_week_open] = useState(false);
  const reduced = useReducedMotion();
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
  const [failed, set_failed] = useState(false);
  // "Today" moves on at midnight and when the app comes back to the front, even if this screen stays open.
  const { now, refresh: refresh_clock } = useLocalClock();
  const week_key = useMemo(() => monday_to_sunday(now).join(","), [now]);
  const week_days = week_key.split(",");
  const reload = useCallback(async () => {
    if (!log) return;
    try {
      const [list, glasses] = await Promise.all([log.list(), log.water_days(week_key.split(","))]);
      set_entries(list);
      set_water(glasses);
      set_failed(false);
    } catch {
      set_failed(true);
    }
  }, [log, week_key]);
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
          if (focused) set_failed(true);
        },
      );
      return () => {
        focused = false;
      };
    }, [log, reload, refresh_clock, api, user]),
  );

  const tracked = tracked_goal(goals);
  const goal = tracked?.track === "daily" ? tracked.goal : null;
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
        set_failed(false);
      }
    } catch {
      set_failed(true);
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
      set_failed(false);
    } catch {
      set_failed(true);
    } finally {
      undoing.current = false;
    }
  }
  function show_missing(day: string) {
    const unknown = (entries ?? []).filter((entry) => entry.at.startsWith(day) && entry_calories(entry) === null);
    if (unknown.length === 1) open_entry(unknown[0], true);
    else if (unknown.length > 1) set_sheet({ day });
  }
  const today = day_key(now);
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
  const legend = with_shares(
    macro_legend(today_totals, section_calories("other"), true, section_calories("alcohol")),
    bar.sections,
    bar.total,
  );
  // Monday to today, for the weekly goal.
  const week_so_far = week_days.filter((day) => day <= today);
  const week_calories = calorie_summary((entries ?? []).filter((entry) => week_so_far.includes(entry.at.slice(0, 10))));
  const week = { total: week_calories.total, estimated: week_calories.estimated, partial: week_calories.missing > 0 };
  function show_week() {
    set_week_open(true);
    scroll.current?.scrollTo({ y: Math.max(0, week_at.current - 12), animated: !reduced });
    // Screen readers move there too, onto "This week" (now open).
    setTimeout(() => focus_on(week_toggle.current), 400);
  }
  const week_button = (
    <LogTextAction
      label="This week"
      icon="calendar-outline"
      hint="Scrolls to This week at the bottom of the Log and opens it"
      on_press={show_week}
    />
  );
  async function add_glass() {
    if (!log) return;
    try {
      await log.change_water(today, 1, water_glass_fl_oz);
      const added = await log.water_days([today]);
      set_water((current) => ({ ...current, ...added }));
      set_history({ action: "water", day: today, token: Date.now() });
    } catch {
      set_failed(true);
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
      set_failed(false);
    } catch {
      set_failed(true);
    } finally {
      relogging.current = false;
    }
  }
  const log_again_row = picks.length > 0 && (
    <View testID="log-again" style={styles.again}>
      <Text style={type.label} accessibilityRole="header">
        Log again
      </Text>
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
  // Monday to today: the days after today haven't happened yet.
  const look_back = week_stats(
    week_days
      .filter((day) => day <= today)
      .map((day) => {
        const on_day = (entries ?? []).filter((entry) => entry.at.startsWith(day));
        const calories = calorie_summary(on_day);
        return {
          day,
          entries: on_day.length,
          calories: on_day.length && calories.missing === 0 && !calories.at_least ? calories.total : null,
          extras: day_extras(on_day),
          water: water[day]?.glasses ?? 0,
        };
      }),
    show_calories,
  );
  const help_button = (bare: boolean) => (
    <KitchenHeader
      bare={bare}
      count=""
      help={`An optional record of what you had. Log a portion from a recipe or enter food and drinks here. ${LOG_STORAGE_NOTE}`}
    >
      <Text style={[type.body, { marginTop: 8 }]}>{NUTRITION_DISCLAIMER}</Text>
    </KitchenHeader>
  );
  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scroll} contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        {/* The ⓘ sits on the Today card's header row; on its own only until the log has loaded. */}
        {entries === null && help_button(false)}
        <IntroCard screen="log" />
        {failed && <Notice tone="error">{"Couldn't open your log. Please try again."}</Notice>}
        {/* One card for today: calories and the colored goal bar (when shown), the three main macros, then "Show all
            nutrition" for the rest and water. With calories hidden, Protein, Carbs and Fat lead. */}
        {entries !== null && (
          <TodayCard
            info={help_button(true)}
            calories={
              show_calories && (
                <DailyCalories
                  bare
                  entries={today_entries}
                  goals={goals}
                  sections={bar.sections}
                  summary={bar_summary(bar.total, goal, legend)}
                  week={week}
                  actions={week_button}
                  on_missing={() => show_missing(today)}
                  on_goals={async (next) => {
                    await log.set_goals(next);
                    set_goals(next);
                  }}
                >
                  {today_entries.length > 0 && <MacroLegend items={legend} covered={goal != null} />}
                </DailyCalories>
              )
            }
          >
            {!show_calories && <MacroRow totals={today_totals} />}
            {/* With calories hidden "This week" sits right under the macros, where the calorie actions would be. */}
            {!show_calories && week_button}
            <AllNutrition
              totals={today_totals}
              water={water[today] ?? { glasses: 0, fl_oz: 0 }}
              glass_fl_oz={water_glass_fl_oz}
              on_water={() => void add_glass()}
            />
          </TodayCard>
        )}
        {today_entries.length > 0 && log_again_row}
        <Button
          label="Add food or drink"
          onPress={() => {
            set_prefill(null);
            set_sheet("manual");
          }}
        />
        {/* Nothing yet today: the empty state, with the person's usual entries one tap away under it. */}
        {entries !== null && today_entries.length === 0 && (
          <EmptyState
            testID="log-empty"
            icon="restaurant-outline"
            title="Nothing logged yet"
            body="Add a meal or drink, or tap Add to log on any recipe. Your day fills in here."
          >
            {log_again_row}
          </EmptyState>
        )}
        {group_by_day(entries ?? []).map((group) => (
          <View key={group.day}>
            {/* Today's list is "Logged today", so it doesn't repeat the Today card's heading right above it. */}
            <Text style={type.heading} accessibilityRole="header">
              {group.day === today
                ? `Today · ${group.entries.length} ${group.entries.length === 1 ? "entry" : "entries"}`
                : day_label(group.day, now)}
            </Text>
            {group.day !== today && show_calories && (
              <>
                <Text style={type.muted}>{calorie_total(group.entries)}</Text>
                {group.entries.some((entry) => entry_calories(entry) === null) && (
                  <MissingCalorieAction
                    count={group.entries.filter((entry) => entry_calories(entry) === null).length}
                    on_press={() => show_missing(group.day)}
                  />
                )}
              </>
            )}
            {group.entries.map((e) => {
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
                calories === null
                  ? e.manual && e.pending
                    ? "Calories pending"
                    : "Calories unknown"
                  : `${prefix}${calories.toLocaleString()} calories`;
              return (
                <Pressable
                  key={e.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${entry_title(e)}. ${entry_summary(e)}. ${show_calories ? `${calorie_label}. ` : ""}Open to change or delete.`}
                  accessibilityActions={[{ name: "delete", label: "Delete" }]}
                  onAccessibilityAction={(event) => {
                    if (event.nativeEvent.actionName === "delete") void remove(e);
                  }}
                  onPress={() => open_entry(e)}
                  style={({ pressed }) => [styles.row, pressed_style(pressed)]}
                  testID={`log-entry-${e.id}`}
                >
                  <Ionicons
                    name={e.kind === "cocktail" ? "wine-outline" : "restaurant-outline"}
                    size={22}
                    color={colors.muted}
                    accessible={false}
                  />
                  <View style={styles.rowContent}>
                    <View style={styles.entryDetails}>
                      <Text style={styles.title}>{entry_title(e)}</Text>
                      <Text style={type.muted}>{entry_summary(e)}</Text>
                    </View>
                    {show_calories && <Text style={[type.muted, styles.rowCalories]}>{calorie_label}</Text>}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
        {/* The week last, collapsed until opened: the weekly goal's bar and each day's total when that goal is tracked,
            then the look-back facts. */}
        <View onLayout={(event) => (week_at.current = event.nativeEvent.layout.y)}>
          <WeekLookBack
            ref={week_toggle}
            week={look_back}
            open={week_open}
            on_toggle={() => set_week_open(!week_open)}
            weekly={
              show_calories && tracked?.track === "weekly" ? (
                <WeeklyProgress total={week.total} goal={tracked.goal} estimated={week.estimated} partial={week.partial} />
              ) : undefined
            }
            days={
              show_calories && tracked?.track === "weekly"
                ? week_so_far.map((day) => {
                    const on_day = (entries ?? []).filter((entry) => entry.at.startsWith(day));
                    return {
                      day,
                      label: day_label(day, now),
                      value: on_day.length ? calorie_total(on_day) : "Nothing logged",
                    };
                  })
                : undefined
            }
          />
        </View>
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
    rowCalories: { marginStart: "auto", flexShrink: 1, textAlign: "right", fontVariant: ["tabular-nums"] },
    title: { color: colors.text, fontSize: 16, fontWeight: "600" },
    again: { gap: 8, marginTop: 8 },
    againChips: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start" },
  });
