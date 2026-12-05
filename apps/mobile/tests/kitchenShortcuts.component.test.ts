/* eslint-disable @typescript-eslint/naming-convention -- test renderer and Expo mocks keep their library names (findAll, fromModule, canGoBack) */
// Home's Meal plan, Shopping list and Pantry shortcuts are the same size. Pantry used to stretch across a row of its own
// when the three didn't fit; now they share the row equally when they fit, and otherwise keep one width that fits the
// longest label in a row that scrolls sideways. Each still opens its own Kitchen section.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";

type Instance = { type: unknown; props: Record<string, unknown>; findAll: (test: (n: Instance) => boolean) => Instance[] };
type Rendered = { root: Instance; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const mocks = vi.hoisted(() => ({ open: vi.fn(), premium: true as boolean | null }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { create: (v: unknown) => v },
}));
vi.mock("../src/planner/kitchen", () => ({ open_kitchen: mocks.open }));
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: mocks.premium }) }));
vi.mock("../src/ui/theme", () => ({ useTheme: () => ({ colors: {} }), useThemedStyles: (f: (c: object) => unknown) => f({}) }));
const { KitchenShortcuts, shortcut_layout, SHORTCUTS } = await import("../src/ui/KitchenShortcuts");

beforeEach(() => {
  mocks.open.mockReset();
  mocks.premium = true;
});

const layout_event = (width: number) => ({ nativeEvent: { layout: { width } } });
async function render(available: number, label_widths: number[]) {
  let tree: Rendered | undefined;
  await act(async () => {
    tree = create(createElement(KitchenShortcuts));
  });
  const root = tree!.root;
  const wrap = root.findAll((n) => n.type === "View" && typeof n.props.onLayout === "function")[0];
  const labels = root.findAll((n) => n.type === "Text" && typeof n.props.onLayout === "function");
  await act(async () => {
    (wrap.props.onLayout as (e: unknown) => void)(layout_event(available));
    labels.forEach((label, i) => (label.props.onLayout as (e: unknown) => void)(layout_event(label_widths[i])));
  });
  const buttons = root.findAll((n) => n.type === "Pressable");
  const style = (b: Instance) => (b.props.style as (s: { pressed: boolean }) => object[])({ pressed: false });
  const width_of = (b: Instance) => Object.assign({}, ...style(b)).width as number | undefined;
  return { tree: tree!, root, buttons, widths: buttons.map(width_of), scrolls: root.findAll((n) => n.type === "ScrollView").length > 0 };
}

it("shares the row equally when every label fits", async () => {
  const { widths, scrolls, tree } = await render(371, [70, 95, 48]);
  expect(scrolls).toBe(false);
  expect(new Set(widths)).toEqual(new Set([118]));
  tree.unmount();
});

it("keeps one width for all three in a sideways row when a label wouldn't fit (narrow screen or large text)", async () => {
  const { widths, scrolls, tree } = await render(371, [105, 142, 69]);
  expect(scrolls).toBe(true);
  expect(new Set(widths).size).toBe(1);
  expect(widths[0]).toBe(142 + 16);
  tree.unmount();
});

it("never lets one label wrap or stretch: every label stays on one line", async () => {
  const { root, tree } = await render(300, [70, 95, 48]);
  const shown = root.findAll((n) => n.type === "Text" && n.props.numberOfLines === 1);
  expect(shown.map((t) => t.props.children)).toEqual(SHORTCUTS.map((s) => s.label));
  tree.unmount();
});

it("fits a standard phone's row, and leaves room for the lock beside the icon on a free account", () => {
  expect(shortcut_layout({ available: 371, label_widths: [70, 95, 48], locked: false })).toEqual({ mode: "row", width: 118 });
  expect(shortcut_layout({ available: 60, label_widths: [10, 10, 10], locked: true })).toEqual({ mode: "scroll", width: 51 });
});

it("opens the right Kitchen section from each button", async () => {
  const { buttons, tree } = await render(371, [70, 95, 48]);
  for (const b of buttons) await act(async () => (b.props.onPress as () => void)());
  expect(mocks.open.mock.calls.map((c) => c[0])).toEqual(["plan", "list", "pantry"]);
  expect(buttons.map((b) => b.props.accessibilityLabel)).toEqual(["Open your meal plan", "Open your shopping list", "Open your pantry"]);
  tree.unmount();
});
