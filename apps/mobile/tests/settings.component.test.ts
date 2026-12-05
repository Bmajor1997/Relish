import { createRequire } from "node:module";
import { createElement, type ReactElement, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OnboardingProvider } from "../src/onboarding/OnboardingProvider";
import { PreferencesProvider, usePreferences } from "../src/settings/PreferencesProvider";
import { SettingsDetails } from "../src/settings/SettingsDetails";
import Settings from "../src/app/(tabs)/settings";
import CategoryScreen from "../src/app/settings/[category]";

type Instance = {
  props: Record<string, unknown>;
  findAllByType: (type: string) => Instance[];
  findByProps: (props: Record<string, unknown>) => Instance;
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void; update: (node: ReactElement) => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const CREDITS = {
  premium: true,
  allowance: 20,
  used: 8,
  balance: 12,
  renews_at: "2027-01-01T00:00:00.000Z",
  costs: { meal: 2, cocktail: 2 },
};
const mocks = vi.hoisted(() => ({
  user: { uid: "first", email: "first@example.test" },
  get: vi.fn(),
  set: vi.fn(),
  allowance: vi.fn(),
  credits: vi.fn(),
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
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: mocks.get, setItem: mocks.set, removeItem: mocks.remove_item },
}));
vi.mock("../src/AppContext", () => {
  const api = { allowance: mocks.allowance, credits: mocks.credits, delete_account: mocks.delete_account };
  const saved = { list: mocks.list };
  return { useApp: () => ({ user: mocks.user, api, saved, set_current: mocks.set_current }) };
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
  TextInput: "TextInput",
  ActivityIndicator: "ActivityIndicator",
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
  mocks.credits.mockResolvedValue(CREDITS);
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
      ["Cocktails, meals & diet", "taste"],
      ["Help", "help"],
      ["Send feedback", "feedback"],
    ]) {
      await press(tree, label);
      expect(mocks.push).toHaveBeenLastCalledWith({ pathname: "/settings/[category]", params: { category } });
    }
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
  it("shows the AI credit balance, what's used, when it renews, and what uses credits", async () => {
    const tree = await render(createElement(SettingsDetails, { category: "usage" }));
    expect(text(tree)).toContain("12 of 20 AI credits left");
    expect(text(tree)).toContain("8 used this month. Renews January 1. Unused credits don't carry over.");
    expect(text(tree)).toContain(
      "AI credits are used only when Relish creates a new meal or cocktail for you with AI (2 AI credits each).",
    );
    expect(text(tree)).toContain("Editing a recipe yourself");
  });
  it("shows loading, unavailable and zero-credit states, and Refresh reads the balance again", async () => {
    let finish: (v: unknown) => void = () => {};
    mocks.credits.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const loading = await render(createElement(SettingsDetails, { category: "usage" }));
    expect(text(loading)).toContain("Checking your AI credits…");
    await act(async () => finish({ ...CREDITS, used: 20, balance: 0 }));
    expect(text(loading)).toContain("No AI credits left this month");
    expect(text(loading)).toContain("You've used all 20. Renews January 1.");

    mocks.credits.mockRejectedValueOnce(new Error("offline"));
    const unavailable = await render(createElement(SettingsDetails, { category: "usage" }));
    expect(text(unavailable)).toContain("Your AI credit balance is unavailable right now.");
    expect(text(unavailable)).toContain("Free plan: 2 of 3 free recipe scans left.");
    await press(unavailable, "Refresh");
    expect(text(unavailable)).toContain("12 of 20 AI credits left");

    mocks.credits.mockResolvedValueOnce({ ...CREDITS, premium: false, allowance: 0, used: 0, balance: 0 });
    const free = await render(createElement(SettingsDetails, { category: "usage" }));
    expect(text(free)).toContain("No AI credits on your plan");
    expect(text(free)).toContain("Premium includes AI credits every month");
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
