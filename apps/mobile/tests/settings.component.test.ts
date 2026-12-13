import { createRequire } from "node:module";
import { createElement, type ReactElement, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OnboardingProvider } from "../src/onboarding/OnboardingProvider";
import { PreferencesProvider, usePreferences } from "../src/settings/PreferencesProvider";
import { SettingsDetails } from "../src/settings/SettingsDetails";
import Settings from "../src/app/(tabs)/settings";
import CategoryScreen from "../src/app/settings/[category]";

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
  goals: { daily: null, weekly: null, track: "daily" } as { daily: number | null; weekly: number | null; track: "daily" | "weekly" },
  set_goals: vi.fn(),
}));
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
  it("opens each category through the Settings hub", async () => {
    const tree = await render(createElement(Settings));
    for (const [label, category] of [
      ["Account", "account"],
      ["Premium", "usage"],
      ["Appearance & photos", "preferences"],
      ["Taste & diet", "taste"],
      ["Health & nutrition", "health"],
      ["Help", "help"],
      ["Send feedback", "feedback"],
    ]) {
      await press(tree, label);
      expect(mocks.push).toHaveBeenLastCalledWith({ pathname: "/settings/[category]", params: { category } });
    }
  });
  it("keeps interest and diets under Taste & diet, and nothing about health there", async () => {
    const tree = await render(createElement(SettingsDetails, { category: "taste" }));
    expect(text(tree)).toContain("What are you here for?");
    expect(text(tree)).toContain("How do you eat?");
    expect(text(tree)).not.toContain("What would you like more of?");
    expect(tree.root.findAllByProps({ accessibilityLabel: "Show calories" })).toHaveLength(0);
  });
  it("sets the daily calorie goal the Log uses, within 1,200 to 6,000, and the water glass size", async () => {
    mocks.goals = { daily: 2000, weekly: null, track: "daily" };
    const tree = await render(createElement(SettingsDetails, { category: "health" }));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    const input = () => tree.root.findAll((i) => i.type === "TextInput" && i.props.accessibilityLabel === "Daily calorie goal")[0];
    expect(input().props.value).toBe("2000");
    await act(async () => (input().props.onChangeText as (t: string) => void)("900"));
    await press(tree, "Save goal");
    expect(text(tree)).toMatch(/1,200/);
    expect(mocks.set_goals).not.toHaveBeenCalled();
    await act(async () => (input().props.onChangeText as (t: string) => void)("1800"));
    await press(tree, "Save goal");
    // The weekly goal is filled in as a suggestion (daily × 7); daily stays the one tracked.
    expect(mocks.set_goals).toHaveBeenLastCalledWith({ daily: 1800, weekly: 12600, track: "daily" });
    expect(text(tree)).toContain("Daily: 1,800 calories · tracked");
    expect(text(tree)).toContain("Weekly (Monday to Sunday): 12,600 calories");
    const size = (label: string) =>
      tree.root.findAll((i) => i.props.accessibilityRole === "radio" && i.props.accessibilityLabel === label)[0];
    expect(size("8 fl oz").props.accessibilityState).toEqual({ checked: true });
    await press(tree, "16 fl oz");
    const saved = JSON.parse(String(mocks.set.mock.calls.at(-1)![1])) as Record<string, unknown>;
    expect(saved.water_glass_fl_oz).toBe(16);
    expect(size("16 fl oz").props.accessibilityState).toEqual({ checked: true });
  });
  it("offers a weekly goal from 8,400 to 42,000, suggests the daily one, and tracks the one chosen", async () => {
    mocks.goals = { daily: 2000, weekly: null, track: "daily" };
    const { LOW_WEEKLY_GOAL_MESSAGE, HIGH_WEEKLY_GOAL_MESSAGE } = await import("../src/health/logFacts");
    const tree = await render(createElement(SettingsDetails, { category: "health" }));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    const tab = (name: string) =>
      tree.root.findAll((i) => i.props.accessibilityRole === "tab" && String(i.props.accessibilityLabel).startsWith(name))[0];
    expect(tab("Daily goal").props.accessibilityState).toEqual({ selected: true });
    await act(async () => (tab("Weekly goal").props.onPress as () => void)());
    expect(tab("Weekly goal").props.accessibilityState).toEqual({ selected: true });
    const weekly = () => tree.root.findAll((i) => i.type === "TextInput" && i.props.accessibilityLabel === "Weekly calorie goal")[0];
    await act(async () => (weekly().props.onChangeText as (t: string) => void)("8000"));
    await press(tree, "Save goal");
    expect(text(tree)).toContain(LOW_WEEKLY_GOAL_MESSAGE);
    await act(async () => (weekly().props.onChangeText as (t: string) => void)("50000"));
    await press(tree, "Save goal");
    expect(text(tree)).toContain(HIGH_WEEKLY_GOAL_MESSAGE);
    expect(mocks.set_goals).not.toHaveBeenCalled();
    await act(async () => (weekly().props.onChangeText as (t: string) => void)("14000"));
    expect(text(tree)).toContain("That's about 2,000 a day.");
    await press(tree, "Save goal");
    expect(mocks.set_goals).toHaveBeenLastCalledWith({ daily: 2000, weekly: 14000, track: "weekly" });
    expect(text(tree)).toContain("Weekly (Monday to Sunday): 14,000 calories · tracked");
  });
  it("asks what the person would like more of, and saves Show calories, under Health & nutrition", async () => {
    const tree = await render(createElement(SettingsDetails, { category: "health" }));
    const choice = (label: string) => tree.root.findByProps({ accessibilityLabel: label, accessibilityRole: "checkbox" });
    expect(text(tree)).toContain("What would you like more of?");
    expect(choice("None of these").props.accessibilityState).toEqual({ checked: true });
    await press(tree, "More protein");
    await press(tree, "Fewer drinks");
    const saved = () => JSON.parse(String(mocks.set.mock.calls.at(-1)![1])) as Record<string, unknown>;
    expect(mocks.set.mock.calls.at(-1)![0]).toBe("recipeak.onboarding.v1");
    expect(saved().goals).toEqual(["more-protein", "fewer-drinks"]);
    expect(choice("More protein").props.accessibilityState).toEqual({ checked: true });
    expect(choice("None of these").props.accessibilityState).toEqual({ checked: false });
    expect(choice("More protein").props.accessibilityHint).toBeTruthy();
    await press(tree, "None of these");
    expect(saved().goals).toEqual([]);
    const show = tree.root.findByProps({ accessibilityLabel: "Show calories" });
    expect(show.props.value).toBe(true);
    await act(async () => (show.props.onValueChange as (v: boolean) => void)(false));
    expect(saved().show_calories).toBe(false);
    expect(tree.root.findByProps({ accessibilityLabel: "Show calories" }).props.value).toBe(false);
  });
  it("Help explains nutrition and calories, with the estimate note", async () => {
    const tree = await render(createElement(SettingsDetails, { category: "help" }));
    expect(text(tree)).toContain("Nutrition and calories");
    expect(text(tree)).toContain("Calories and nutrition are estimates to guide you, not medical advice.");
    // "What's new": the same lines as the one-time introductions.
    expect(text(tree)).toContain("What's new");
    const { WHATS_NEW } = await import("../src/health/copy");
    for (const line of Object.values(WHATS_NEW)) expect(text(tree)).toContain(line.replace(/^New: /, ""));
    expect(text(tree)).toContain("Health & nutrition");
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
    expect(text(tree)).toContain("Couldn’t load your plan");
    expect(text(tree)).not.toContain("0 of");
    await press(tree, "Refresh");
    expect(text(tree)).toContain("Free plan: 2 of 3 free recipe scans left.");
  });
  it("shows who is signed in and their plan, and arranges the account actions", async () => {
    const tree = await render(createElement(SettingsDetails, { category: "account" }));
    expect(text(tree)).toContain("first@example.test");
    expect(text(tree)).toContain("Signed in with email");
    expect(text(tree)).toContain("Free · 2 of 3 photos left");
    await press(tree, "See Premium");
    expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "intro" } });
  });
  it("keeps plan actions on the Premium screen: See Premium and Restore for free accounts", async () => {
    const tree = await render(createElement(SettingsDetails, { category: "usage" }));
    expect(text(tree)).not.toContain("Manage subscription");
    await press(tree, "See Premium");
    expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "intro" } });
    mocks.restore.mockResolvedValueOnce({ kind: "failed", message: "No subscription was found for this store account." });
    await press(tree, "Restore purchase");
    expect(text(tree)).toContain("No subscription was found");
  });
  it("offers Manage subscription to subscribers, and hides Change password for Google accounts", async () => {
    mocks.user = { uid: "first", email: "first@example.test", providers: ["google.com"] } as typeof mocks.user;
    mocks.allowance.mockResolvedValue({ premium: true, free_photos_left: null, free_photos_total: 3 });
    const premium = await render(createElement(SettingsDetails, { category: "usage" }));
    expect(text(premium)).toContain("You have Premium");
    expect(text(premium)).toContain("Manage subscription");
    expect(text(premium)).not.toContain("See Premium");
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
