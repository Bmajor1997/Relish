// The Kitchen tab exposes Saved, List and Pantry freely and gates the meal plan
// for a free account; and a shortcut (Home's row) opening a section, also when the tab is already open.
import { createRequire } from "node:module";
import { createElement, useEffect, type ReactElement, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

type Instance = { props: Record<string, unknown>; findAllByProps: (p: Record<string, unknown>) => Instance[] };
type Rendered = { root: Instance; toJSON: () => unknown; update: (n: ReactElement) => void; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const { motion_mock } = await import("./motionControl");
const mocks = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  premium: true as boolean | undefined,
  navigate: vi.fn(),
  pantry_opened: vi.fn(),
}));
vi.mock("expo-router", () => ({ useLocalSearchParams: () => mocks.params, router: { navigate: mocks.navigate } }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  useWindowDimensions: () => ({ width: 400, height: 800 }),
  StyleSheet: { create: (v: unknown) => v },
  // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method name
  BackHandler: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/theme", () => ({ useTheme: () => ({ colors: {}, type: {} }), useThemedStyles: (f: (c: object) => unknown) => f({}) }));
vi.mock("../src/planner/useUntickedCount", () => ({ useUntickedCount: () => null }));
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: mocks.premium }) }));
vi.mock("../src/paywall/PremiumGate", () => ({
  PremiumGate: ({ reason, children }: { reason: string; children: ReactNode }) => createElement("Gate", { reason }, children),
}));
vi.mock("../src/saved/SavedView", () => ({ SavedView: () => createElement("Text", null, "SAVED VIEW") }));
vi.mock("../src/planner/PlanView", () => ({ PlanView: () => createElement("Text", null, "PLAN VIEW") }));
vi.mock("../src/planner/ShoppingView", () => ({ ShoppingView: () => createElement("Text", null, "LIST VIEW") }));
vi.mock("../src/planner/PantryView", () => ({
  PantryView: () => {
    useEffect(() => mocks.pantry_opened(), []);
    return createElement("Text", null, "PANTRY VIEW");
  },
}));
vi.mock("../src/log/LogView", () => ({ LogView: () => createElement("Text", null, "LOG VIEW") }));
const { default: KitchenScreen } = await import("../src/app/(tabs)/saved");
const { open_kitchen } = await import("../src/planner/kitchen");

let tree: Rendered;
const shown = () => JSON.stringify(tree.toJSON());
const tab = (label: string) =>
  tree.root.findAllByProps({ accessibilityRole: "tab" }).find((t) => String(t.props.accessibilityLabel).startsWith(label))!;
beforeEach(() => {
  mocks.params = {};
  mocks.premium = true;
});

it("opens on Saved and switches sections, with only Plan behind the Premium gate", async () => {
  await act(async () => {
    tree = create(createElement(KitchenScreen));
  });
  expect(shown()).toContain("Kitchen");
  expect(shown()).toContain("SAVED VIEW");
  await act(async () => (tab("Meal plan").props.onPress as () => void)());
  expect(shown()).toContain("PLAN VIEW");
  expect(tree.root.findAllByProps({ reason: "planner" }).length).toBeGreaterThan(0);
  await act(async () => (tab("Pantry").props.onPress as () => void)());
  expect(shown()).toContain("PANTRY VIEW");
  expect(tree.root.findAllByProps({ reason: "pantry" })).toHaveLength(0);
  await act(async () => (tab("Shopping list").props.onPress as () => void)());
  expect(shown()).toContain("LIST VIEW");
  expect(tree.root.findAllByProps({ reason: "planner" })).toHaveLength(0);
  await act(async () => (tab("Saved").props.onPress as () => void)());
  expect(shown()).toContain("SAVED VIEW");
  expect(shown()).not.toContain("PANTRY VIEW");
});

it("marks the Premium sections for a free account, never Saved", async () => {
  mocks.premium = false;
  await act(async () => {
    tree = create(createElement(KitchenScreen));
  });
  expect(tab("Meal plan").props.accessibilityLabel).toBe("Meal plan, part of Premium, tab, 2 of 5");
  expect(tab("Shopping list").props.accessibilityLabel).toBe("Shopping list, tab, 3 of 5");
  expect(tab("Pantry").props.accessibilityLabel).toBe("Pantry, tab, 4 of 5");
  expect(tab("Saved").props.accessibilityLabel).toBe("Saved, tab, 1 of 5");
});

it("opens the section a shortcut asks for, also when the tab is already open", async () => {
  mocks.params = { section: "list", at: "1" };
  await act(async () => {
    tree = create(createElement(KitchenScreen));
  });
  expect(shown()).toContain("LIST VIEW");
  await act(async () => (tab("Saved").props.onPress as () => void)());
  mocks.params = { section: "list", at: "2" };
  await act(async () => tree.update(createElement(KitchenScreen)));
  expect(shown()).toContain("LIST VIEW");
  mocks.params = { section: "nonsense", at: "3" };
  await act(async () => tree.update(createElement(KitchenScreen)));
  expect(shown()).toContain("LIST VIEW");
});

it("slides the section in only for a link that asks for it, and always ends in place", async () => {
  const screen = () => tree.root.findAllByProps({ testID: "kitchen-screen" })[0];
  const moved = () =>
    (Object.assign({}, ...(screen().props.style as object[])) as { transform: { translateX: number }[] }).transform[0].translateX;
  const timing = vi.spyOn(motion_mock, "timing");
  mocks.params = { section: "pantry", at: "1", slide: "" };
  await act(async () => {
    tree = create(createElement(KitchenScreen));
  });
  const slides = () => timing.mock.calls.filter(([to, config]) => to === 0 && (config as { duration: number }).duration === 280).length;
  expect(slides()).toBe(0);
  mocks.params = { section: "pantry", at: "2", slide: "1" };
  await act(async () => tree.update(createElement(KitchenScreen)));
  expect(slides()).toBe(1);
  expect(moved()).toBe(0);
  expect(shown()).toContain("PANTRY VIEW");
  // Android skipped an entering animation on a tab that was just opening, and left the whole page off the screen.
  expect(screen().props.entering).toBeUndefined();
  motion_mock.reduced = true;
  mocks.params = { section: "pantry", at: "3", slide: "1" };
  await act(async () => tree.update(createElement(KitchenScreen)));
  motion_mock.reduced = false;
  expect(slides()).toBe(1);
  timing.mockRestore();
  mocks.navigate.mockClear();
  open_kitchen("pantry", { slide: true });
  open_kitchen("pantry");
  expect(mocks.navigate.mock.calls.map((c) => c[0].params.slide)).toEqual(["1", ""]);
});

it("opens the pantry at its top for each link to it, and keeps its place while someone is in it", async () => {
  mocks.pantry_opened.mockClear();
  mocks.params = { section: "pantry", at: "1" };
  await act(async () => {
    tree = create(createElement(KitchenScreen));
  });
  await act(async () => tree.update(createElement(KitchenScreen)));
  expect(mocks.pantry_opened).toHaveBeenCalledTimes(1);
  mocks.params = { section: "pantry", at: "2" };
  await act(async () => tree.update(createElement(KitchenScreen)));
  expect(mocks.pantry_opened).toHaveBeenCalledTimes(2);
});

it("open_kitchen goes to the Kitchen tab's section, a new request each time", () => {
  open_kitchen("pantry");
  open_kitchen("pantry");
  const [first, second] = mocks.navigate.mock.calls.map((c) => c[0]);
  expect(first).toMatchObject({ pathname: "/saved", params: { section: "pantry" } });
  expect(second.params.section).toBe("pantry");
});

it("shows every section the same flexible width in a single non-scrolling row", async () => {
  await act(async () => {
    tree = create(createElement(KitchenScreen));
  });
  const widths = new Set<number>();
  for (const label of ["Saved", "Meal plan", "Shopping list", "Pantry", "Portion log"]) {
    const t = tab(label);
    const style = t.props.style as { minHeight: number; width: number; flex: number; flexGrow?: number };
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(style.flex).toBe(1);
    expect(style.width).toBeUndefined();
    widths.add(style.width);
    expect(t.props.accessibilityState).toEqual({ selected: label === "Saved" });
  }
  expect(widths.size).toBe(1);
  const tabs = tree.root.findAllByProps({ accessibilityRole: "tablist" })[0];
  expect(tabs.props.horizontal).toBeUndefined();
  expect(shown()).toContain("Plan");
  expect(shown()).toContain('"Shopping"');
  expect(shown()).not.toMatch(/"List/);
  expect(shown()).toContain("Log");
});
