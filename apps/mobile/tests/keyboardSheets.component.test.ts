// The keyboard used to open over the pop-ups that stand at the bottom of the screen: naming a new folder on an iPhone
// (the 2026-12-28 iPhone journeys) put the box, the text typed in it and its button behind the keyboard.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { expect, it, vi } from "vitest";

type Instance = { props: Record<string, unknown>; findAllByProps: (p: Record<string, unknown>) => Instance[] };
type Rendered = { root: Instance; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const listeners = vi.hoisted(() => new Map<string, (event: unknown) => void>());
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  TextInput: "TextInput",
  ScrollView: "ScrollView",
  Modal: "Modal",
  Platform: { OS: "ios" },
  Keyboard: {
    dismiss: () => undefined,
    addListener: (name: string, listener: (event: unknown) => void) => {
      listeners.set(name, listener);
      return { remove: () => listeners.delete(name) };
    },
  },
  StyleSheet: { create: (v: unknown) => v },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34 }) }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: {}, type: {} }),
  useThemedStyles: (f: (c: object) => unknown) => f({}),
  Button: "Button",
  Chip: "Chip",
}));
const { FolderSheet } = await import("../src/saved/FolderSheet");

it("lifts a pop-up with a text box above the keyboard, and back down when the keyboard closes", async () => {
  let tree!: Rendered;
  await act(() => {
    tree = create(createElement(FolderSheet, { title: "French Toast", current: null, folders: [], on_choose: vi.fn(), on_close: vi.fn() }));
  });
  const bottom = () => {
    const [sheet] = tree.root.findAllByProps({ accessibilityViewIsModal: true });
    return Object.assign({}, ...(sheet.props["style"] as object[])).paddingBottom as number;
  };
  expect(bottom()).toBe(50);
  await act(() => listeners.get("keyboardWillShow")?.({ endCoordinates: { height: 291 } }));
  expect(bottom()).toBeGreaterThanOrEqual(291);
  await act(() => listeners.get("keyboardWillHide")?.({}));
  expect(bottom()).toBe(50);
  await act(() => tree.unmount());
  expect(listeners.size).toBe(0);
});
