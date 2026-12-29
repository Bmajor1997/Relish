// The screen shown when a screen fails to open: it says what to do, tries again, and says so if that fails too.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { expect, it, vi } from "vitest";

type Node = { props: Record<string, unknown> };
type Rendered = { root: { findAllByProps: (p: Record<string, unknown>) => Node[] }; toJSON: () => unknown };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const mocks = vi.hoisted(() => ({ announce: vi.fn() }));
vi.mock("react-native", () => ({
  AccessibilityInfo: { announceForAccessibility: mocks.announce, setAccessibilityFocus: vi.fn() },
  findNodeHandle: vi.fn().mockReturnValue(null),
  useColorScheme: () => "light",
  ActivityIndicator: "Spinner",
  Image: "Image",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Text: "Text",
  View: "View",
  StyleSheet: { create: (v: unknown) => v },
}));
vi.mock("../src/ui/pressed", () => ({ pressed_style: () => null }));

it("offers another try and says when that fails too", async () => {
  const { AppErrorScreen } = await import("../src/ui/AppErrorScreen");
  const retry = vi.fn().mockRejectedValue(new Error("private detail"));
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(AppErrorScreen, { retry }));
  });
  expect(JSON.stringify(tree.toJSON())).toContain("Relish could not open this screen");
  expect(mocks.announce).toHaveBeenCalledWith("Relish could not open this screen. Try again.");
  const button = tree.root.findAllByProps({ accessibilityLabel: "Try again" }).find((n) => typeof n.props.onPress === "function")!;
  await act(async () => (button.props.onPress as () => void)());
  expect(retry).toHaveBeenCalledTimes(1);
  const shown = JSON.stringify(tree.toJSON());
  expect(shown).toContain("Still not working.");
  expect(shown).not.toContain("private detail");
});
