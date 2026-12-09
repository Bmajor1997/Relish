// One-time introductions: one card per screen, never during the first-launch tour, gone for good once dismissed, and
// remembered per account on this device. Help's "What's new" has the same lines.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({ storage: new Map<string, string>(), uid: "a" as string | null }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => mocks.storage.get(k) ?? null,
    setItem: async (k: string, v: string) => void mocks.storage.set(k, v),
    removeItem: async (k: string) => void mocks.storage.delete(k),
  },
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native", () => ({ View: "View", Text: "Text", Pressable: "Pressable", StyleSheet: { create: (v: unknown) => v } }));
vi.mock("../src/ui/theme", () => ({ useTheme: () => ({ colors: {}, type: {} }) }));
vi.mock("../src/AppContext", () => ({ useApp: () => ({ user: mocks.uid ? { uid: mocks.uid } : null }) }));

const { IntroCard } = await import("../src/health/IntroCard");
const { OnboardingContext } = await import("../src/onboarding/onboardingContext");
const { DEFAULT_ONBOARDING } = await import("../src/onboarding/onboarding");
const { WHATS_NEW } = await import("../src/health/copy");
const { create_intro_store, intro_due, INTRO_SCREENS, parse_dismissed } = await import("../src/health/introductions");
type IntroScreen = import("../src/health/introductions").IntroScreen;

const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));
async function render(screen: IntroScreen, done = true) {
  const value = { loaded: true, values: { ...DEFAULT_ONBOARDING, done }, update: () => {} };
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(OnboardingContext.Provider, { value }, createElement(IntroCard, { screen })));
  });
  await settle();
  return tree;
}
const card = (tree: Rendered, screen: IntroScreen) => tree.root.findAll((i) => i.props.testID === `intro-${screen}`);
const text = (tree: Rendered) => JSON.stringify(tree.toJSON());

beforeEach(() => {
  mocks.storage.clear();
  mocks.uid = "a";
});

describe("the introduction rules", () => {
  it("cover Explore, the recipe page, the Log, the Pantry and the Plan", () => {
    expect(INTRO_SCREENS).toEqual(["explore", "recipe", "log", "pantry", "plan"]);
  });
  it("show only when signed in, after the tour, once the saved list is read, and until dismissed", () => {
    const base = { signed_in: true, tour_done: true, dismissed: new Set<IntroScreen>() };
    expect(intro_due("log", base)).toBe(true);
    expect(intro_due("log", { ...base, tour_done: false })).toBe(false);
    expect(intro_due("log", { ...base, signed_in: false })).toBe(false);
    expect(intro_due("log", { ...base, dismissed: null })).toBe(false);
    expect(intro_due("log", { ...base, dismissed: new Set<IntroScreen>(["log"]) })).toBe(false);
    expect(intro_due("plan", { ...base, dismissed: new Set<IntroScreen>(["log"]) })).toBe(true);
  });
  it("read damaged data as nothing dismissed", () => {
    expect(parse_dismissed("not json")).toEqual(new Set());
    expect(parse_dismissed('["log","nope",5]')).toEqual(new Set(["log"]));
  });
  it("are stored per account", async () => {
    const storage = {
      getItem: async (k: string) => mocks.storage.get(k) ?? null,
      setItem: async (k: string, v: string) => void mocks.storage.set(k, v),
      removeItem: async (k: string) => void mocks.storage.delete(k),
    };
    await create_intro_store(storage, "a").dismiss("log");
    expect(await create_intro_store(storage, "a").load()).toEqual(new Set(["log"]));
    expect(await create_intro_store(storage, "b").load()).toEqual(new Set());
  });
});

describe("the introduction card", () => {
  it("shows its screen's line with a Got it button, and stays gone once dismissed", async () => {
    const tree = await render("log");
    expect(card(tree, "log")).toHaveLength(1);
    expect(text(tree)).toContain(WHATS_NEW.log);
    const got = tree.root.findAll((i) => i.type === "Pressable" && i.props.accessibilityLabel === "Got it")[0];
    expect(got.props.accessibilityRole).toBe("button");
    expect(got.props.accessibilityHint).toBe("Hides this note for good");
    await act(async () => (got.props.onPress as () => void)());
    await settle();
    expect(card(tree, "log")).toHaveLength(0);
    tree.unmount();
    expect(card(await render("log"), "log")).toHaveLength(0);
    // Another screen's card is still to come.
    expect(card(await render("plan"), "plan")).toHaveLength(1);
  });
  it("never shows during the first-launch tour, or signed out", async () => {
    expect(card(await render("explore", false), "explore")).toHaveLength(0);
    mocks.uid = null;
    expect(card(await render("explore"), "explore")).toHaveLength(0);
  });
  it("is remembered per account", async () => {
    const tree = await render("pantry");
    await act(async () => (tree.root.findAll((i) => i.props.accessibilityLabel === "Got it")[0].props.onPress as () => void)());
    await settle();
    mocks.uid = "b";
    expect(card(await render("pantry"), "pantry")).toHaveLength(1);
  });
});
