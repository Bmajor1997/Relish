import { createRequire } from "node:module";
import { createElement, type ReactElement, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OnboardingProvider } from "../src/onboarding/OnboardingProvider";
import { PreferencesProvider, usePreferences } from "../src/settings/PreferencesProvider";
import { SettingsDetails } from "../src/settings/SettingsDetails";
import Settings from "../src/app/(tabs)/settings";
import CategoryScreen from "../src/app/settings/[category]";
import { parse_allowance } from "../src/recipes/parse";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  findAllByType: (type: string) => Instance[];
  findAllByProps: (props: Record<string, unknown>) => Instance[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
  findByProps: (props: Record<string, unknown>) => Instance;
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void; update: (node: ReactElement) => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  user: { uid: "first", email: "first@example.test" },
  get: vi.fn(),
  set: vi.fn(),
  allowance: vi.fn(),
  list: vi.fn(),
  reset_password: vi.fn(),
  sign_out: vi.fn(),
  confirm_password: vi.fn(),
  restore: vi.fn(),
  delete_sign_in: vi.fn(),
  delete_account: vi.fn(),
  remove_item: vi.fn(),
  set_current: vi.fn(),
  push: vi.fn(),
  back: vi.fn(),
  replace: vi.fn(),
  canGoBack: vi.fn(),
  category: "preferences",
  goals: { daily: null } as { daily: number | null },
  set_goals: vi.fn(),
}));
vi.mock("../src/cook/phoneAlerts", async () => (await import("./notificationsMock")).module);
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: mocks.get, setItem: mocks.set, removeItem: mocks.remove_item },
}));
vi.mock("../src/AppContext", () => {
  const api = { allowance: mocks.allowance, delete_account: mocks.delete_account };
  const saved = { list: mocks.list };
  const log = {
    get_goals: async () => mocks.goals,
    set_goals: async (goals: typeof mocks.goals) => {
      mocks.set_goals(goals);
      mocks.goals = goals;
    },
  };
  return { useApp: () => ({ user: mocks.user, api, saved, log, set_current: mocks.set_current }) };
});
vi.mock("../src/auth/firebase", () => ({
  firebase: {
    reset_password: mocks.reset_password,
    sign_out: mocks.sign_out,
    confirm_password: mocks.confirm_password,
    delete_sign_in: mocks.delete_sign_in,
  },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "0.1.0" } } }));
vi.mock("../src/paywall/subscriptions", () => ({ subscriptions: { restore: mocks.restore } }));
vi.mock("../src/saved/photoStore", () => ({ remove_photo: vi.fn(), keep_photo: vi.fn() }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Switch: "Switch",
  Image: "Image",
  TextInput: "TextInput",
  ActivityIndicator: "ActivityIndicator",
  Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
  Modal: ({ visible, children, ...props }: { visible: boolean; children: ReactElement }) =>
    createElement("Modal", props, visible ? children : null),
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 },
  Platform: { OS: "android" },
  Share: { share: vi.fn().mockResolvedValue({ action: "sharedAction" }) },
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("expo-router", () => ({
  router: { push: mocks.push, back: mocks.back, replace: mocks.replace, canGoBack: mocks.canGoBack },
  useLocalSearchParams: () => ({ category: mocks.category }),
  useFocusEffect: (fn: () => void | (() => void)) => useEffect(fn, [fn]),
}));
const mounted: Rendered[] = [];
async function render(node: ReactElement) {
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(OnboardingProvider, null, createElement(PreferencesProvider, null, node)));
  });
  mounted.push(tree);
  return tree;
}
async function press(tree: Rendered, label: string) {
  await act(async () => {
    await (tree.root.findByProps({ accessibilityLabel: label }).props.onPress as () => void | Promise<void>)();
  });
}
const text = (tree: Rendered) => JSON.stringify(tree.toJSON());
beforeEach(() => {
  vi.resetAllMocks();
  mocks.user = { uid: "first", email: "first@example.test" };
  mocks.get.mockResolvedValue(null);
  mocks.set.mockResolvedValue(undefined);
  mocks.list.mockResolvedValue([]);
  mocks.allowance.mockResolvedValue({ premium: false, free_photos_left: 2, free_photos_total: 3 });
  mocks.reset_password.mockResolvedValue(undefined);
  mocks.sign_out.mockResolvedValue(undefined);
  mocks.canGoBack.mockReturnValue(true);
  mocks.category = "preferences";
});
afterEach(async () => {
  await act(async () => {
    for (const tree of mounted.splice(0)) tree.unmount();
  });
});

describe("Settings interactions", () => {
  it("leads with a profile card and a Premium card with real numbers, then opens each category", async () => {
    const tree = await render(createElement(Settings));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    const profile = tree.root.findByProps({ testID: "settings-profile" });
    expect(String(profile.props.accessibilityLabel)).toBe("Account, first@example.test, Free plan");
    expect(text(tree)).toContain("2 of 3 photos left");
    await press(tree, "Upgrade to Premium");
    expect(mocks.push).toHaveBeenLastCalledWith({ pathname: "/upgrade", params: { reason: "intro" } });
    await act(async () => (profile.props.onPress as () => void)());
    expect(mocks.push).toHaveBeenLastCalledWith({ pathname: "/settings/[category]", params: { category: "account" } });
    await press(tree, "Premium. 2 of 3 photos left");
    expect(mocks.push).toHaveBeenLastCalledWith({ pathname: "/settings/[category]", params: { category: "usage" } });
    for (const [label, category] of [
      ["Appearance & photos", "preferences"],
      ["Food preferences", "taste"],
      ["Log & nutrition", "health"],
      ["Help", "help"],
      ["Send feedback", "feedback"],
    ]) {
      await press(tree, label);
      expect(mocks.push).toHaveBeenLastCalledWith({ pathname: "/settings/[category]", params: { category } });
    }
    // Two groups below the cards, and Contact support lives inside Send feedback now.
    const headers = tree.root.findAll((i) => i.props.accessibilityRole === "header").map((i) => i.props.children);
    expect(headers).toEqual(["Settings", "Preferences", "Help & info"]);
    expect(text(tree)).not.toContain("Contact support");
  });
  it("shows Couldn't check your plan with Try again on the hub instead of Checking forever", async () => {
    mocks.allowance
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ premium: false, free_photos_left: 1, free_photos_total: 3 });
    const tree = await render(createElement(Settings));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(text(tree)).toContain("Couldn't check your plan");
    await press(tree, "Try again");
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(text(tree)).toContain("1 of 3 photos left");
  });
  it("Food preferences: interest, one diet, anything to avoid, and what to see more of", async () => {
    const tree = await render(createElement(SettingsDetails, { category: "taste" }));
    expect(text(tree)).toContain("What are you here for?");
    const saved = () => JSON.parse(String(mocks.set.mock.calls.at(-1)![1])) as Record<string, unknown>;
    const state = (label: string) =>
      (
        tree.root.findAll((i) => i.props.accessibilityLabel === label && typeof i.props.onPress === "function")[0].props
          .accessibilityState as {
          checked: boolean;
        }
      ).checked;
    expect(state("Everything")).toBe(true);
    await press(tree, "Vegetarian");
    await press(tree, "Nuts");
    expect(saved().diets).toEqual(["vegetarian", "nut-free"]);
    // A diet is one at a time: Vegan replaces Vegetarian and keeps what to avoid.
    await press(tree, "Vegan");
    expect(saved().diets).toEqual(["vegan", "nut-free"]);
    expect(state("Vegetarian")).toBe(false);
    await press(tree, "Everything");
    expect(saved().diets).toEqual(["nut-free"]);
    await press(tree, "More protein");
    await press(tree, "Fewer drinks");
    expect(saved().goals).toEqual(["more-protein", "fewer-drinks"]);
    expect(state("More protein")).toBe(true);
    expect(tree.root.findAllByProps({ accessibilityLabel: "Show calories" })).toHaveLength(0);
    expect(text(tree)).not.toContain("None of these");
  });
  it("sets the daily calorie goal the Log uses, within 1,200 to 6,000, and the water glass size", async () => {
    mocks.goals = { daily: 2000 };
    const tree = await render(createElement(SettingsDetails, { category: "health" }));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    const input = () => tree.root.findAll((i) => i.type === "TextInput" && i.props.accessibilityLabel === "Daily calorie goal")[0];
    expect(input()).toBeUndefined();
    expect(text(tree)).toContain("2,000 cal/day");
    await press(tree, "Daily calorie goal");
    expect(input().props.value).toBe("2000");
    await act(async () => (input().props.onChangeText as (t: string) => void)("900"));
    await press(tree, "Save goal");
    expect(text(tree)).toMatch(/1,200/);
    expect(mocks.set_goals).not.toHaveBeenCalled();
    await act(async () => (input().props.onChangeText as (t: string) => void)("1800"));
    await press(tree, "Save goal");
    expect(mocks.set_goals).toHaveBeenLastCalledWith({ daily: 1800 });
    expect(text(tree)).toContain("1,800 cal/day");
    expect(input()).toBeUndefined();
    await press(tree, "Water glass size");
    const size = (label: string) =>
      tree.root.findAll((i) => i.props.accessibilityRole === "radio" && i.props.accessibilityLabel === label)[0];
    expect(size("8 fl oz").props.accessibilityState).toEqual({ checked: true });
    await press(tree, "16 fl oz");
    const saved = JSON.parse(String(mocks.set.mock.calls.at(-1)![1])) as Record<string, unknown>;
    expect(saved.water_glass_fl_oz).toBe(16);
    expect(size("16 fl oz")).toBeUndefined();
    expect(text(tree)).toContain("16 fl oz");
    await press(tree, "Water glass size");
    expect(size("16 fl oz").props.accessibilityState).toEqual({ checked: true });
  });
  it("offers one daily goal: no Daily | Weekly choice and no weekly goal (D1)", async () => {
    mocks.goals = { daily: 2000 };
    const tree = await render(createElement(SettingsDetails, { category: "health" }));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(tree.root.findAll((i) => i.props.accessibilityRole === "tab")).toHaveLength(0);
    expect(tree.root.findAll((i) => i.type === "TextInput" && i.props.accessibilityLabel === "Weekly calorie goal")).toHaveLength(0);
    expect(text(tree)).not.toMatch(/weekly goal|Monday to Sunday/i);
    expect(text(tree)).toContain("2,000 cal/day");
  });
  it("shows the diet recipes open in when older saves hold more than one, and collapses them on the next change", async () => {
    mocks.get.mockImplementation(async (key: string) =>
      key.includes("onboarding") ? JSON.stringify({ interest: "both", diets: ["vegetarian", "vegan", "gluten-free"], goals: [] }) : null,
    );
    const tree = await render(createElement(SettingsDetails, { category: "taste" }));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    const state = (label: string) =>
      (
        tree.root.findAll((i) => i.props.accessibilityLabel === label && typeof i.props.onPress === "function")[0].props
          .accessibilityState as {
          checked: boolean;
        }
      ).checked;
    expect(state("Vegan")).toBe(true);
    expect(state("Vegetarian")).toBe(false);
    await press(tree, "Dairy");
    const saved = JSON.parse(String(mocks.set.mock.calls.at(-1)![1])) as Record<string, unknown>;
    expect(saved.diets).toEqual(["vegan", "gluten-free", "dairy-free"]);
  });
  it("Log & nutrition: calorie visibility and the Weekly Wrap switch, with recommendation goals moved out", async () => {
    const tree = await render(createElement(SettingsDetails, { category: "health" }));
    expect(text(tree)).not.toContain("Recommendation goals");
    const saved = () => JSON.parse(String(mocks.set.mock.calls.at(-1)![1])) as Record<string, unknown>;
    const show = tree.root.findByProps({ accessibilityLabel: "Show calories" });
    expect(show.props.value).toBe(true);
    await act(async () => (show.props.onValueChange as (v: boolean) => void)(false));
    expect(saved().show_calories).toBe(false);
    expect(text(tree)).not.toContain("Daily calorie goal");
    const wrap = tree.root.findByProps({ accessibilityLabel: "Weekly Wrap" });
    expect(wrap.props.value).toBe(true);
    await act(async () => (wrap.props.onValueChange as (v: boolean) => void)(false));
    expect(saved().weekly_wrap).toBe(false);
    expect(tree.root.findByProps({ accessibilityLabel: "Weekly Wrap" }).props.value).toBe(false);
  });
  it("Help is a list of topics that open in place, with What's new (capitalized) as its own row", async () => {
    const tree = await render(createElement(SettingsDetails, { category: "help" }));
    expect(text(tree)).not.toContain("Calories and nutrition are estimates");
    await press(tree, "Nutrition & calories");
    expect(text(tree)).toContain("Calories and nutrition are estimates to guide you, not medical advice.");
    expect(text(tree)).toContain("Log & nutrition");
    await press(tree, "What's new in Relish 0.1.0");
    const { WHATS_NEW } = await import("../src/health/copy");
    const { whats_new_line } = await import("../src/settings/SettingsDetails");
    for (const line of Object.values(WHATS_NEW)) expect(text(tree)).toContain(whats_new_line(line));
    expect(whats_new_line("New: see a dish's health.")).toBe("See a dish's health.");
    // The camera tip is under Getting started now, not at the top.
    expect(tree.root.findAllByProps({ accessibilityLabel: "Show camera tip again" })).toHaveLength(0);
    await press(tree, "Getting started");
    expect(tree.root.findAllByProps({ accessibilityLabel: "Show camera tip again" }).length).toBeGreaterThan(0);
  });
  it("Send feedback has one title, sentence-case rows and Email support", async () => {
    const tree = await render(createElement(SettingsDetails, { category: "feedback" }));
    expect(text(tree)).not.toContain("Send us feedback");
    expect(text(tree)).toContain("Suggest a feature");
    expect(text(tree)).toContain("Report a bug");
    expect(tree.root.findAllByProps({ accessibilityLabel: "Email support" }).length).toBeGreaterThan(0);
  });
  it("handles unknown routes and returns to the hub without a history entry", async () => {
    mocks.category = "not-a-category";
    mocks.canGoBack.mockReturnValue(false);
    const tree = await render(createElement(CategoryScreen));
    expect(text(tree)).toContain("isn’t available");
    await press(tree, "Back to Settings");
    expect(mocks.replace).toHaveBeenCalledWith("/(tabs)/settings");
  });
  it("disables preferences during loading, then saves a choice", async () => {
    let finish!: (value: string | null) => void;
    mocks.get.mockReturnValue(
      new Promise<string | null>((resolve) => {
        finish = resolve;
      }),
    );
    const tree = await render(createElement(SettingsDetails, { category: "preferences" }));
    expect(tree.root.findAllByType("Switch").every((s) => s.props.disabled)).toBe(true);
    await act(async () => {
      finish(null);
    });
    await act(async () => {
      await (tree.root.findByProps({ accessibilityLabel: "Pause photo wall" }).props.onValueChange as (value: boolean) => void)(true);
    });
    expect(mocks.set).toHaveBeenCalledWith(
      "mealsandmixers.preferences.v1.first",
      JSON.stringify({ pausePhotoWall: true, saveCoverPhotos: true, appearance: "system", accent: "coral" }),
    );
    expect(tree.root.findByProps({ accessibilityLabel: "Pause photo wall" }).props.value).toBe(true);
    expect(text(tree)).toContain("Saved on this device.");
  });
  it("retains the previous switch value after a failed save", async () => {
    mocks.set.mockRejectedValue(new Error("disk full"));
    const tree = await render(createElement(SettingsDetails, { category: "preferences" }));
    await act(async () => {
      (tree.root.findByProps({ accessibilityLabel: "Keep offline cover photos" }).props.onValueChange as (v: boolean) => void)(false);
    });
    expect(tree.root.findByProps({ accessibilityLabel: "Keep offline cover photos" }).props.value).toBe(true);
    expect(text(tree)).toContain("previous choice is unchanged");
  });
  it("allows retry after preferences fail to load", async () => {
    mocks.get.mockRejectedValueOnce(new Error("disk")).mockResolvedValue(null);
    const tree = await render(createElement(SettingsDetails, { category: "preferences" }));
    expect(text(tree)).toContain("Try again before changing");
    await press(tree, "Retry loading preferences");
    expect(tree.root.findAllByType("Switch").every((s) => !s.props.disabled)).toBe(true);
  });
  it("does not carry another account's preferences across an account switch", async () => {
    mocks.get.mockResolvedValueOnce(JSON.stringify({ pausePhotoWall: true, saveCoverPhotos: false })).mockResolvedValue(null);
    function Probe() {
      return createElement("Probe", { values: usePreferences().values });
    }
    const tree = await render(createElement(Probe));
    expect(tree.root.findAllByType("Probe")[0].props.values).toEqual({
      pausePhotoWall: true,
      saveCoverPhotos: false,
      appearance: "system",
      accent: "coral",
    });
    mocks.user = { uid: "second", email: "second@example.test" };
    await act(async () => {
      tree.update(createElement(PreferencesProvider, null, createElement(Probe)));
    });
    expect(tree.root.findAllByType("Probe")[0].props.values).toEqual({
      pausePhotoWall: false,
      saveCoverPhotos: true,
      appearance: "system",
      accent: "coral",
    });
  });
  it("shows allowance errors and retries without showing a false zero", async () => {
    mocks.allowance
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ premium: false, free_photos_left: 2, free_photos_total: 3 });
    const tree = await render(createElement(SettingsDetails, { category: "usage" }));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(text(tree)).toContain("Couldn't check your plan");
    expect(text(tree)).not.toContain("0 of");
    await press(tree, "Try again");
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(text(tree)).toContain("Free plan");
    expect(text(tree)).toContain("2 of 3 photos left");
    expect(String(tree.root.findByProps({ testID: "plan-meter-photos" }).props.accessibilityLabel)).toBe("Free photos: 1 of 3 used");
    expect(text(tree)).not.toContain("Refresh");
  });
  it("opens AI usage from the Premium screen and shows the server’s counts and reset dates", async () => {
    const settings = await render(createElement(SettingsDetails, { category: "usage" }));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    await press(settings, "AI usage");
    expect(mocks.push).toHaveBeenCalledWith({ pathname: "/settings/[category]", params: { category: "ai-usage" } });
    mocks.category = "ai-usage";
    const resets_at = "2027-01-01T04:00:00.000Z";
    mocks.allowance.mockResolvedValueOnce(
      parse_allowance({
        premium: false,
        free_photos_left: 1,
        free_photos_total: 3,
        ai_usage: {
          nutrition_estimates: { total: 60, remaining: 54, resets_at },
          recipe_followups: { total: 5, remaining: 2 },
          monthly_usage: { percent_remaining: 0.5, resets_at },
        },
      }),
    );
    const usage = await render(createElement(CategoryScreen));
    expect(text(usage)).toContain("1 of 3 left");
    expect(text(usage)).toContain("2 of 5 left");
    expect(text(usage)).toContain("54 of 60 left today");
    expect(text(usage)).toContain("Less than 1% remaining");
    expect(text(usage)).toContain("Resets ");
    await press(usage, "Refresh usage");
    expect(text(usage)).toContain("Detailed AI usage is unavailable");
    expect(text(usage)).not.toContain("54 of 60 left today");
  });
  it("keeps the status-bar shield on AI usage and offers a neutral retry after a failed request", async () => {
    mocks.category = "ai-usage";
    mocks.allowance.mockRejectedValueOnce(new Error("offline"));
    const tree = await render(createElement(CategoryScreen));
    expect(tree.root.findByProps({ testID: "settings-status-bar" })).toBeTruthy();
    expect(text(tree)).toContain("Couldn’t load your AI usage");
    expect(tree.root.findByProps({ label: "Try again" }).props.variant).toBe("secondary");
    await press(tree, "Try again");
    expect(text(tree)).toContain("Detailed AI usage is unavailable");
  });
  it("shows who is signed in and their plan, and arranges the account actions", async () => {
    const tree = await render(createElement(SettingsDetails, { category: "account" }));
    expect(text(tree)).toContain("first@example.test");
    expect(text(tree)).toContain("Signed in with email");
    expect(text(tree)).toContain("Free · 2 of 3 photos left");
    await press(tree, "See Premium");
    expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "intro" } });
  });
  it("puts the plan first on the Premium screen, then Upgrade, the fine print folded, and Restore as a small link", async () => {
    mocks.list.mockResolvedValue([{ mine: false }, { mine: false }, { mine: true }]);
    const tree = await render(createElement(SettingsDetails, { category: "usage" }));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(text(tree)).not.toContain("Manage subscription");
    expect(String(tree.root.findByProps({ testID: "plan-meter-saved" }).props.accessibilityLabel)).toBe("Saved recipes: 2 of 10 used");
    expect(String(tree.root.findByProps({ testID: "plan-meter-own" }).props.accessibilityLabel)).toBe("My Recipes: 1 of 3 used");
    const all = text(tree);
    expect(all.indexOf("Free plan")).toBeLessThan(all.indexOf("What Premium adds"));
    expect(all).not.toContain("Opening a Home photo-wall recipe is free");
    await press(tree, "How free photos count");
    expect(text(tree)).toContain("Opening a Home photo-wall recipe is free");
    await press(tree, "Upgrade to Premium");
    expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "intro" } });
    mocks.restore.mockResolvedValueOnce({ kind: "failed", message: "No subscription was found for this store account." });
    await press(tree, "Restore purchase");
    expect(text(tree)).toContain("No subscription was found");
  });
  it("offers Manage subscription to subscribers, and hides Change password for Google accounts", async () => {
    mocks.user = { uid: "first", email: "first@example.test", providers: ["google.com"] } as typeof mocks.user;
    mocks.allowance.mockResolvedValue({ premium: true, free_photos_left: null, free_photos_total: 3 });
    const premium = await render(createElement(SettingsDetails, { category: "usage" }));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(text(premium)).toContain("Unlimited photos");
    expect(text(premium)).toContain("Manage subscription");
    expect(text(premium)).not.toContain("Upgrade to Premium");
    const account = await render(createElement(SettingsDetails, { category: "account" }));
    expect(text(account)).toContain("Signed in with Google");
    expect(text(account)).not.toContain("Change password");
  });
  it("shows every button color as a named round swatch, checks the current one, and recolors the app live", async () => {
    const { ThemeProvider } = await import("../src/ui/theme");
    const { palette_for } = await import("../src/ui/palette");
    // As the root layout does: the theme follows the saved accent.
    function Themed() {
      const { values } = usePreferences();
      const props = { scheme: "light", accent: values.accent } as Parameters<typeof ThemeProvider>[0];
      return createElement(ThemeProvider, props, createElement(SettingsDetails, { category: "preferences" }));
    }
    const tree = await render(createElement(Themed));
    const group = tree.root.findByProps({ testID: "accent-swatches" });
    expect(group.props.accessibilityRole).toBe("radiogroup");
    const radios = group.findAll((i) => i.props.accessibilityRole === "radio" && typeof i.props.onPress === "function");
    expect(radios.map((i) => i.props.accessibilityLabel)).toEqual([
      "Coral",
      "Blue",
      "Lime green",
      "Bright yellow",
      "Tangerine",
      "Hot pink",
      "Electric violet",
      "Aqua",
    ]);
    const checked = () =>
      radios.filter((i) => (i.props.accessibilityState as { checked: boolean }).checked).map((i) => i.props.accessibilityLabel);
    expect(checked()).toEqual(["Coral"]);
    for (const radio of radios) expect(String(radio.props.accessibilityHint)).toMatch(/buttons and highlights|own color/);
    await press(tree, "Bright yellow");
    const yellow = palette_for("light", "yellow");
    const now = tree.root.findAllByProps({ testID: "accent-swatches" })[0];
    expect(
      now
        .findAll((i) => i.props.accessibilityRole === "radio" && typeof i.props.onPress === "function")
        .filter((i) => (i.props.accessibilityState as { checked: boolean }).checked)
        .map((i) => i.props.accessibilityLabel),
    ).toEqual(["Bright yellow"]);
    // The preview button and link use the new color at once: yellow fill with dark text, and the deeper olive-yellow link.
    const preview = JSON.stringify(
      tree.root
        .findByProps({ testID: "accent-preview" })
        .findAll(() => true)
        .map((i) => i.props.style),
    );
    expect(preview).toContain(yellow.accent);
    expect(preview).toContain(yellow.accentText);
    expect(preview).toContain(yellow.accentInk);
  });
  it("lets people choose blue or coral buttons", async () => {
    const tree = await render(createElement(SettingsDetails, { category: "preferences" }));
    await press(tree, "Blue");
    expect(mocks.set).toHaveBeenCalledWith(
      "mealsandmixers.preferences.v1.first",
      JSON.stringify({ pausePhotoWall: false, saveCoverPhotos: true, appearance: "system", accent: "blue" }),
    );
    expect((tree.root.findByProps({ accessibilityLabel: "Blue" }).props.accessibilityState as { checked: boolean }).checked).toBe(true);
  });
  it("confirms sign-out, lets the user cancel, and keeps failed requests retryable", async () => {
    const tree = await render(createElement(SettingsDetails, { category: "account" }));
    await press(tree, "Sign out");
    expect(mocks.sign_out).not.toHaveBeenCalled();
    await press(tree, "Cancel");
    expect(mocks.sign_out).not.toHaveBeenCalled();
    await press(tree, "Change password");
    expect(mocks.reset_password).toHaveBeenCalledWith("first@example.test");
    await press(tree, "Sign out");
    mocks.sign_out.mockRejectedValueOnce(new Error("offline"));
    await press(tree, "Confirm sign out");
    expect(text(tree)).toContain("Couldn’t sign out");
    await press(tree, "Confirm sign out");
    expect(mocks.sign_out).toHaveBeenCalledTimes(2);
    expect(mocks.set_current).toHaveBeenCalledWith(null);
  });
  it("deletes the account only after the password is confirmed, and keeps a wrong password retryable", async () => {
    mocks.remove_item.mockResolvedValue(undefined);
    mocks.delete_account.mockResolvedValue(undefined);
    mocks.delete_sign_in.mockResolvedValue(undefined);
    const tree = await render(createElement(SettingsDetails, { category: "account" }));
    await press(tree, "Delete account");
    expect(text(tree)).toContain("doesn’t cancel a Premium subscription");
    await act(async () => {
      (tree.root.findByProps({ accessibilityLabel: "Password" }).props.onChangeText as (v: string) => void)("hunter22");
    });
    mocks.confirm_password.mockRejectedValueOnce(Object.assign(new Error("bad"), { code: "auth/wrong-password" }));
    await press(tree, "Delete account forever");
    expect(text(tree)).toContain("That password isn't right");
    expect(mocks.delete_account).not.toHaveBeenCalled();
    mocks.confirm_password.mockResolvedValue(undefined);
    await press(tree, "Delete account forever");
    expect(mocks.confirm_password).toHaveBeenLastCalledWith("hunter22");
    expect(mocks.delete_account).toHaveBeenCalledWith("first");
    expect(mocks.delete_sign_in).toHaveBeenCalledTimes(1);
    expect(mocks.remove_item).toHaveBeenCalledWith("mealsandmixers.saved.v2.first");
    expect(mocks.set_current).toHaveBeenCalledWith(null);
  });
});
