// Home's Sunday weekly summary: on Sundays only (the phone's own calendar), one "See your weekly summary" button that
// opens last week, Sunday to Saturday, in a sheet that closes like any other. Nothing about it is kept anywhere else:
// the Log keeps today and past entries, not a weekly panel.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { tracked_goal } from "../health/logFacts";
import { useHealthSettings } from "../health/useHealth";
import { is_sunday, previous_week, week_summary, type WeekSummary } from "../health/weekSummary";
import { WeekChart } from "../log/LogExtras";
import { KitchenSheet } from "../ui/KitchenHeader";
import { pressed_style } from "../ui/pressed";
import { Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";

export function WeeklySummaryButton({ now }: { now: Date }) {
  const { type, colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  // Opened for this Sunday only: when Monday comes with the sheet open (or the app returns on Monday), the button and
  // the sheet go away, and next Sunday starts closed.
  const [opened_on, set_opened_on] = useState<string | null>(null);
  const today = now.toDateString();
  const open = opened_on === today;
  if (!is_sunday(now)) return null;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="See your weekly summary"
        accessibilityHint="Opens last week, Sunday to Saturday"
        testID="weekly-summary-button"
        onPress={() => set_opened_on(today)}
        style={({ pressed }) => [styles.button, pressed_style(pressed)]}
      >
        <Ionicons name="bar-chart-outline" size={20} color={colors.text} accessible={false} />
        <Text style={[type.body, { fontWeight: "600", flex: 1 }]}>See your weekly summary</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} accessible={false} />
      </Pressable>
      {open && <WeeklySummarySheet now={now} on_close={() => set_opened_on(null)} />}
    </>
  );
}

function WeeklySummarySheet({ now, on_close }: { now: Date; on_close: () => void }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { log } = useApp();
  const { show_calories } = useHealthSettings();
  const [summary, set_summary] = useState<WeekSummary | null>(null);
  const [failed, set_failed] = useState(false);
  const days_key = previous_week(now).join(",");
  useEffect(() => {
    let live = true;
    const days = days_key.split(",");
    void (async () => {
      try {
        if (!log) throw new Error("No log");
        const [entries, water, goals] = await Promise.all([log.list(), log.water_days(days), log.get_goals()]);
        if (live) set_summary(week_summary(entries, water, days, { goal: tracked_goal(goals), show_calories }));
      } catch {
        if (live) set_failed(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [log, days_key, show_calories]);
  return (
    <KitchenSheet title="Your weekly summary" on_close={on_close}>
      <View style={{ gap: 12, paddingBottom: 8 }} testID="weekly-summary-sheet">
        {failed ? (
          <Notice tone="error">{"Couldn't load your log. Try again later."}</Notice>
        ) : !summary ? null : (
          <>
            <Text style={type.muted} accessibilityLabel={`Last week, ${summary.range.spoken}`} testID="weekly-summary-range">
              {`Last week · ${summary.range.label}`}
            </Text>
            {summary.week.headline ? (
              <>
                <Text style={type.body}>{summary.week.headline}</Text>
                <WeekChart
                  days={summary.chart.days}
                  metric={summary.chart.metric}
                  goal={summary.chart.goal}
                  on_target={summary.chart.on_target}
                  partial_note={summary.chart.partial_note}
                />
              </>
            ) : (
              <Text style={type.body}>Nothing was logged last week.</Text>
            )}
            <View style={styles.days} testID="weekly-summary-days">
              {summary.rows.map((row) => (
                <View key={row.day} style={styles.row} accessible accessibilityLabel={row.spoken} testID={`weekly-day-${row.day}`}>
                  {/* "Sun · Dec 13" on one line; at large text sizes the column grows instead of breaking the date. */}
                  <Text style={[type.body, styles.dayName]} numberOfLines={1}>
                    {`${row.name.slice(0, 3)}, ${row.date}`}
                  </Text>
                  <Text style={[row.logged ? type.body : type.muted, { flex: 1 }]}>{row.text}</Text>
                </View>
              ))}
            </View>
            {summary.week.stats.length > 0 && (
              <>
                <Text style={type.label}>Averages over the days you logged</Text>
                <View style={styles.grid} testID="weekly-summary-stats">
                  {summary.week.stats.map((stat) => (
                    <View key={stat.key} style={styles.tile} accessible accessibilityLabel={stat.spoken}>
                      <Text style={[type.heading, { marginTop: 0, marginBottom: 0 }]}>{stat.value}</Text>
                      <Text style={type.muted}>{stat.label}</Text>
                      {!!stat.note && <Text style={type.muted}>{stat.note}</Text>}
                    </View>
                  ))}
                </View>
              </>
            )}
            <Text style={type.muted}>Days with nothing logged aren’t counted as zero.</Text>
          </>
        )}
      </View>
    </KitchenSheet>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    button: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 52,
      paddingHorizontal: 16,
      borderRadius: 16,
      backgroundColor: colors.surface,
      marginHorizontal: 20,
      marginTop: 16,
    },
    days: { gap: 8 },
    row: { flexDirection: "row", gap: 12, alignItems: "flex-start", minHeight: 28 },
    dayName: { minWidth: 112, fontWeight: "600" },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    tile: { backgroundColor: colors.raised, borderRadius: 12, padding: 12, minWidth: 96, flexGrow: 1, flexBasis: "30%" },
  });
