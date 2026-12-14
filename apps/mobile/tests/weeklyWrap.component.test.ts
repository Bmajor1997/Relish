// The Weekly Wrap on Home: a small round button beside the greeting on Sunday from 6 AM, gray once watched, gone the
// rest of the week; it opens last week as a full-screen story that taps forward and back and closes.
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void; update: (node: ReactElement) => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const store = vi.hoisted(() => new Map<string, string>());
const mocks = vi.hoisted(() => ({ push: vi.fn(), reader: false }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => void store.set(k, v),
    removeItem: async (k: string) => void store.delete(k),
  },
}));
vi.mock("expo-router", () => ({ router: { push: mocks.push } }));
vi.mock("expo-sharing", () => ({ isAvailableAsync: async () => true, shareAsync: vi.fn(async () => undefined) }));
vi.mock("react-native-view-shot", () => ({ captureRef: vi.fn(async () => "file:///wrap.png") }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("react-native", () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method names
  AccessibilityInfo: { isScreenReaderEnabled: async () => mocks.reader, announceForAccessibility: vi.fn() },
  View: "View",
  Text: "Text",
  Image: "Image",
  Pressable: "Pressable",
  StatusBar: "StatusBar",
  Modal: ({ children }: { children: ReactNode }) => children,
  StyleSheet: { create: (v: unknown) => v, absoluteFill: {} },
}));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: { background: "#000", text: "#fff", muted: "#999", control: "#555" }, type: {} }),
  fonts: {},
}));
vi.mock("../src/health/useHealth", () => ({ useHealthSettings: () => ({ show_calories: true }) }));
const { create_portion_log } = await import("../src/log/portionLog");
const log = create_portion_log(
  {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => void store.set(k, v),
    removeItem: async (k: string) => void store.delete(k),
  },
  "wrap",
);
vi.mock("../src/AppContext", () => ({ useApp: () => ({ log, user: { uid: "wrap" } }) }));
const { WrapButton, wrap_seen_storage_name } = await import("../src/home/wrap/WeeklyWrap");

const json = (tree: Rendered) => JSON.stringify(tree.toJSON());
const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));
const press = async (tree: Rendered, label: string) => {
  const [target] = tree.root.findAll((i) => i.props.accessibilityLabel === label && typeof i.props.onPress === "function");
  await act(async () => (target.props.onPress as () => void)());
  await settle();
};
const tap_right = async (tree: Rendered) => {
  const zone = tree.root.findAll((i) => typeof i.props.onPressIn === "function")[0];
  await act(async () => (zone.props.onPress as (e: object) => void)({ nativeEvent: { locationX: 300 } }));
  await settle();
};
const tap_left = async (tree: Rendered) => {
  const zone = tree.root.findAll((i) => typeof i.props.onPressIn === "function")[0];
  await act(async () => (zone.props.onPress as (e: object) => void)({ nativeEvent: { locationX: 20 } }));
  await settle();
};
const render = async (now: Date) => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(WrapButton, { now }));
  });
  await settle();
  return tree;
};

beforeEach(() => {
  store.clear();
  mocks.push.mockReset();
  mocks.reader = false;
});

it("shows only on Sunday from 6 AM, with a colored ring until watched, then gray", async () => {
  for (const [now, shown] of [
    [new Date(2026, 11, 13, 5, 59), false],
    [new Date(2026, 11, 14, 9), false],
    [new Date(2026, 11, 19, 23, 59), false],
    [new Date(2026, 11, 13, 6, 0), true],
  ] as const) {
    const tree = await render(now);
    expect(json(tree).includes("wrap-button"), now.toString()).toBe(shown);
    await act(async () => tree.unmount());
  }
  const tree = await render(new Date(2026, 11, 13, 9));
  expect(json(tree)).toContain("wrap-ring-new");
  await press(tree, "Your Weekly Wrap is ready");
  expect(store.get(wrap_seen_storage_name("wrap"))).toBe("2026-12-06");
  expect(json(tree)).toContain("wrap-story");
  await press(tree, "Close Weekly Wrap");
  expect(json(tree)).not.toContain("wrap-story");
  expect(json(tree)).toContain("wrap-ring-seen");
  await act(async () => tree.unmount());
  // Next Sunday's Wrap is new again.
  const next = await render(new Date(2026, 11, 20, 9));
  expect(json(next)).toContain("wrap-ring-new");
  await act(async () => next.unmount());
});

it("tells last week as a story: forward and back, every slide, then the card with Share and Plan next week", async () => {
  await log.set_goal(2000);
  await log.add_manual({
    kind: "meal",
    name: "Eggs",
    at: "2026-12-07T08:00",
    calories: 144,
    extras: { protein_g: 12.6, carbs_g: 0.8, fat_g: 9.6, fiber_g: 0, fruit_veg_servings: 0 },
  });
  await log.add_manual({
    kind: "meal",
    name: "Eggs",
    at: "2026-12-09T08:00",
    calories: 144,
    extras: { protein_g: 12.6, carbs_g: 0.8, fat_g: 9.6, fiber_g: 0, fruit_veg_servings: 0 },
  });
  const tree = await render(new Date(2026, 11, 13, 9));
  await press(tree, "Your Weekly Wrap is ready");
  const slide = () =>
    String(tree.root.findAll((i) => String(i.props.accessibilityLabel ?? "").startsWith("Slide "))[0].props.accessibilityLabel);
  expect(slide()).toBe("Slide 1 of 7");
  expect(json(tree)).toContain("Your week in food");
  await tap_right(tree);
  expect(json(tree)).toContain("2 of 7");
  await tap_left(tree);
  expect(slide()).toBe("Slide 1 of 7");
  for (let i = 0; i < 2; i += 1) await tap_right(tree);
  expect(json(tree)).toContain("wrap-bars");
  for (let i = 0; i < 4; i += 1) await tap_right(tree);
  expect(slide()).toBe("Slide 7 of 7");
  expect(json(tree)).toContain("wrap-card");
  await press(tree, "Plan next week");
  expect(mocks.push).toHaveBeenCalledWith("/plan");
  await act(async () => tree.unmount());
});

it("waits for a tap on each slide when a screen reader is on, with a Next button", async () => {
  mocks.reader = true;
  const tree = await render(new Date(2026, 11, 13, 9));
  await press(tree, "Your Weekly Wrap is ready");
  await settle();
  expect(tree.root.findAll((i) => i.props.accessibilityLabel === "Next").length).toBeGreaterThan(0);
  await act(async () => tree.unmount());
});
