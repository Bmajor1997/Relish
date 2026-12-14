import Constants from "expo-constants";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Text } from "react-native";
import { useApp } from "../../AppContext";
import type { CalorieGoals } from "../../health/logFacts";
import { health_row_detail } from "../../settings/healthRowDetail";
import { CATEGORIES, type Category, Group, Row, SettingsScreen } from "../../settings/SettingsUI";
import { usePreferences } from "../../settings/PreferencesProvider";
import { DIET_CHOICES } from "../../onboarding/onboarding";
import { useOnboarding } from "../../onboarding/OnboardingProvider";
import { ACCENT_LABELS, APPEARANCE_LABELS } from "../../settings/SettingsDetails";
import { legal_page_urls, STORE_URL, SUPPORT_EMAIL, support_mail_url } from "../../settings/legalLinks";
import { Notice, useTheme } from "../../ui/theme";

/** "Relish 0.1.0", so people can tell support which version they have. */
export function version_line(version: string | null | undefined): string {
  return version ? `Relish ${version}` : "Relish";
}

export default function Settings() {
  const { type } = useTheme();
  const { user, log } = useApp();
  // The Log's calorie goal, read again each time Settings comes to the front (it may have changed on the Log).
  const [calorie_goals, set_calorie_goals] = useState<CalorieGoals | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void log?.get_goals().then(
        (value) => live && set_calorie_goals(value),
        () => {},
      );
      return () => {
        live = false;
      };
    }, [log]),
  );
  const { values, ready } = usePreferences();
  const { values: taste } = useOnboarding();
  const [link_problem, set_link_problem] = useState<string | null>(null);
  const mix = { cocktails: "Mostly cocktails", meals: "Mostly meals", both: "A bit of both" }[taste.interest];
  const eats =
    taste.diets.length === 0
      ? "Everything"
      : DIET_CHOICES.filter((c) => c.diet && taste.diets.includes(c.diet))
          .map((c) => c.label)
          .join(", ");
  const health = health_row_detail({
    calorie_goals,
    goal_count: taste.goals?.length ?? 0,
    show_calories: taste.show_calories !== false,
    glass_fl_oz: taste.water_glass_fl_oz ?? 8,
  });
  const pages = legal_page_urls(process.env.EXPO_PUBLIC_API_BASE_URL);
  const open = (category: Category) => router.push({ pathname: "/settings/[category]", params: { category } });
  const open_link = (url: string) => {
    set_link_problem(null);
    Linking.openURL(url).catch(() => set_link_problem(`Couldn’t open that link. You can email ${SUPPORT_EMAIL}.`));
  };
  return (
    <SettingsScreen title="Settings">
      <Group title="Your account">
        <Row
          label={CATEGORIES.account}
          detail={user?.email ?? "Your signed-in account"}
          icon="person-outline"
          onPress={() => open("account")}
        />
        <Row label={CATEGORIES.usage} detail="Your plan, photos left and purchases" icon="sparkles-outline" onPress={() => open("usage")} />
        <Row
          label={CATEGORIES["ai-usage"]}
          detail="See what’s left and when it resets"
          icon="stats-chart-outline"
          onPress={() => open("ai-usage")}
        />
      </Group>
      <Group title="Preferences">
        <Row
          label={CATEGORIES.preferences}
          detail={
            ready ? `${APPEARANCE_LABELS[values.appearance].label} · ${ACCENT_LABELS[values.accent].label} buttons` : "Loading preferences…"
          }
          icon="color-palette-outline"
          onPress={() => open("preferences")}
        />
        <Row label={CATEGORIES.taste} detail={`${mix} · ${eats}`} icon="restaurant-outline" onPress={() => open("taste")} />
        <Row label={CATEGORIES.health} detail={health} icon="nutrition-outline" onPress={() => open("health")} />
      </Group>
      <Group title="Support">
        <Row label={CATEGORIES.help} detail="How Relish works, and tips" icon="help-circle-outline" onPress={() => open("help")} />
        <Row
          label={CATEGORIES.feedback}
          detail="Suggest a feature or report a bug"
          icon="chatbubble-ellipses-outline"
          onPress={() => open("feedback")}
        />
        <Row
          label="Contact support"
          detail={SUPPORT_EMAIL}
          icon="mail-outline"
          trailing="open-outline"
          onPress={() => open_link(support_mail_url())}
        />
        {STORE_URL && (
          <Row
            label="Rate Relish"
            detail="Leave a review on Google Play"
            icon="star-outline"
            trailing="open-outline"
            onPress={() => open_link(STORE_URL as string)}
          />
        )}
      </Group>
      {pages && (
        <Group title="About">
          <Row
            label="Privacy policy"
            detail="What Relish keeps and why"
            icon="shield-checkmark-outline"
            trailing="open-outline"
            onPress={() => open_link(pages.privacy)}
          />
          <Row
            label="Terms of use"
            detail="The rules for using Relish"
            icon="document-text-outline"
            trailing="open-outline"
            onPress={() => open_link(pages.terms)}
          />
        </Group>
      )}
      {link_problem && <Notice tone="error">{link_problem}</Notice>}
      <Text
        style={[type.muted, { paddingHorizontal: 4, marginBottom: 8 }]}
      >{`${version_line(Constants.expoConfig?.version)} · Made by Benjamin Major`}</Text>
    </SettingsScreen>
  );
}
