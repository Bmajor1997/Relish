// Settings, from most personal to least: who you are (the profile card), your plan (the Premium card, with real
// numbers), your preferences (Appearance, Food preferences, Log & nutrition), then Help & info. Each row's summary
// stays on one line.
import Ionicons from "@expo/vector-icons/Ionicons";
import Constants from "expo-constants";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useApp } from "../../AppContext";
import type { CalorieGoals } from "../../health/logFacts";
import { log_row_detail } from "../../settings/logRowDetail";
import { CATEGORIES, type Category, Group, Row, SettingsScreen } from "../../settings/SettingsUI";
import { usePreferences } from "../../settings/PreferencesProvider";
import { DIET_CHOICES } from "../../onboarding/onboarding";
import { useOnboarding } from "../../onboarding/OnboardingProvider";
import { ACCENT_LABELS, APPEARANCE_LABELS } from "../../settings/SettingsDetails";
import { legal_page_urls, STORE_URL, SUPPORT_EMAIL } from "../../settings/legalLinks";
import { photos_line, usePlan } from "../../settings/usePlan";
import { version_line } from "../../settings/versionLine";
import { pressed_style } from "../../ui/pressed";
import { Notice, useTheme, useThemedStyles, type Palette } from "../../ui/theme";

export { version_line };

export default function Settings() {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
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
  const { state: plan_state, retry } = usePlan();
  const [link_problem, set_link_problem] = useState<string | null>(null);
  const mix = { cocktails: "Mostly cocktails", meals: "Mostly meals", both: "A bit of both" }[taste.interest];
  const eats =
    taste.diets.length === 0
      ? "Everything"
      : taste.diets.length > 1
        ? `${taste.diets.length} diets`
        : (DIET_CHOICES.find((c) => c.diet === taste.diets[0])?.label ?? "Everything");
  const pages = legal_page_urls(process.env.EXPO_PUBLIC_API_BASE_URL);
  const open = (category: Category) => router.push({ pathname: "/settings/[category]", params: { category } });
  const open_link = (url: string) => {
    set_link_problem(null);
    Linking.openURL(url).catch(() => set_link_problem(`Couldn’t open that link. You can email ${SUPPORT_EMAIL}.`));
  };
  const plan = plan_state.status === "ready" ? plan_state.plan : null;
  return (
    <SettingsScreen title="Settings">
      {/* Who you are: one card, with the plan as a badge. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Account, ${user?.email ?? "your signed-in account"}${plan ? `, ${plan.premium ? "Premium" : "Free"} plan` : ""}`}
        onPress={() => open("account")}
        style={({ pressed }) => [styles.profile, pressed_style(pressed)]}
        testID="settings-profile"
      >
        <View style={styles.avatar} accessible={false}>
          <Text style={styles.avatarText}>{(user?.email ?? "R").slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.email} numberOfLines={1}>
            {user?.email ?? "Your signed-in account"}
          </Text>
          {plan && (
            <View style={[styles.badge, plan.premium && styles.badgePremium]}>
              <Text style={[styles.badgeText, plan.premium && styles.badgePremiumText]}>{plan.premium ? "Premium" : "Free"}</Text>
            </View>
          )}
        </View>
        <Ionicons name="chevron-forward" size={18} color={styles.chevron.color} accessible={false} />
      </Pressable>

      {/* Your plan, in numbers: photos left and the way to Premium (or that it's on). */}
      <View style={styles.planCard} testID="settings-plan">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${CATEGORIES.usage}. ${plan ? photos_line(plan) : plan_state.status === "error" ? "Couldn't check your plan" : "Checking your plan"}`}
          onPress={() => open("usage")}
          style={({ pressed }) => [styles.planRow, pressed_style(pressed)]}
        >
          <Ionicons name="sparkles-outline" size={21} color={styles.chevron.color} accessible={false} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.planTitle}>{plan?.premium ? "Premium is on" : CATEGORIES.usage}</Text>
            <Text style={type.muted}>
              {plan ? photos_line(plan) : plan_state.status === "error" ? "Couldn't check your plan" : "Checking your plan…"}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={styles.chevron.color} accessible={false} />
        </Pressable>
        {plan_state.status === "error" && (
          <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={retry} style={styles.secondaryAction}>
            <Text style={styles.secondaryText}>Try again</Text>
          </Pressable>
        )}
        {plan && !plan.premium && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Upgrade to Premium"
            onPress={() => router.push({ pathname: "/upgrade", params: { reason: "intro" } })}
            style={({ pressed }) => [styles.upgrade, pressed_style(pressed)]}
          >
            <Text style={styles.upgradeText}>Upgrade to Premium</Text>
          </Pressable>
        )}
      </View>

      <Group title="Preferences">
        <Row
          label={CATEGORIES.preferences}
          detail={ready ? `${APPEARANCE_LABELS[values.appearance].short} · ${ACCENT_LABELS[values.accent].label}` : "…"}
          icon="color-palette-outline"
          onPress={() => open("preferences")}
        />
        <Row label={CATEGORIES.taste} detail={`${mix} · ${eats}`} icon="restaurant-outline" onPress={() => open("taste")} />
        <Row
          label={CATEGORIES.health}
          detail={log_row_detail(calorie_goals, taste.show_calories !== false, taste.water_glass_fl_oz ?? 8)}
          icon="nutrition-outline"
          onPress={() => open("health")}
        />
      </Group>
      <Group title="Help & info">
        <Row label={CATEGORIES.help} detail="How Relish works, and what's new" icon="help-circle-outline" onPress={() => open("help")} />
        <Row
          label={CATEGORIES.feedback}
          detail="Ideas, problems, or email support"
          icon="chatbubble-ellipses-outline"
          onPress={() => open("feedback")}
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
        {pages && (
          <Row
            label="Privacy policy"
            detail="What Relish keeps and why"
            icon="shield-checkmark-outline"
            trailing="open-outline"
            onPress={() => open_link(pages.privacy)}
          />
        )}
        {pages && (
          <Row
            label="Terms of use"
            detail="The rules for using Relish"
            icon="document-text-outline"
            trailing="open-outline"
            onPress={() => open_link(pages.terms)}
          />
        )}
      </Group>
      {link_problem && <Notice tone="error">{link_problem}</Notice>}
      <Text
        style={[type.muted, { paddingHorizontal: 4, marginBottom: 8 }]}
      >{`${version_line(Constants.expoConfig?.version)} · Made by Benjamin Major`}</Text>
    </SettingsScreen>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    profile: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
      padding: 16,
      minHeight: 80,
      borderRadius: 18,
      backgroundColor: colors.surface,
    },
    avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.raised, alignItems: "center", justifyContent: "center" },
    avatarText: { color: colors.text, fontSize: 20, fontWeight: "600" },
    email: { color: colors.text, fontSize: 16, fontWeight: "600" },
    badge: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: colors.raised },
    badgeText: { color: colors.muted, fontSize: 12, fontWeight: "700" },
    // Premium is a status, not a button: the accent's text color on its soft tint.
    badgePremium: { backgroundColor: colors.accentTint },
    badgePremiumText: { color: colors.accentInk },
    chevron: { color: colors.muted },
    planCard: { borderRadius: 18, backgroundColor: colors.surface, padding: 16, gap: 12 },
    planRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
    planTitle: { color: colors.text, fontSize: 16, fontWeight: "600" },
    upgrade: { minHeight: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
    upgradeText: { color: colors.accentText, fontSize: 16, fontWeight: "700" },
    secondaryAction: {
      minHeight: 44,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    secondaryText: { color: colors.text, fontSize: 16, fontWeight: "600" },
  });
