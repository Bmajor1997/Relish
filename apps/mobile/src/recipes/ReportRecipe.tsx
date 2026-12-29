// "Report this recipe" at the bottom of the recipe screen. Tapping it opens the report form as its own screen
// (src/app/report.tsx), which slides up like the paywall. It used to be a pop-up over the recipe, but some Android
// phones never drew that pop-up, so the tap looked like it did nothing.
// The report goes privately to the Relish team's feedback dashboard (see feedback/recipeReport.ts).
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text } from "react-native";
import { Notice, useTheme } from "../ui/theme";
import { report_was_sent, start_report } from "./reportDraft";
import type { Kind, Recipe } from "./types";

export function ReportRecipe({
  kind,
  dish,
  diet,
  recipe,
  servings,
  result,
}: {
  kind: Kind;
  dish: string;
  diet?: string | null;
  recipe?: Recipe;
  servings?: number;
  result?: string;
}) {
  const { colors, type } = useTheme();
  // Each link names what it reports, so two on one screen (the recipe and its photo) are never confused.
  const label = result ? `Report ${dish.toLowerCase()}` : "Report this recipe";
  const [sent, set_sent] = useState(() => report_was_sent({ kind, dish, diet, result }));
  // Coming back from the report screen after sending shows the thank-you here.
  useFocusEffect(
    useCallback(() => {
      set_sent(report_was_sent({ kind, dish, diet, result }));
    }, [kind, dish, diet, result]),
  );

  if (sent) return <Notice>Thanks for telling us. The Relish team will review this.</Notice>;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Tell the Relish team if this is offensive, unsafe or wrong"
      onPress={() => {
        start_report({ kind, dish, diet, recipe, servings, result });
        router.push("/report");
      }}
      hitSlop={8}
      style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, alignSelf: "flex-start" }}
    >
      <Ionicons name="flag-outline" size={20} color={colors.muted} accessible={false} />
      <Text style={[type.body, { color: colors.muted, textDecorationLine: "underline" }]}>{label}</Text>
    </Pressable>
  );
}
