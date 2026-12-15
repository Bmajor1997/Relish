// Home's Weekly Wrap button: a new Wrap starts as the R on its disc, the gradient ring sweeps in, then the R bounces in
// pairs with rests. The bounce stops after 30 seconds per Home visit, pauses while Home is hidden or the app is in the
// background, and stops for good on the first tap (the ring turns gray). Reduced motion and a watched Wrap never move.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AnimatedWrapMark, DRAW_DELAY_MS, DRAW_MS, REST_MS } from "../src/home/WrapBrand";
import type { PortionLogStore } from "../src/log/portionLog";
import { motion_mock } from "./motionControl";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; unmount: () => void; update: (node: ReactElement) => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  app_state: null as null | ((state: string) => void),
  set_focus: null as null | ((focused: boolean) => void),
}));
vi.mock("expo-router", async () => {
  const { useEffect, useState } = await import("react");
  return {
    // Home's focus, under the test's control: blur runs the effect's cleanup, focus runs it again.
    useFocusEffect: (effect: () => void | (() => void)) => {
      const [focused, set_focused] = useState(true);
      mocks.set_focus = set_focused;
      useEffect(() => (focused ? effect() : undefined), [effect, focused]);
    },
  };
});
vi.mock("react-native", () => ({
  AppState: {
    currentState: "active",
    // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method name
    addEventListener: (_type: string, listener: (state: string) => void) => {
      mocks.app_state = listener;
      return { remove: () => undefined };
    },
  },
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { create: (v: unknown) => v, absoluteFill: {} },
  useWindowDimensions: () => ({ width: 400, height: 800, fontScale: 1 }),
}));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/SheetModal", () => ({ SheetModal: "Modal" }));
vi.mock("../src/home/WrapShareCard", () => ({ WrapShareCard: "ShareCard" }));
vi.mock("../src/planner/kitchen", () => ({ open_kitchen: vi.fn() }));
vi.mock("../src/ui/RecipeCover", () => ({ RecipeCover: "RecipeCover" }));
vi.mock("../src/recipes/dishById", () => ({ dish_by_id: () => undefined }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: { muted: "#A9A9AD" }, type: {} }),
  fonts: {},
  Button: "Button",
}));

const { SundayWrapButton, BOUNCE_BUDGET_MS } = await import("../src/home/SundayWrapButton");

const RING = (2 * Math.PI * (32 - 2.5)) / 2;

function fake_log(status: "new" | "unwatched" | "watched") {
  return {
    claim_wrap_ring: vi.fn(async () => status),
    mark_wrap_watched: vi.fn(async () => undefined),
    get_sunday_wrap: vi.fn(() => new Promise(() => undefined)),
  };
}

async function render(status: "new" | "unwatched" | "watched") {
  const log = fake_log(status);
  const node = () =>
    createElement(SundayWrapButton, {
      log: log as unknown as PortionLogStore,
      week: "2026-12-13",
      date: new Date(2026, 11, 20, 9),
      show_calories: true,
    });
  let tree!: Rendered;
  await act(async () => {
    tree = create(node());
  });
  const mark = () => tree.root.findAll((i) => i.type === AnimatedWrapMark)[0];
  const ring = () => tree.root.findAll((i) => i.props.testID === "wrap-ring")[0];
  const offset = () => (ring().props.animatedProps as { strokeDashoffset: number }).strokeDashoffset;
  const button = () => tree.root.findAll((i) => i.type === "Pressable" && i.props.accessibilityLabel === "Open your Weekly Wrap")[0];
  const rerender = async () => act(async () => tree.update(node()));
  const wait = async (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
  return { tree, log, mark, ring, offset, button, rerender, wait };
}

/**
 * How much of the ring shows `ms` after the Wrap is claimed, worked out from the animation the mark scheduled: its
 * delay, then a timing with its duration and easing. (The reanimated mock finishes animations at once, so this follows
 * the same plan in time.)
 */
function ring_drawn_at(ms: number) {
  const [, sweep] = motion_mock.timing.mock.calls.find(([, config]) => (config as { duration?: number }).duration === DRAW_MS)!;
  const { duration, easing } = sweep as { duration: number; easing: (t: number) => number };
  expect(motion_mock.delay.mock.calls[0][0]).toBe(DRAW_DELAY_MS);
  if (ms <= DRAW_DELAY_MS) return 0;
  return easing(Math.min(1, (ms - DRAW_DELAY_MS) / duration));
}

beforeEach(() => {
  vi.useFakeTimers();
  motion_mock.reduced = false;
  for (const fn of [motion_mock.timing, motion_mock.delay, motion_mock.repeat, motion_mock.cancel]) fn.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

it("a new Wrap shows the R with no ring, waits 400 ms, then sweeps the gradient ring from 0% to 100% over 1.4 seconds", async () => {
  expect(DRAW_DELAY_MS).toBe(400);
  expect(DRAW_MS).toBe(1400);
  const view = await render("new");
  expect(view.offset()).toBeCloseTo(RING);
  expect(view.ring().props.stroke).toBe("url(#wrap-ring)");
  expect(view.ring().props.rotation).toBe(-90);
  expect(view.ring().props.strokeWidth).toBe(2.5);
  // Still no ring during the pause.
  for (const ms of [0, 200, DRAW_DELAY_MS]) expect(ring_drawn_at(ms)).toBe(0);
  // Partly drawn on the way round, eased in and out: slow at first, half way at the middle.
  const early = ring_drawn_at(DRAW_DELAY_MS + 200);
  expect(early).toBeGreaterThan(0);
  expect(early).toBeLessThan(200 / DRAW_MS);
  expect(ring_drawn_at(DRAW_DELAY_MS + DRAW_MS / 2)).toBeCloseTo(0.5);
  expect(ring_drawn_at(DRAW_DELAY_MS + DRAW_MS - 200)).toBeLessThan(1);
  // Whole once the pause and the sweep are over.
  expect(ring_drawn_at(DRAW_DELAY_MS + DRAW_MS)).toBe(1);
  await view.rerender();
  expect(view.offset()).toBeCloseTo(0);
  // The same labels as before; the mark itself is decorative.
  expect(view.button().props.accessibilityHint).toBe("A recap of last week");
  const mark = view.tree.root.findAll((i) => i.props.testID === "wrap-mark-animated")[0];
  expect(mark.props.importantForAccessibility).toBe("no-hide-descendants");
  expect(mark.props.accessibilityElementsHidden).toBe(true);
  await act(async () => view.tree.unmount());
});

it("bounces the R in pairs with a 4-second rest after the ring closes, and stops for good on the first tap", async () => {
  const view = await render("new");
  expect(view.mark().props.bounce).toBe(true);
  // The first pairs wait for the pause and the whole sweep; then two pops and a rest, repeated. The ring's own pause
  // comes first, and the bounce's first wait is never shorter than the time it takes the ring to close.
  expect(motion_mock.delay.mock.calls.map(([ms]) => ms)).toEqual([DRAW_DELAY_MS, REST_MS, DRAW_DELAY_MS + DRAW_MS]);
  expect(motion_mock.repeat).toHaveBeenCalledWith(expect.anything(), -1);
  expect(motion_mock.timing).toHaveBeenCalledWith(1.12, expect.objectContaining({ duration: 170 }));
  // Only the disc and R scale, never the 44-point tap area.
  const disc = view.tree.root.findAll((i) => i.props.testID === "wrap-disc")[0];
  expect(JSON.stringify(disc.props.style)).toContain('"scale"');
  expect(JSON.stringify((view.button().props.style as (state: { pressed: boolean }) => unknown)({ pressed: false }))).not.toContain(
    "scale",
  );
  motion_mock.cancel.mockClear();
  motion_mock.repeat.mockClear();
  await act(async () => (view.button().props.onPress as () => void)());
  expect(view.log.mark_wrap_watched).toHaveBeenCalledWith("2026-12-13");
  expect(motion_mock.cancel).toHaveBeenCalled();
  expect(view.mark().props.bounce).toBe(false);
  expect(view.mark().props.muted).toBe("#A9A9AD");
  expect(view.ring().props.stroke).toBe("#A9A9AD");
  expect(view.offset()).toBeCloseTo(0);
  expect(JSON.stringify(view.tree.root.findAll((i) => i.props.testID === "wrap-disc")[0].props.style)).toContain('"scale":1');
  // Coming back to Home doesn't start it again.
  await act(async () => mocks.set_focus!(false));
  await act(async () => mocks.set_focus!(true));
  expect(view.mark().props.bounce).toBe(false);
  expect(motion_mock.repeat).not.toHaveBeenCalled();
  await act(async () => view.tree.unmount());
});

it("keeps the Wrap watched when it's opened before its stored state has loaded", async () => {
  for (const outcome of ["new", "fail"] as const) {
    let settle!: () => void;
    const log = {
      claim_wrap_ring: vi.fn(
        () =>
          new Promise<"new">((resolve, reject) => {
            settle = () => (outcome === "new" ? resolve("new") : reject(new Error("storage")));
          }),
      ),
      mark_wrap_watched: vi.fn(async () => undefined),
      get_sunday_wrap: vi.fn(() => new Promise(() => undefined)),
    };
    let tree!: Rendered;
    await act(async () => {
      tree = create(
        createElement(SundayWrapButton, {
          log: log as unknown as PortionLogStore,
          week: "2026-12-13",
          date: new Date(2026, 11, 20, 9),
          show_calories: true,
        }),
      );
    });
    const button = tree.root.findAll((i) => i.type === "Pressable" && i.props.accessibilityLabel === "Open your Weekly Wrap")[0];
    await act(async () => (button.props.onPress as () => void)());
    await act(async () => settle());
    const mark = tree.root.findAll((i) => i.type === AnimatedWrapMark)[0];
    expect(log.mark_wrap_watched).toHaveBeenCalledWith("2026-12-13");
    expect(mark.props.muted).toBe("#A9A9AD");
    expect(mark.props.bounce).toBe(false);
    await act(async () => tree.unmount());
  }
});

it("stops the bounce after 30 seconds on Home, and starts it again on the next visit while the Wrap is unwatched", async () => {
  const view = await render("unwatched");
  await view.rerender(); // The mock reads shared values at render time.
  // Seen before but not watched: the ring is already whole and the R bounces straight away.
  expect(view.offset()).toBeCloseTo(0);
  expect(view.mark().props.bounce).toBe(true);
  await view.wait(BOUNCE_BUDGET_MS - 1000);
  expect(view.mark().props.bounce).toBe(true);
  motion_mock.cancel.mockClear();
  await view.wait(1000);
  expect(view.mark().props.bounce).toBe(false);
  expect(motion_mock.cancel).toHaveBeenCalled();
  await act(async () => mocks.set_focus!(false));
  await act(async () => mocks.set_focus!(true));
  expect(view.mark().props.bounce).toBe(true);
  await act(async () => view.tree.unmount());
});

it("pauses while Home is hidden or the app is in the background, and keeps the rest of that visit's 30 seconds", async () => {
  const view = await render("new");
  await view.wait(20_000);
  await act(async () => mocks.app_state!("background"));
  expect(view.mark().props.bounce).toBe(false);
  await view.wait(60_000);
  await act(async () => mocks.app_state!("active"));
  expect(view.mark().props.bounce).toBe(true);
  await view.wait(9_000);
  expect(view.mark().props.bounce).toBe(true);
  await view.wait(1_500);
  expect(view.mark().props.bounce).toBe(false);
  await act(async () => view.tree.unmount());
});

it("with reduced motion, shows the whole gradient ring at once with no pause, no sweep and no bounce", async () => {
  motion_mock.reduced = true;
  const view = await render("new");
  await view.rerender();
  expect(view.offset()).toBeCloseTo(0);
  expect(view.ring().props.stroke).toBe("url(#wrap-ring)");
  expect(view.mark().props.bounce).toBe(false);
  expect(motion_mock.timing).not.toHaveBeenCalled();
  expect(motion_mock.delay).not.toHaveBeenCalled();
  expect(motion_mock.repeat).not.toHaveBeenCalled();
  await act(async () => view.tree.unmount());
  motion_mock.reduced = false;
});

it("a watched Wrap is a still gray ring with no pause, no sweep and no bounce", async () => {
  const view = await render("watched");
  await view.rerender();
  expect(view.ring().props.stroke).toBe("#A9A9AD");
  expect(view.offset()).toBeCloseTo(0);
  expect(view.mark().props.bounce).toBe(false);
  expect(view.button().props.accessibilityHint).toBe("Already watched");
  expect(motion_mock.timing).not.toHaveBeenCalled();
  expect(motion_mock.delay).not.toHaveBeenCalled();
  expect(motion_mock.repeat).not.toHaveBeenCalled();
  await act(async () => view.tree.unmount());
});
