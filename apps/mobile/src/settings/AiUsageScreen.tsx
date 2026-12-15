import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import type { Allowance, UsageCount } from "../recipes/types";
import { Button, Notice, type Palette, useTheme, useThemedStyles } from "../ui/theme";
import { Group } from "./SettingsUI";
import { PLAN_TIMEOUT_MS, within } from "./usePlan";

export function AiUsageScreen() {
  const { api } = useApp();
  const { type } = useTheme();
  const [result, set_result] = useState<Allowance | "error" | null>(null);
  const [attempt, set_attempt] = useState(0);
  const refresh = () => {
    set_result(null);
    set_attempt((previous) => previous + 1);
  };

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void attempt;
      set_result(null);
      // The same 8-second limit as the Premium screen, so an unreachable server shows the error quickly.
      within(api.allowance(), PLAN_TIMEOUT_MS).then(
        (allowance) => {
          if (active) set_result(allowance);
        },
        () => {
          if (active) set_result("error");
        },
      );
      return () => {
        active = false;
      };
    }, [api, attempt]),
  );

  if (!result) return <Notice>Checking your AI usage…</Notice>;
  if (result === "error") {
    return (
      <>
        <Notice>Couldn’t load your AI usage. Check your connection and try again.</Notice>
        <Button label="Try again" variant="secondary" onPress={refresh} />
      </>
    );
  }

  const { premium, free_photos_left, free_photos_total, ai_usage } = result;
  const scans = free_photos_left === null ? null : { remaining: free_photos_left, total: free_photos_total };
  return (
    <>
      <Text style={type.muted}>{premium ? "Premium plan" : "Free plan"}</Text>
      <Group title="Recipe tools">
        <UsageMeter
          label="Recipe scans"
          detail="Dish and drink photos and recipe card scans"
          value={premium ? "Included with Premium" : scans ? remaining_text(scans) : "Count unavailable"}
          percent={premium ? undefined : remaining_percent(scans)}
        />
        <UsageMeter
          label="AI recipes and dietary versions"
          detail={
            premium
              ? "Includes vegetarian, vegan, and other versions."
              : "New recipes and some versions use follow-ups from successful dish or drink scans. Some versions require Premium."
          }
          value={
            premium ? "Included with Premium" : ai_usage?.recipe_followups ? remaining_text(ai_usage.recipe_followups) : "Count unavailable"
          }
          percent={premium ? undefined : remaining_percent(ai_usage?.recipe_followups)}
        />
      </Group>
      {ai_usage ? (
        <>
          <Group title="Nutrition">
            <UsageMeter
              label="Automatic nutrition estimates"
              value={`${remaining_text(ai_usage.nutrition_estimates)} today`}
              detail={reset_label(ai_usage.nutrition_estimates.resets_at)}
              percent={remaining_percent(ai_usage.nutrition_estimates)}
            />
          </Group>
          <Group title="Monthly AI usage">
            <UsageMeter
              label="Shared AI allowance"
              value={percent_text(ai_usage.monthly_usage.percent_remaining)}
              detail={reset_label(ai_usage.monthly_usage.resets_at)}
              percent={ai_usage.monthly_usage.percent_remaining}
            />
          </Group>
          <Text style={type.muted}>Monthly usage is estimated. Individual tools also have their own limits.</Text>
        </>
      ) : (
        <Notice>Detailed AI usage is unavailable right now.</Notice>
      )}
      <Button label="Refresh usage" onPress={refresh} />
    </>
  );
}

function remaining_text({ remaining, total }: UsageCount): string {
  return `${remaining.toLocaleString()} of ${total.toLocaleString()} left`;
}

function remaining_percent(count: UsageCount | null | undefined): number | undefined {
  return count ? (count.total > 0 ? Math.min(100, (count.remaining / count.total) * 100) : 0) : undefined;
}

function percent_text(remaining: number): string {
  if (remaining > 0 && remaining < 1) return "Less than 1% remaining";
  return `${Math.floor(remaining)}% remaining`;
}

function reset_label(timestamp: string): string {
  return `Resets ${new Date(timestamp).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`;
}

function UsageMeter({ label, value, detail, percent }: { label: string; value: string; detail: string; percent?: number }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View style={styles.item}>
      <Text style={[type.body, styles.label]}>{label}</Text>
      <Text style={[type.heading, styles.value]}>{value}</Text>
      {percent !== undefined && (
        <View style={styles.track} accessible={false}>
          <View style={[styles.fill, { width: `${percent}%` }]} />
        </View>
      )}
      <Text style={type.muted}>{detail}</Text>
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    item: { padding: 16, gap: 8 },
    label: { fontWeight: "600" },
    value: { color: colors.accentInk, marginTop: 0, marginBottom: 0 },
    track: { height: 6, backgroundColor: colors.border, borderRadius: 3, overflow: "hidden" },
    fill: { height: 6, borderRadius: 3, backgroundColor: colors.accentInk },
  });
