// The Log's calorie ring: arcs that meet with no divider, drawn longest first, sweeping in (or not, with Reduce
// motion), the center's percent, and the legend's shares that match the colors.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { createElement, type ReactElement } from "react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { motion_mock } from "./motionControl";
import { goal_percent, ring_arcs, with_shares, type BarSection, type LegendItem } from "../src/health/macros";
import { DARK_COLORS, LIGHT_COLORS } from "../src/ui/palette";

type Instance = { props: Record<string, unknown>; findAllByType: (t: string) => Instance[] };
type Rendered = { root: Instance };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("react-native", () => ({ View: "View", Text: "Text", StyleSheet: { create: (v: unknown) => v } }));
vi.mock("../src/ui/theme", async () => {
  const { DARK_COLORS: colors } = await import("../src/ui/palette");
  return { useTheme: () => ({ colors, type: {} }) };
});
const { MacroRing, arc_dash, RING_SIZE, RING_STROKE } = await import("../src/log/MacroRing");

const sections: BarSection[] = [
  { key: "protein", label: "Protein", calories: 330, width: 0.165 },
  { key: "carbs", label: "Carbs", calories: 720, width: 0.36 },
  { key: "fat", label: "Fat", calories: 430, width: 0.215 },
];
const render = async () => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(MacroRing, { sections }));
  });
  return tree;
};

describe("the ring's arcs", () => {
  it("follow each other with no gap, from the top, each as long as its section", () => {
    const arcs = ring_arcs(sections);
    expect(arcs.map((a) => a.key)).toEqual(["protein", "carbs", "fat"]);
    expect(arcs[0].start).toBe(0);
    for (let i = 1; i < arcs.length; i++) expect(arcs[i].start).toBe(arcs[i - 1].end);
    expect(arcs[2].end).toBeCloseTo(0.74, 6);
  });
  it("never runs past a full ring", () => {
    expect(ring_arcs([{ key: "carbs", label: "Carbs", calories: 1, width: 1.2 }])[0].end).toBe(1);
  });
  it.each(["development", "production"])(
    "runs %s animation callbacks in an isolated UI runtime without module globals",
    async (env_name) => {
      const require_module = createRequire(import.meta.url);
      const babel = require_module("@babel/core") as Record<string, (file: string, options: object) => { code: string }>;
      const out = babel["transformFileSync"](fileURLToPath(new URL("../src/log/MacroRing.tsx", import.meta.url)), {
        envName: env_name,
        presets: ["babel-preset-expo"],
        babelrc: false,
        configFile: false,
      });
      type Worklet = (() => unknown) & { __initData: { code: string }; __closure: Record<string, unknown> | unknown[] };
      const callbacks: Worklet[] = [];
      const exported: Record<string, unknown> = {};
      const keep_value = <T>(value: T): T => value;
      const modules: Record<string, unknown> = {
        react: require_module("react"),
        "react/jsx-runtime": require_module("react/jsx-runtime"),
        "react-native": { View: "View" },
        "react-native-svg": { __esModule: true, default: "Svg", Circle: "Circle", G: "G" },
        "react-native-reanimated": {
          __esModule: true,
          default: { createAnimatedComponent: keep_value },
          useAnimatedProps: (callback: Worklet) => {
            callbacks.push(callback);
            return {};
          },
          useReducedMotion: () => true,
          useSharedValue: (initial: number) => {
            let value = initial;
            return {
              get: () => value,
              set: (next: number) => {
                value = next;
              },
            };
          },
          withTiming: keep_value,
          withSpring: keep_value,
        },
        "../health/macros": { ring_arcs },
        "../ui/theme": { useTheme: () => ({ colors: DARK_COLORS }) },
      };
      // Evaluate the real Expo/Babel output with just the native import boundaries stubbed.
      runInNewContext(out.code, {
        global: { Error },
        exports: exported,
        require: (name: string) => {
          if (name.startsWith("@babel/runtime/")) return require_module(name);
          if (!(name in modules)) throw new Error(`Unexpected import ${name}`);
          return modules[name];
        },
      });
      await act(async () => {
        create(createElement(exported.MacroRing as (props: { sections: BarSection[] }) => ReactElement, { sections }));
      });
      expect(callbacks).toHaveLength(3);
      const revive = (value: unknown): unknown => {
        const worklet = value as Worklet;
        if (typeof value !== "function" || !worklet.__initData) return value;
        // Only the serialized closure is available on the UI thread. Module-level constants are deliberately absent.
        const closure = Array.isArray(worklet.__closure)
          ? worklet.__closure.map(revive)
          : Object.fromEntries(Object.entries(worklet.__closure).map(([key, item]) => [key, revive(item)]));
        const fn = runInNewContext(`(${worklet.__initData.code})`) as (this: { __closure: Record<string, unknown> | unknown[] }) => unknown;
        return fn.bind({ __closure: closure });
      };
      const actual = callbacks.map((callback) => (revive(callback) as () => { strokeDasharray: number[] })().strokeDasharray);
      const ends = [0.74, 0.525, 0.165];
      for (const [index, end] of ends.entries()) {
        const expected = arc_dash(end);
        expect(actual[index][0]).toBeCloseTo(expected.length, 6);
        expect(actual[index][1]).toBeCloseTo(expected.circumference, 6);
      }
    },
  );
  it("keeps each arc's true length with its round caps inside it", () => {
    const circumference = 2 * Math.PI * ((RING_SIZE - RING_STROKE) / 2);
    expect(arc_dash(0.5).length).toBeCloseTo(circumference / 2 - RING_STROKE, 6);
    expect(arc_dash(0).length).toBe(0);
  });
});

describe("drawing the ring", () => {
  it("draws the longest arc first, each in its macro color with round ends and no divider, over a quiet track", async () => {
    motion_mock.reduced = true;
    onTestFinished(() => {
      motion_mock.reduced = false;
    });
    const tree = await render();
    const circles = tree.root.findAllByType("Circle");
    expect(circles[0].props.stroke).toBe(DARK_COLORS.raised);
    const arcs = circles.slice(1);
    expect(arcs.map((c) => c.props.testID)).toEqual(["ring-fat", "ring-carbs", "ring-protein"]);
    expect(arcs.map((c) => c.props.stroke)).toEqual([DARK_COLORS.macro_fat, DARK_COLORS.macro_carbs, DARK_COLORS.macro_protein]);
    for (const arc of arcs) expect(arc.props.strokeLinecap).toBe("round");
    // With Reduce motion on, the ring is simply there: in full, with no sweep.
    const lengths = arcs.map((c) => (c.props.animatedProps as { strokeDasharray: number[] }).strokeDasharray[0]);
    expect(lengths[0]).toBeCloseTo(arc_dash(0.74).length, 6);
    expect(lengths[2]).toBeCloseTo(arc_dash(0.165).length, 6);
  });
  it("sweeps in when the Log opens, with motion on", async () => {
    motion_mock.spring.mockClear();
    const tree = await render();
    const first = tree.root.findAllByType("Circle")[1];
    // It starts from nothing and animates to the full amount.
    expect((first.props.animatedProps as { strokeDasharray: number[] }).strokeDasharray[0]).toBe(0);
    // A clamped spring: it settles softly and never sweeps past its share.
    expect(motion_mock.spring).toHaveBeenCalledWith(1, { damping: 20, stiffness: 90, overshootClamping: true });
  });
  it("is hidden from screen readers itself: its container says the sentence", async () => {
    const tree = await render();
    expect(tree.root.findAllByType("Svg")[0].props.accessible).toBe(false);
  });
});

describe("the center and the legend", () => {
  it("shows the share of the goal, still counting past it", () => {
    expect(goal_percent(1480, 2000)).toBe("74%");
    expect(goal_percent(2240, 2000)).toBe("112%");
    expect(goal_percent(0, 2000)).toBe("0%");
  });
  it("gives each color its share of the calories eaten, matching the ring", () => {
    const legend: LegendItem[] = [
      { key: "protein", label: "Protein", value: "82 g", spoken: "82 grams" },
      { key: "carbs", label: "Carbs", value: "180 g", spoken: "180 grams" },
      { key: "fat", label: "Fat", value: "48 g", spoken: "48 grams" },
    ];
    const shared = with_shares(legend, sections, 1480);
    expect(shared.map((item) => item.share)).toEqual(["22%", "49%", "29%"]);
    // A macro with no calories today has no share to show.
    expect(with_shares(legend, sections.slice(0, 1), 330)[1].share).toBeUndefined();
  });
});

describe("the macro colors", () => {
  it("are bright and clear in dark mode: sky protein, honey carbs, violet fat", () => {
    expect([DARK_COLORS.macro_protein, DARK_COLORS.macro_carbs, DARK_COLORS.macro_fat]).toEqual(["#4FB3FF", "#EBB042", "#8B5CF6"]);
    expect([LIGHT_COLORS.macro_protein, LIGHT_COLORS.macro_carbs, LIGHT_COLORS.macro_fat]).toEqual(["#1F7FD1", "#B07200", "#6D3FD6"]);
  });
});
