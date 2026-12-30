import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { palette_for } from "../src/ui/palette";

type Instance = { props: Record<string, unknown>; findAllByProps: (p: Record<string, unknown>) => Instance[] };
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const mocks = vi.hoisted(() => ({ screen_reader: vi.fn(async () => false) }));
vi.mock("react-native", () => ({
  AccessibilityInfo: { isScreenReaderEnabled: mocks.screen_reader, announceForAccessibility: vi.fn() },
  View: "View",
  Text: "Text",
  Image: "Image",
  Pressable: "Pressable",
  PanResponder: { create: (handlers: unknown) => ({ panHandlers: handlers }) },
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: { surface: "surface", raised: "raised", accentTint: "tint" }, type: {} }),
}));
const { RecipeCover, cover_color } = await import("../src/ui/RecipeCover");
const { UndoBar, UNDO_MS } = await import("../src/ui/UndoBar");
const { SwipeRow } = await import("../src/ui/SwipeRow");
let tree: Rendered | undefined;
afterEach(async () => {
  if (tree) await act(async () => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});
// The title is no longer printed on the cover: the card shows it once, under it (G2, smallerTouches.component.test.ts).
it("uses the same id color in each theme and accent, with the icon and no repeated title on the cover", async () => {
  for (const scheme of ["light", "dark"] as const)
    for (const accent of ["coral", "blue"] as const) {
      const colors = palette_for(scheme, accent);
      expect(cover_color("my-stew", colors)).toBe(cover_color("my-stew", colors));
      expect([colors.surface, colors.raised, colors.accentTint]).toContain(cover_color("my-stew", colors));
    }
  await act(async () => {
    tree = create(createElement(RecipeCover, { id: "my-stew", title: "My stew", kind: "meal" }));
  });
  expect(JSON.stringify(tree!.toJSON())).not.toContain("My stew");
  expect(tree!.root.findAllByProps({ testID: "recipe-cover-icon" }).length).toBeGreaterThan(0);
});
it("shows an announced Undo long enough to reach it, cancels its timer on unmount", async () => {
  vi.useFakeTimers();
  const expire = vi.fn();
  const undo = vi.fn();
  await act(async () => {
    tree = create(createElement(UndoBar, { name: "milk", on_undo: undo, on_expire: expire }));
  });
  expect(tree!.root.findAllByProps({ accessibilityLiveRegion: "polite" })).toHaveLength(1);
  const button = tree!.root.findAllByProps({ accessibilityLabel: "Undo removing milk" })[0];
  await act(async () => {
    (button.props.onPress as () => void)();
    vi.advanceTimersByTime(UNDO_MS - 1);
  });
  expect(undo).toHaveBeenCalledOnce();
  expect(expire).not.toHaveBeenCalled();
  await act(async () => {
    vi.advanceTimersByTime(1);
  });
  expect(expire).toHaveBeenCalledOnce();
  await act(async () => tree!.unmount());
  tree = undefined;
  expect(vi.getTimerCount()).toBe(0);
});
it("gives at least ten seconds to undo, and waits for someone using a screen reader", async () => {
  expect(UNDO_MS).toBeGreaterThanOrEqual(10_000);
  mocks.screen_reader.mockResolvedValueOnce(true);
  vi.useFakeTimers();
  const expire = vi.fn();
  await act(async () => {
    tree = create(createElement(UndoBar, { name: "milk", on_undo: vi.fn(), on_expire: expire }));
  });
  await act(async () => {
    vi.advanceTimersByTime(10 * 60_000);
  });
  expect(expire).not.toHaveBeenCalled();
  expect(tree!.root.findAllByProps({ accessibilityLabel: "Undo removing milk" }).length).toBeGreaterThan(0);
});
it("accepts only deliberate left swipes, leaving vertical scrolling to the list", async () => {
  const remove = vi.fn();
  await act(async () => {
    tree = create(createElement(SwipeRow, { on_delete: remove }, "milk"));
  });
  const row = tree!.root.findAllByProps({})[1];
  const claim = row.props.onMoveShouldSetPanResponder as (e: unknown, g: unknown) => boolean;
  expect(claim({}, { dx: -30, dy: 40 })).toBe(false);
  expect(claim({}, { dx: 60, dy: 1 })).toBe(false);
  expect(claim({}, { dx: -70, dy: 2 })).toBe(true);
  (row.props.onPanResponderRelease as (e: unknown, g: unknown) => void)({}, { dx: -70 });
  expect(remove).toHaveBeenCalledOnce();
});
