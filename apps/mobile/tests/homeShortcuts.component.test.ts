// Home's Meal plan / Shopping list / Pantry row moves like Explore's All / Meals / Drinks: the highlight rests on the
// Kitchen section used last, stretches to the one tapped, and Kitchen opens once it has landed.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { motion_mock } from "./motionControl";

type Node = {
  props: Record<string, unknown>;
  findAllByProps: (props: object) => Node[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (predicate: (node: Node) => boolean) => Node[];
  type: unknown;
};
type Tree = { root: Node; update: (node: ReactElement) => void; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void) => Promise<void>;
  create: (node: ReactElement) => Tree;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return { router: { navigate: mocks.navigate }, useFocusEffect: (fn: () => void) => useEffect(fn, [fn]) };
});
vi.mock("react-native", () => ({ View: "View", Pressable: "Pressable" }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: { surface: "surface", text: "normal", accent: "accent", accentText: "selected" } }),
}));
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: true }) }));
const { HomeShortcuts } = await import("../src/home/HomeShortcuts");
const { remember_kitchen_section } = await import("../src/planner/kitchen");

let tree: Tree;
const render = async () => {
  await act(() => {
    tree = create(createElement(HomeShortcuts));
  });
  const row = tree.root.findAll((node) => node.type === "View" && typeof node.props.onLayout === "function")[0];
  await act(() => {
    (row.props.onLayout as (event: object) => void)({ nativeEvent: { layout: { width: 300 } } });
  });
};
const press = async (label: string) => {
  const [button] = tree.root.findAllByProps({ accessibilityRole: "button", accessibilityLabel: label });
  await act(() => {
    (button.props.onPress as () => void)();
  });
};
// The test Reanimated reads shared values while rendering, so render once more to see where the effects put them.
const settle = async () => {
  await act(() => tree.update(createElement(HomeShortcuts)));
};
const highlight = () => tree.root.findAllByProps({ testID: "segment-highlight" })[0].props.style as object[];
const pill = () => Object.assign({}, ...highlight()) as { left: number; width: number; opacity: number };

beforeEach(() => {
  vi.useFakeTimers();
  motion_mock.reduced = false;
  vi.clearAllMocks();
  remember_kitchen_section("plan");
});
afterEach(async () => {
  await act(() => tree?.unmount());
  vi.useRealTimers();
});

it("rests on the Kitchen section used last, like Explore's selected type", async () => {
  remember_kitchen_section("list");
  await render();
  await settle();
  expect(pill()).toMatchObject({ left: 100, width: 100, opacity: 1 });
});

it("stretches to the tapped shortcut and opens Kitchen only once the highlight has landed", async () => {
  await render();
  await press("Pantry");
  // Two steps right: the right edge leads and the left edge follows 80 ms later, as on Explore.
  expect(motion_mock.spring.mock.calls.map(([value]) => value)).toEqual([200, 300]);
  expect(motion_mock.delay.mock.calls.map(([delay]) => delay)).toEqual([80, 0]);
  vi.advanceTimersByTime(379);
  expect(mocks.navigate).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(mocks.navigate).toHaveBeenCalledWith({ pathname: "/saved", params: { section: "pantry", at: expect.any(String) } });
  await act(() => tree.unmount());
  await render();
  await settle();
  expect(pill()).toMatchObject({ left: 200, width: 100 });
});

it("opens the resting shortcut at once and ignores taps while the highlight is moving", async () => {
  await render();
  await press("Meal plan");
  expect(mocks.navigate).toHaveBeenCalledTimes(1);
  mocks.navigate.mockClear();
  await press("Shopping list");
  await press("Pantry");
  vi.advanceTimersByTime(300);
  expect(mocks.navigate).toHaveBeenCalledTimes(1);
  expect(mocks.navigate.mock.calls[0][0]).toMatchObject({ params: { section: "list" } });
});

it("keeps the short reduced-motion fade before opening", async () => {
  motion_mock.reduced = true;
  await render();
  await press("Shopping list");
  vi.advanceTimersByTime(89);
  expect(mocks.navigate).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(mocks.navigate).toHaveBeenCalledTimes(1);
});
