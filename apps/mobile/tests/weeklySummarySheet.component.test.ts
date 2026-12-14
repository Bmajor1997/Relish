// The Sunday weekly summary sheet on Home: opens from its one button, shows last week Sunday to Saturday with a line a
// day, closes like any sheet, and goes away when Monday comes.
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import { expect, it, vi } from "vitest";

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
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  StyleSheet: { create: (v: unknown) => v },
}));
vi.mock("../src/ui/theme", async () => {
  const { createElement: h } = await import("react");
  return {
    useTheme: () => ({ colors: {}, type: {} }),
    useThemedStyles: (f: (c: object) => unknown) => f({}),
    Notice: ({ children }: { children: ReactNode }) => h("Text", null, children),
  };
});
vi.mock("../src/ui/KitchenHeader", async () => {
  const { createElement: h } = await import("react");
  return {
    KitchenSheet: ({ title, on_close, children }: { title: string; on_close: () => void; children: ReactNode }) =>
      h("Sheet", { title }, h("Pressable", { accessibilityLabel: "Close sheet", onPress: on_close }), children),
  };
});
vi.mock("../src/log/LogExtras", () => ({ WeekChart: () => null }));
vi.mock("../src/health/useHealth", () => ({ useHealthSettings: () => ({ show_calories: true }) }));
const { create_portion_log } = await import("../src/log/portionLog");
const store = new Map<string, string>();
const log = create_portion_log(
  {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => void store.set(k, v),
    removeItem: async (k: string) => void store.delete(k),
  },
  "week",
);
vi.mock("../src/AppContext", () => ({ useApp: () => ({ log }) }));
const { WeeklySummaryButton } = await import("../src/home/WeeklySummary");

const json = (tree: Rendered) => JSON.stringify(tree.toJSON());
const press = async (tree: Rendered, label: string) => {
  const [target] = tree.root.findAll((i) => i.props.accessibilityLabel === label && typeof i.props.onPress === "function");
  await act(async () => (target.props.onPress as () => void)());
  await act(async () => new Promise((r) => setTimeout(r, 0)));
};

it("opens last week from the button, lists every day, closes, and is gone on Monday", async () => {
  await log.add_manual({ kind: "meal", name: "Eggs", at: "2026-12-12T09:00", calories: 144 });
  await log.add_manual({ kind: "meal", name: "Toast", at: "2026-12-13T08:00", calories: 150 });
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(WeeklySummaryButton, { now: new Date(2026, 11, 13, 10) }));
  });
  expect(json(tree)).toContain("See your weekly summary");
  expect(json(tree)).not.toContain("weekly-summary-sheet");
  await press(tree, "See your weekly summary");
  const shown = json(tree);
  expect(shown).toContain("Last week · Dec 6 – 12");
  const days = tree.root.findAll((i) => String(i.props.testID ?? "").startsWith("weekly-day-"));
  expect(days.map((d) => d.props.testID)).toEqual([
    "weekly-day-2026-12-06",
    "weekly-day-2026-12-07",
    "weekly-day-2026-12-08",
    "weekly-day-2026-12-09",
    "weekly-day-2026-12-10",
    "weekly-day-2026-12-11",
    "weekly-day-2026-12-12",
  ]);
  expect(days[6].props.accessibilityLabel).toBe("Saturday, December 12: 1 entry · 144 calories");
  expect(days[0].props.accessibilityLabel).toBe("Sunday, December 6: Nothing logged");
  // Today's toast belongs to this week, not last week.
  expect(shown).not.toContain("150 calories");
  await press(tree, "Close sheet");
  expect(json(tree)).not.toContain("weekly-summary-sheet");
  expect(json(tree)).toContain("See your weekly summary");
  // Opened again, then midnight comes: Monday hides the button and the sheet.
  await press(tree, "See your weekly summary");
  await act(async () => tree.update(createElement(WeeklySummaryButton, { now: new Date(2026, 11, 14, 0, 0) })));
  expect(json(tree)).toBe("null");
  // Next Sunday starts closed.
  await act(async () => tree.update(createElement(WeeklySummaryButton, { now: new Date(2026, 11, 20, 9) })));
  expect(json(tree)).not.toContain("weekly-summary-sheet");
  await act(async () => tree.unmount());
});
