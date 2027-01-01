import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { motion_mock } from "./motionControl";
type Node = {
  type: unknown;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- renderer method
  findAll: (predicate: (node: Node) => boolean) => Node[];
  props: Record<string, unknown>;
  findAllByProps: (props: object) => Node[];
};
type Tree = { root: Node; update: (node: ReactElement) => void; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void) => Promise<void>;
  create: (node: ReactElement) => Tree;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock("react-native", () => ({ View: "View", Pressable: "Pressable" }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: { surface: "surface", text: "normal", accent: "accent", accentText: "selected" } }),
}));
const { SegmentedTabs } = await import("../src/ui/SegmentedTabs");
const items = ["Saved", "Plan", "List", "Pantry", "Log"].map((label) => ({ key: label, label, accessibility_label: label }));
let tree: Tree;
const render = async (selected_key: string | null = "Saved") => {
  await act(() => {
    tree = create(createElement(SegmentedTabs, { items, selected_key, onSelect: () => {} }));
  });
  const row = tree.root.findAll((node) => node.type === "View" && typeof node.props.onLayout === "function")[0];
  await act(() => {
    (row.props.onLayout as (event: object) => void)({ nativeEvent: { layout: { width: 320 } } });
  });
};
beforeEach(() => {
  motion_mock.reduced = false;
  vi.clearAllMocks();
});
afterEach(async () => {
  await act(() => tree?.unmount());
});
it("exposes all tabs with their positions, selected state and full-item touch targets", async () => {
  await render();
  const tabs = tree.root.findAllByProps({ accessibilityRole: "tab" });
  expect(tabs).toHaveLength(5);
  expect(tabs[2].props.accessibilityLabel).toBe("List, tab, 3 of 5");
  expect(tabs[0].props.accessibilityState).toEqual({ selected: true });
  expect(tabs.every((tab) => (tab.props.style as { minHeight: number }).minHeight >= 44)).toBe(true);
});
it("keeps a one-word tab on one line with large text, so it is never split", async () => {
  await render();
  const words = tree.root.findAll((node) => typeof node.type === "string" && node.props.numberOfLines !== undefined);
  expect(words).toHaveLength(5);
  for (const word of words) {
    expect(word.props.numberOfLines).toBe(1);
    expect(word.props.adjustsFontSizeToFit).toBe(true);
  }
});
it("has no selection at rest in button mode", async () => {
  await act(() => {
    tree = create(createElement(SegmentedTabs, { items, selected_key: null, role: "buttons", onSelect: () => {} }));
  });
  expect(tree.root.findAllByProps({ accessibilityRole: "tab" })).toHaveLength(0);
  expect(
    tree.root
      .findAllByProps({ accessibilityRole: "button" })
      .every((button) => !(button.props.accessibilityState as { selected?: boolean } | undefined)?.selected),
  ).toBe(true);
});
it("moves two edges with the trailing delay, but skips stretch when the reduced-motion hook is on", async () => {
  await render();
  await act(() => {
    tree.update(createElement(SegmentedTabs, { items, selected_key: "Plan", onSelect: () => {} }));
  });
  expect(motion_mock.spring).toHaveBeenCalledTimes(2);
  expect(motion_mock.delay.mock.calls.map(([delay]) => delay)).toEqual([75, 0]);
  motion_mock.reduced = true;
  vi.clearAllMocks();
  await act(() => {
    tree.update(createElement(SegmentedTabs, { items, selected_key: "Log", onSelect: () => {} }));
  });
  expect(motion_mock.spring).not.toHaveBeenCalled();
  expect(motion_mock.delay).not.toHaveBeenCalled();
  expect(motion_mock.timing).toHaveBeenCalledWith(1, { duration: 90, reduceMotion: "never" });
});
