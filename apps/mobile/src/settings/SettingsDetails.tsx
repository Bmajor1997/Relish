import { router, useFocusEffect } from "expo-router";
import { SheetModal } from "../ui/SheetModal";
import { useCallback, useRef, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../AppContext";
import { clear_account_device_data, delete_account, delete_account_problem } from "../auth/deleteAccount";
import { confirm_method } from "../auth/confirmMethod";
import { firebase } from "../auth/firebase";
import { remove_photo } from "../saved/photoStore";
import { FREE_OWN_RECIPES, FREE_SAVED_RECIPES } from "../paywall/plans";
import type { Allowance, Diet } from "../recipes/types";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { FEEDBACK_KINDS, FEEDBACK_TEXT, type FeedbackKind } from "../feedback/feedback";
import { InterestPicker } from "../onboarding/Choices";
import { GOAL_CHOICES, toggle_goal, type HealthGoal } from "../health/goals";
import { HealthSettings } from "./HealthSettings";
import { HEALTH_AND_NUTRITION, NUTRITION_DISCLAIMER, WHATS_NEW } from "../health/copy";
import Constants from "expo-constants";
import { ListPlaceholder } from "../ui/ListPlaceholder";
import { photos_line, usePlan } from "./usePlan";
import { version_line } from "./versionLine";
import { useOnboarding } from "../onboarding/OnboardingProvider";
import { automatic_diet } from "../onboarding/onboarding";
import { legal_page_urls, manage_subscription_url, SUPPORT_EMAIL, support_mail_url } from "./legalLinks";
import { subscriptions } from "../paywall/subscriptions";
import { usePreferences } from "./PreferencesProvider";
import { useTips } from "../tips/TipsProvider";
import { APPEARANCES, type Appearance } from "./preferences";
import { ACCENT_COLORS, type AccentColor, palette_for } from "../ui/palette";
import { CATEGORIES, type Category, ChoiceChips, Disclosure, Group, Row, SettingsScreen } from "./SettingsUI";
import { pressed_style } from "../ui/pressed";
import { AiUsageScreen } from "./AiUsageScreen";

/** How this account signs in, for the account card. */
export function signed_in_with(providers: string[] | undefined): string {
  if (providers?.includes("google.com")) return "Signed in with Google";
  if (providers?.includes("apple.com")) return "Signed in with Apple";
  return "Signed in with email";
}

/** "2 of 3 photos left" for free accounts. */
export function photos_left_line(plan: Allowance): string {
  const left = plan.free_photos_left ?? 0;
  return `${left} of ${plan.free_photos_total} photo${plan.free_photos_total === 1 ? "" : "s"} left`;
}

export function SettingsDetails({ category }: { category: Category }) {
  const { user } = useApp();
  return (
    <SettingsScreen title={CATEGORIES[category]} back back_label={category === "ai-usage" ? CATEGORIES.usage : undefined}>
      {category === "account" ? (
        <Account />
      ) : category === "preferences" ? (
        <Preferences />
      ) : category === "taste" ? (
        <Taste />
      ) : category === "health" ? (
        <HealthSettings />
      ) : category === "usage" ? (
        <Usage />
      ) : category === "ai-usage" ? (
        <AiUsageScreen key={user?.uid} />
      ) : category === "feedback" ? (
        <Feedback />
      ) : (
        <Help />
      )}
    </SettingsScreen>
  );
}

/** Diets are one at a time (Everything clears them); what to avoid can be any number, alongside the diet. */
export const DIET_GROUP = [
  { value: "everything", label: "Everything" },
  { value: "vegetarian", label: "Vegetarian" },
  { value: "vegan", label: "Vegan" },
  { value: "low-carb", label: "Low-carb" },
] as const;
export const AVOID_GROUP = [
  { value: "gluten-free", label: "Gluten" },
  { value: "dairy-free", label: "Dairy" },
  { value: "nut-free", label: "Nuts" },
  { value: "non-alcoholic", label: "Alcohol" },
] as const;
type DietValue = (typeof DIET_GROUP)[number]["value"];
type AvoidValue = (typeof AVOID_GROUP)[number]["value"];
const DIET_ONLY: Diet[] = ["vegetarian", "vegan", "low-carb"];

/** Choosing a diet replaces the one before (Everything clears it) and keeps what to avoid. */
export function choose_diet(diets: Diet[], choice: DietValue): Diet[] {
  const avoid = diets.filter((d) => !DIET_ONLY.includes(d));
  return choice === "everything" ? avoid : [choice, ...avoid];
}
/**
 * The one diet Settings shows, matching what recipes open in: vegan wins over vegetarian (as in automatic_diet), then
 * low-carb. Older saves and onboarding can hold more than one diet.
 */
export function main_diet(diets: Diet[]): DietValue {
  return (automatic_diet(diets) ?? (diets.includes("low-carb") ? "low-carb" : "everything")) as DietValue;
}
/** Avoiding something turns on or off on its own, beside the diet. Any extra diets collapse to the one shown. */
export function toggle_avoid(diets: Diet[], choice: AvoidValue): Diet[] {
  const next = diets.includes(choice) ? diets.filter((d) => d !== choice) : [...diets, choice];
  return choose_diet(next, main_diet(diets));
}

/**
 * Food preferences: what Home shows more of, the diet (one) and what to avoid (any), and what to see more of in
 * suggestions. Saved on this phone right away.
 */
function Taste() {
  const { type } = useTheme();
  const { values, update } = useOnboarding();
  const diet = main_diet(values.diets);
  const goals = values.goals ?? [];
  return (
    <>
      <Group title="What are you here for?">
        <View style={{ padding: 12 }}>
          <InterestPicker value={values.interest} onChange={(interest) => update({ interest })} />
        </View>
      </Group>
      <Group title="Diet">
        <View style={{ padding: 12 }}>
          <ChoiceChips
            label="Diet"
            single
            choices={DIET_GROUP}
            selected={(value) => value === diet}
            on_press={(value) => update({ diets: choose_diet(values.diets, value) })}
          />
        </View>
      </Group>
      <Group title="Avoid">
        <View style={{ padding: 12 }}>
          <ChoiceChips
            label="Avoid"
            choices={AVOID_GROUP}
            selected={(value) => values.diets.includes(value)}
            on_press={(value) => update({ diets: toggle_avoid(values.diets, value) })}
          />
        </View>
      </Group>
      <Group title="See more of">
        <View style={{ padding: 12 }}>
          <ChoiceChips
            label="See more of"
            choices={GOAL_CHOICES.filter((c) => c.goal !== null).map((c) => ({ value: c.goal as HealthGoal, label: c.label }))}
            selected={(value) => goals.includes(value)}
            on_press={(value) => update({ goals: toggle_goal(goals, value) })}
          />
        </View>
      </Group>
      <Text style={type.muted}>{'Recipes open in your diet. For others, use "Make it…" on a recipe.'}</Text>
    </>
  );
}

const FEEDBACK_ICONS: Record<FeedbackKind, "bulb-outline" | "bug-outline"> = { feature: "bulb-outline", bug: "bug-outline" };

/** Ported from Votic: two private forms, one for ideas and one for problems, and email for anything else. */
function Feedback() {
  const { type } = useTheme();
  const [problem, set_problem] = useState<string | null>(null);
  return (
    <>
      <Text style={type.muted}>Tell us what would make Relish better, or what went wrong. Only the Relish team sees it.</Text>
      <Group>
        {FEEDBACK_KINDS.map((kind) => (
          <Row
            key={kind}
            label={FEEDBACK_TEXT[kind].title}
            detail={FEEDBACK_TEXT[kind].detail}
            icon={FEEDBACK_ICONS[kind]}
            onPress={() => router.push({ pathname: "/feedback/[kind]", params: { kind } })}
          />
        ))}
        <Row
          label="Email support"
          detail={SUPPORT_EMAIL}
          icon="mail-outline"
          trailing="open-outline"
          onPress={() => {
            set_problem(null);
            Linking.openURL(support_mail_url()).catch(() =>
              set_problem(`Couldn’t open your email app. You can write to ${SUPPORT_EMAIL}.`),
            );
          }}
        />
      </Group>
      {problem && <Notice tone="error">{problem}</Notice>}
    </>
  );
}

function Account() {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { user, api, set_current } = useApp();
  const onboarding = useOnboarding();
  const [confirm, set_confirm] = useState(false);
  const [deleting, set_deleting] = useState(false);
  const [password, set_password] = useState("");
  const [delete_error, set_delete_error] = useState<string | null>(null);
  // Accounts made with Google or Apple have no password, so they confirm with that account instead.
  const method = confirm_method(user);
  // The plan line in the account card. Left out quietly if it can't load; Photo allowance shows the details.
  const [plan, set_plan] = useState<Allowance | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      api.allowance().then(
        (value) => live && set_plan(value),
        () => live && set_plan(null),
      );
      return () => {
        live = false;
      };
    }, [api]),
  );
  const [busy, set_busy] = useState(false);
  const [error, set_error] = useState<string | null>(null);
  const [notice, set_notice] = useState<string | null>(null);
  const pending = useRef(false);
  const insets = useSafeAreaInsets();
  async function run(action: "reset" | "sign-out") {
    if (pending.current) return;
    pending.current = true;
    set_busy(true);
    set_error(null);
    set_notice(null);
    try {
      if (action === "reset") {
        if (!user?.email) throw new Error("No email");
        await firebase.reset_password(user.email);
        set_notice("Password reset requested. Check your email for the next steps.");
      } else {
        // The recipe on screen is closed first, so nothing of this account shows while the start screen opens.
        set_current(null);
        // Someone who signed out has an account, so the start screen offers Log in first.
        onboarding.update({ entry: "sign-in" });
        await firebase.sign_out();
        set_confirm(false);
      }
    } catch {
      set_error(
        action === "reset"
          ? "Couldn’t request a password reset. Check your connection and try again."
          : "Couldn’t sign out. Check your connection and try again.",
      );
    } finally {
      pending.current = false;
      set_busy(false);
    }
  }
  async function run_delete() {
    const uid = user?.uid;
    if (pending.current || !uid) return;
    pending.current = true;
    set_busy(true);
    set_delete_error(null);
    try {
      await delete_account({
        confirm: async () => {
          if (method !== "password") return firebase.confirm_with_provider(method);
          if (!password) throw new Error("Enter your password to delete your account.");
          await firebase.confirm_password(password);
        },
        delete_server_data: () => api.delete_account(uid),
        delete_sign_in: () => firebase.delete_sign_in(),
        clear_device: () => clear_account_device_data(AsyncStorage, uid, remove_photo),
      });
      set_password("");
      set_current(null);
      set_deleting(false);
    } catch (problem) {
      set_delete_error(delete_account_problem(problem));
    } finally {
      pending.current = false;
      set_busy(false);
    }
  }
  return (
    <>
      <View style={styles.accountCard}>
        <View style={styles.avatar} accessible={false}>
          <Text style={styles.avatarText}>{(user?.email ?? "R").slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.accountEmail}>{user?.email ?? "Signed-in account"}</Text>
          <Text style={type.muted}>{signed_in_with(user?.providers)}</Text>
          {plan && (
            <View style={styles.planLine}>
              <Text style={type.muted}>{plan.premium ? "Premium" : `Free · ${photos_left_line(plan)}`}</Text>
              {!plan.premium && (
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="See Premium"
                  hitSlop={10}
                  onPress={() => router.push({ pathname: "/upgrade", params: { reason: "intro" } })}
                >
                  <Text style={styles.planLink}>See Premium</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
      </View>
      {!confirm && error && <Notice tone="error">{error}</Notice>}
      {notice && <Notice>{notice}</Notice>}
      {method === "password" && (
        <Group>
          <Row
            label="Change password"
            detail="We’ll email you a link to set a new one"
            icon="lock-closed-outline"
            onPress={() => {
              if (!busy && user?.email) void run("reset");
            }}
          />
        </Group>
      )}
      <Group>
        <Row
          label="Sign out"
          detail="Your saved recipes stay with your account"
          icon="log-out-outline"
          trailing={null}
          onPress={() => {
            if (busy) return;
            set_error(null);
            set_confirm(true);
          }}
        />
      </Group>
      <SheetModal
        visible={confirm}
        animation="none"
        on_close={() => {
          if (!busy) set_confirm(false);
        }}
      >
        <View style={[styles.overlay, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}>
          <ScrollView accessibilityViewIsModal contentContainerStyle={styles.dialog}>
            <Text accessibilityRole="header" style={type.title}>
              Sign out?
            </Text>
            <Text style={type.body}>
              Your saved recipes stay with your account on this device. Nobody else who signs in here can see them, and they’re back when
              you sign in again. Signing out does not delete your account.
            </Text>
            {error && <Notice tone="error">{error}</Notice>}
            <Button label="Cancel" variant="secondary" disabled={busy} onPress={() => set_confirm(false)} />
            <Button label="Confirm sign out" busy={busy} onPress={() => void run("sign-out")} />
          </ScrollView>
        </View>
      </SheetModal>
      {/* Set apart at the bottom: the one action that can't be undone (it asks first). */}
      <View style={{ marginTop: 24 }}>
        <Group>
          <Row
            label="Delete account"
            detail="Permanently removes your account and saved recipes"
            icon="trash-outline"
            trailing={null}
            danger
            onPress={() => {
              if (busy) return;
              set_delete_error(null);
              set_password("");
              set_deleting(true);
            }}
          />
        </Group>
      </View>
      <SheetModal
        visible={deleting}
        animation="none"
        on_close={() => {
          if (!busy) set_deleting(false);
        }}
      >
        <View style={[styles.overlay, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}>
          <ScrollView accessibilityViewIsModal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.dialog}>
            <Text accessibilityRole="header" style={type.title}>
              Delete your account?
            </Text>
            <Text style={type.body}>
              This can’t be undone. It deletes your sign-in, the feedback and ratings you sent, and your saved recipes, photos and settings
              on this phone.
            </Text>
            <Text style={type.body}>
              Deleting your account doesn’t cancel a Premium subscription. Cancel it first in your App Store or Google Play subscriptions.
            </Text>
            {method === "password" ? (
              <>
                <Text style={type.label}>PASSWORD</Text>
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={set_password}
                  secureTextEntry
                  autoComplete="current-password"
                  textContentType="password"
                  accessibilityLabel="Password"
                  accessibilityHint="Enter your password to confirm"
                  editable={!busy}
                />
              </>
            ) : (
              <Text style={type.body}>
                {`To confirm, choose your ${method === "google" ? "Google" : "Apple"} account again when asked.`}
              </Text>
            )}
            {delete_error && <Notice tone="error">{delete_error}</Notice>}
            <Button label="Cancel" variant="secondary" disabled={busy} onPress={() => set_deleting(false)} />
            <Button
              label={
                method === "password" ? "Delete account forever" : `Confirm with ${method === "google" ? "Google" : "Apple"} and delete`
              }
              busy={busy}
              disabled={method === "password" && !password}
              onPress={() => void run_delete()}
            />
          </ScrollView>
        </View>
      </SheetModal>
    </>
  );
}

function Preferences() {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const state = usePreferences();
  return (
    <>
      {!state.ready && !state.error && <Notice>Loading preferences…</Notice>}
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {!state.ready && state.error && <Button label="Retry loading preferences" onPress={state.reload} />}
      <Text accessibilityRole="header" style={type.heading}>
        Appearance
      </Text>
      {/* One compact selector: System | Light | Dark. */}
      <View accessibilityRole="radiogroup" accessibilityLabel="Appearance" style={styles.segments} testID="appearance-segments">
        {APPEARANCES.map((choice) => {
          const selected = state.values.appearance === choice;
          const disabled = !state.ready || state.busy;
          return (
            <Pressable
              key={choice}
              accessibilityRole="radio"
              accessibilityLabel={APPEARANCE_LABELS[choice].label}
              accessibilityHint={APPEARANCE_LABELS[choice].detail}
              accessibilityState={{ checked: selected, disabled }}
              disabled={disabled}
              onPress={() => void state.update("appearance", choice)}
              style={({ pressed }) => [styles.segment, selected && styles.segmentOn, pressed_style(pressed)]}
            >
              <Text style={[styles.segmentText, selected && styles.segmentTextOn]}>{APPEARANCE_LABELS[choice].short}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text accessibilityRole="header" style={type.heading}>
        Button color
      </Text>
      <View style={[styles.card, styles.accentCard]}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Button color" style={styles.swatches} testID="accent-swatches">
          {ACCENT_COLORS.map((choice) => (
            <AccentOption
              key={choice}
              choice={choice}
              selected={state.values.accent === choice}
              disabled={!state.ready || state.busy}
              onPress={() => void state.update("accent", choice)}
            />
          ))}
        </View>
        <AccentPreview />
      </View>
      <Text accessibilityRole="header" style={type.heading}>
        Photos
      </Text>
      <View style={styles.card}>
        <Toggle
          label="Pause photo wall"
          detail="Keep the Home photo wall still."
          value={state.values.pausePhotoWall}
          disabled={!state.ready || state.busy}
          onChange={(v) => void state.update("pausePhotoWall", v)}
        />
        <Toggle
          label="Keep offline cover photos"
          detail="Save a cover photo with each new recipe."
          value={state.values.saveCoverPhotos}
          disabled={!state.ready || state.busy}
          onChange={(v) => void state.update("saveCoverPhotos", v)}
        />
      </View>
      {state.busy ? <Notice>Saving preference…</Notice> : state.notice ? <Notice>{state.notice}</Notice> : null}
    </>
  );
}
export const APPEARANCE_LABELS: Record<Appearance, { label: string; short: string; detail: string }> = {
  system: { label: "Match phone", short: "System", detail: "Light or dark, following your phone’s setting" },
  light: { label: "Light", short: "Light", detail: "A light background, always" },
  dark: { label: "Dark", short: "Dark", detail: "A dark background, always" },
};

export const ACCENT_LABELS: Record<AccentColor, { label: string; detail: string }> = {
  coral: { label: "Coral", detail: "Relish’s own color" },
  blue: { label: "Blue", detail: "Blue buttons and highlights" },
  lime: { label: "Lime green", detail: "Lime green buttons and highlights" },
  yellow: { label: "Bright yellow", detail: "Bright yellow buttons and highlights" },
  tangerine: { label: "Tangerine", detail: "Tangerine orange buttons and highlights" },
  pink: { label: "Hot pink", detail: "Hot pink buttons and highlights" },
  violet: { label: "Electric violet", detail: "Electric violet buttons and highlights" },
  aqua: { label: "Aqua", detail: "Aqua buttons and highlights" },
};

/**
 * What the chosen color looks like right now: a button and a link, drawn with the current theme. Decorative (screen
 * readers hear the choice's name and "checked"), so it isn't focusable and does nothing when tapped.
 */
function AccentPreview() {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View
      style={styles.preview}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID="accent-preview"
    >
      <Text style={type.muted}>Preview</Text>
      <View style={styles.previewRow}>
        <View style={[styles.previewButton, { backgroundColor: colors.accent }]}>
          <Text style={{ color: colors.accentText, fontSize: 16, fontWeight: "700" }}>Save recipe</Text>
        </View>
        <Text style={{ color: colors.accentInk, fontSize: 16, fontWeight: "600", textDecorationLine: "underline" }}>See all</Text>
      </View>
    </View>
  );
}

/** One button-color choice: a round swatch of that color with its name under it, checked when it's the current one. */
function AccentOption({
  choice,
  selected,
  disabled,
  onPress,
}: {
  choice: AccentColor;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors, scheme, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { label, detail } = ACCENT_LABELS[choice];
  const own = palette_for(scheme, choice);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityHint={detail}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={`accent-${choice}`}
      style={({ pressed }) => [styles.swatchChoice, pressed_style(pressed), disabled && { opacity: 0.6 }]}
    >
      {/* The ring is the current choice's text color, so it shows on any swatch and in either theme. */}
      <View style={[styles.swatchRing, { borderColor: selected ? colors.text : "transparent" }]}>
        <View style={[styles.swatch, { backgroundColor: own.accent, borderColor: own.accentInk }]} accessible={false}>
          {selected && <Ionicons name="checkmark" size={22} color={own.accentText} accessible={false} />}
        </View>
      </View>
      <Text style={[type.muted, styles.swatchLabel, selected && { color: colors.text, fontWeight: "700" }]}>{label}</Text>
    </Pressable>
  );
}

function Toggle({
  label,
  detail,
  value,
  disabled,
  onChange,
}: {
  label: string;
  detail: string;
  value: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View style={styles.toggle}>
      <View style={styles.copy}>
        <Text style={type.body}>{label}</Text>
        <Text style={type.muted}>{detail}</Text>
      </View>
      <Switch
        accessibilityLabel={label}
        accessibilityHint={detail}
        accessibilityState={{ disabled, checked: value }}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: colors.accentInk, false: colors.raised }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

/** Premium: the plan first, in numbers, then the way to Premium (or to manage it), the fine print folded away, and
 * "Restore purchase" as a small link at the bottom. Checking happens on its own each time the screen opens. */
function Usage() {
  const { type, colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { state, counts, retry } = usePlan();
  const [error, set_error] = useState<string | null>(null);
  const [notice, set_notice] = useState<string | null>(null);
  const [restoring, set_restoring] = useState(false);
  const plan = state.status === "ready" ? state.plan : null;
  async function restore() {
    if (restoring) return;
    set_restoring(true);
    set_error(null);
    set_notice(null);
    const outcome = await subscriptions.restore();
    set_restoring(false);
    if (outcome.kind === "failed") set_error(outcome.message);
    else if (outcome.kind === "purchased") {
      set_notice("Premium is on for this account.");
      retry();
    }
  }
  const open_page = (url: string) => {
    set_error(null);
    Linking.openURL(url).catch(() => set_error("Couldn’t open that page. Check your connection and try again."));
  };
  const meters = plan
    ? [
        ...(plan.premium || plan.free_photos_left == null
          ? []
          : [
              {
                key: "photos",
                label: "Free photos",
                used: plan.free_photos_total - plan.free_photos_left,
                total: plan.free_photos_total,
              },
            ]),
        ...(counts && !plan.premium
          ? [
              { key: "saved", label: "Saved recipes", used: counts.saved, total: FREE_SAVED_RECIPES },
              { key: "own", label: "My Recipes", used: counts.own, total: FREE_OWN_RECIPES },
            ]
          : []),
      ]
    : [];
  return (
    <>
      {state.status === "loading" && <ListPlaceholder label="Checking your plan" rows={2} />}
      {state.status === "error" && (
        <>
          <Notice>{"Couldn't check your plan. Check your connection and try again."}</Notice>
          <Button label="Try again" variant="secondary" onPress={retry} />
        </>
      )}
      {plan && (
        <View style={styles.planCard} testID="plan-card">
          <Text style={type.title}>{plan.premium ? "Premium" : "Free plan"}</Text>
          <Text style={type.muted}>{photos_line(plan)}</Text>
          {meters.map((m) => (
            <View
              key={m.key}
              style={{ gap: 8 }}
              accessible
              accessibilityLabel={`${m.label}: ${m.used} of ${m.total} used`}
              testID={`plan-meter-${m.key}`}
            >
              <View style={styles.meterHead}>
                <Text style={type.body}>{m.label}</Text>
                <Text style={[type.body, { fontWeight: "600" }]}>{`${m.used} of ${m.total}`}</Text>
              </View>
              <View style={styles.meterTrack}>
                <View style={[styles.meterFill, { width: `${Math.min(100, Math.round((m.used / Math.max(1, m.total)) * 100))}%` }]} />
              </View>
            </View>
          ))}
        </View>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      {notice && <Notice>{notice}</Notice>}
      {plan && !plan.premium && (
        <View style={styles.planCard} testID="plan-benefits">
          <Text style={type.heading}>What Premium adds</Text>
          {PREMIUM_BENEFITS.map((line) => (
            <View key={line} style={styles.benefit}>
              <Ionicons name="checkmark-circle" size={20} color={colors.accentInk} accessible={false} />
              <Text style={[type.body, { flex: 1 }]}>{line}</Text>
            </View>
          ))}
          <Button label="Upgrade to Premium" onPress={() => router.push({ pathname: "/upgrade", params: { reason: "intro" } })} />
        </View>
      )}
      <Group>
        <Row
          label={CATEGORIES["ai-usage"]}
          detail="What's left and when it resets"
          icon="stats-chart-outline"
          onPress={() => router.push({ pathname: "/settings/[category]", params: { category: "ai-usage" } })}
        />
      </Group>
      {plan?.premium && (
        <Group>
          <Row
            label="Manage subscription"
            detail={`Change or cancel in ${Platform.OS === "ios" ? "the App Store" : "Google Play"}`}
            icon="card-outline"
            trailing="open-outline"
            onPress={() => open_page(manage_subscription_url(Platform.OS))}
          />
        </Group>
      )}
      <Group>
        <Disclosure label="How free photos count" icon="information-circle-outline">
          <Text style={type.body}>
            A photo counts when it returns a meal, a drink or a recipe card&apos;s recipe. Failed requests and photos with none of those
            don’t use a free photo. Opening a Home photo-wall recipe is free.
          </Text>
          <Text style={type.body}>
            {`The free plan keeps up to ${FREE_SAVED_RECIPES} recipes in Saved and ${FREE_OWN_RECIPES} of your own in My Recipes. The ones you have always stay yours.`}
          </Text>
        </Disclosure>
      </Group>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Restore purchase"
        accessibilityHint="If you bought Premium on another phone"
        disabled={restoring}
        onPress={() => void restore()}
        style={({ pressed }) => [styles.smallLink, pressed_style(pressed)]}
      >
        <Text style={type.muted}>{restoring ? "Checking with the store…" : "Bought Premium on another phone? "}</Text>
        {!restoring && <Text style={styles.linkText}>Restore purchase</Text>}
      </Pressable>
    </>
  );
}

export const PREMIUM_BENEFITS = [
  "Unlimited recipe photos and saved recipes",
  "All your family recipes in My Recipes",
  "Every diet version of a recipe",
  "Meal planner, pantry and nutrition tools",
] as const;

/** "New: see a dish's health…" → "See a dish's health…", for the list in Help. */
export function whats_new_line(line: string): string {
  const text = line.replace(/^New: /, "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Help as a list of topics that open in place, with What's new as its own row (with the version). */
function Help() {
  const { type } = useTheme();
  const tips = useTips();
  const [tips_reset, set_tips_reset] = useState(false);
  const pages = legal_page_urls(process.env.EXPO_PUBLIC_API_BASE_URL);
  const [problem, set_problem] = useState<string | null>(null);
  const privacy_link = pages && (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel="Read the privacy policy"
      onPress={() => {
        set_problem(null);
        Linking.openURL(pages.privacy).catch(() => set_problem("Couldn’t open that page. Check your connection and try again."));
      }}
      style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}
    >
      <Text style={[type.body, { fontWeight: "600", textDecorationLine: "underline" }]}>Read the privacy policy</Text>
    </Pressable>
  );
  return (
    <>
      <Group>
        <Disclosure label="Getting started" icon="camera-outline" testID="help-getting-started">
          <Text style={type.body}>
            Tap Snap, take a photo or choose one from your gallery, then tap Send. Choose another match if needed. Open a recipe to adjust
            servings, request a diet version, save it, or share its text.
          </Text>
          <Button
            label={tips_reset ? "Camera tip will show on Home" : "Show camera tip again"}
            variant="secondary"
            onPress={() => {
              tips.reset();
              set_tips_reset(true);
            }}
          />
        </Disclosure>
        <Disclosure label="Your Kitchen" icon="restaurant-outline">
          <Text style={type.body}>
            Saved recipes are in Kitchen. Add ingredients in Pantry, then tap Explore recipes to see matches. In Meal plan, choose recipes
            for the week and send their ingredients to your shopping list. To track what you had, use Add in the Log.
          </Text>
        </Disclosure>
        <Disclosure label="Photos & AI" icon="sparkles-outline">
          <Text style={type.body}>
            Your photo goes to our recipe server and OpenAI to identify the dish, and isn&apos;t added to Saved.
          </Text>
          {privacy_link}
        </Disclosure>
        <Disclosure label="Your data" icon="lock-closed-outline">
          <Text style={type.body}>
            Each account&apos;s saved recipes are kept separately on this phone, and are still there when you sign in again.
          </Text>
          {privacy_link}
        </Disclosure>
        <Disclosure label="Nutrition & calories" icon="nutrition-outline">
          <Text style={type.body}>
            Relish works out nutrition from USDA values for the ingredients as written, and drinks&apos; standard drinks from typical
            strengths. Badges like High protein state a recipe&apos;s own numbers. You can hide calories, set a daily goal and choose your
            water glass in Settings → {HEALTH_AND_NUTRITION}.
          </Text>
          <Text style={type.body}>{NUTRITION_DISCLAIMER}</Text>
        </Disclosure>
        <Disclosure label="Recipe guidance" icon="alert-circle-outline">
          <Text style={type.body}>
            Recipes represent the kind of dish or drink, rather than the restaurant’s exact recipe. Photos cannot reveal every ingredient.
            Check ingredients and labels when allergies matter. Leaving out an ingredient doesn’t remove traces of it from shared kitchens
            or packaged foods.
          </Text>
        </Disclosure>
      </Group>
      <Group>
        <Disclosure label={`What's new in ${version_line(Constants.expoConfig?.version)}`} icon="gift-outline">
          <View testID="whats-new" style={{ gap: 8 }}>
            {Object.entries(WHATS_NEW).map(([screen, line]) => (
              <Text key={screen} style={type.body}>{`• ${whats_new_line(line)}`}</Text>
            ))}
          </View>
        </Disclosure>
      </Group>
      {problem && <Notice tone="error">{problem}</Notice>}
    </>
  );
}
const create_styles = (colors: Palette) =>
  StyleSheet.create({
    card: { borderWidth: 1, borderColor: colors.border, borderRadius: 18, backgroundColor: colors.surface, overflow: "hidden" },
    toggle: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      padding: 16,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    copy: { flex: 1, gap: 8 },
    radio: {
      width: 24,
      height: 24,
      borderRadius: 12,
      borderWidth: 2,
      borderColor: colors.control,
      alignItems: "center",
      justifyContent: "center",
    },
    accentCard: { padding: 12, gap: 12 },
    planCard: { borderRadius: 18, backgroundColor: colors.surface, padding: 16, gap: 12 },
    meterHead: { flexDirection: "row", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
    meterTrack: { height: 8, borderRadius: 4, backgroundColor: colors.raised, overflow: "hidden" },
    meterFill: { height: 8, borderRadius: 4, backgroundColor: colors.text },
    benefit: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
    smallLink: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", minHeight: 48 },
    linkText: { color: colors.accentInk, fontSize: 16, fontWeight: "600" },
    segments: { flexDirection: "row", padding: 4, gap: 4, borderRadius: 24, backgroundColor: colors.surface },
    segment: { flex: 1, minHeight: 44, borderRadius: 20, alignItems: "center", justifyContent: "center" },
    // Selected is the accent (palette.ts: selected states).
    segmentOn: { backgroundColor: colors.accent },
    segmentText: { color: colors.text, fontSize: 16, fontWeight: "600" },
    segmentTextOn: { color: colors.accentText },
    swatches: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-start", rowGap: 8 },
    swatchChoice: { width: 84, minHeight: 88, alignItems: "center", gap: 4, paddingVertical: 4 },
    swatchRing: { width: 54, height: 54, borderRadius: 27, borderWidth: 3, alignItems: "center", justifyContent: "center" },
    swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
    swatchLabel: { textAlign: "center" },
    preview: { gap: 8, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    previewRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 16 },
    previewButton: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
    overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: "center", paddingHorizontal: 20 },
    accountCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
      padding: 16,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accentTint, alignItems: "center", justifyContent: "center" },
    avatarText: { color: colors.accentInk, fontSize: 20, fontWeight: "600" },
    accountEmail: { color: colors.text, fontSize: 16, fontWeight: "600" },
    planLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 4 },
    planLink: { color: colors.accentInk, fontSize: 14, fontWeight: "600" },
    deleteLink: { marginTop: 24, alignItems: "center", gap: 4, paddingVertical: 12, minHeight: 48 },
    deleteText: { color: colors.danger, fontSize: 16, fontWeight: "600" },
    input: {
      minHeight: 54,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      color: colors.text,
      fontSize: 16,
      paddingHorizontal: 16,
    },
    dialog: { padding: 24, gap: 12, backgroundColor: colors.surface, borderRadius: 18, maxWidth: 600, width: "100%", alignSelf: "center" },
  });
