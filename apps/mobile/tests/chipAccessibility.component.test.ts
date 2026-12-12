// Filter chips (theme.tsx Chip) as screen readers meet them. The 2026-12-02 audit found Explore wrote "×" into a
// selected chip's label, so TalkBack read "Veggie-packed times" or similar. The chip now says its name, reports
// selected or not, and offers removal as a hint; the × is drawn but hidden from screen readers.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { expect, it, vi } from "vitest";

// eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
type Node = { type: unknown; props: Record<string, unknown>; children: (Node | string)[]; findAll: (f: (n: Node) => boolean) => Node[] };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => { root: Node; unmount: () => void };
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock("react-native", () => ({
  Pressable: "Pressable",
  Text: "Text",
  View: "View",
  ActivityIndicator: "ActivityIndicator",
  StyleSheet: { create: <T>(s: T) => s, flatten: (s: unknown) => s },
}));
const { Chip } = await import("../src/ui/theme");

const render = async (props: { label: string; selected?: boolean; removable?: boolean }) => {
  let tree!: { root: Node; unmount: () => void };
  await act(async () => {
    tree = create(createElement(Chip, { onPress: () => undefined, ...props }));
  });
  const button = tree.root.findAll((n) => n.type === "Pressable")[0];
  const texts = tree.root.findAll((n) => n.type === "Text");
  return { button, texts, tree };
};
const spoken = (n: Node) => n.props.importantForAccessibility !== "no-hide-descendants" && !n.props.accessibilityElementsHidden;
const text_of = (n: Node): string => n.children.map((c) => (typeof c === "string" ? c : text_of(c))).join("");

it("a selected filter chip says its name, that it's selected, and how to remove it, never the × it draws", async () => {
  const { button, texts, tree } = await render({ label: "Veggie-packed", selected: true, removable: true });
  expect(button.props.accessibilityRole).toBe("button");
  expect(button.props.accessibilityLabel).toBe("Veggie-packed");
  expect(button.props.accessibilityState).toEqual({ selected: true });
  expect(button.props.accessibilityHint).toMatch(/remove/i);
  const cross = texts.find((t) => t.children.some((c) => typeof c === "string" && c.includes("×")));
  expect(cross).toBeDefined();
  expect(spoken(cross!)).toBe(false);
  tree.unmount();
});

it("an unselected chip has no × and no removal hint; a chip that isn't a filter never shows a ×", async () => {
  const off = await render({ label: "Veggie-packed", selected: false, removable: true });
  expect(off.button.props.accessibilityLabel).toBe("Veggie-packed");
  expect(off.button.props.accessibilityState).toEqual({ selected: false });
  expect(off.button.props.accessibilityHint).toBeUndefined();
  expect(off.texts.map(text_of).join("")).not.toContain("×");
  off.tree.unmount();
  const tab = await render({ label: "Meals", selected: true });
  expect(tab.texts.map(text_of).join("")).not.toContain("×");
  expect(tab.button.props.accessibilityHint).toBeUndefined();
  tab.tree.unmount();
});

it("keeps a touch target of at least 48 points", async () => {
  const { button, tree } = await render({ label: "Gin" });
  // The style is a function of the pressed state (the shared pressed look), so it's read as it is at rest.
  const at_rest = typeof button.props.style === "function" ? button.props.style({ pressed: false }) : button.props.style;
  const style = [at_rest].flat(3).filter(Boolean) as { minHeight?: number }[];
  expect(Math.max(...style.map((s) => s.minHeight ?? 0))).toBeGreaterThanOrEqual(48);
  tree.unmount();
});
