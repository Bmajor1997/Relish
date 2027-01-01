/* eslint-disable @typescript-eslint/naming-convention -- mock methods retain Reanimated API names */
import { vi } from "vitest";
vi.mock("react-native-reanimated", async () => {
  const { motion_mock } = await import("./motionControl");
  const { useRef } = await import("react");
  return {
    default: { View: "AnimatedView", Text: "Text", Image: "Image", createAnimatedComponent: (component: unknown) => component },
    useFrameCallback: (_callback: unknown) => ({ setActive: (active: boolean) => motion_mock.active(active) }),
    useReducedMotion: () => motion_mock.reduced,
    useSharedValue: (value: number) =>
      useRef({
        value,
        get() {
          return this.value;
        },
        set(next: number) {
          this.value = next;
        },
      }).current,
    useAnimatedStyle: (style: () => object) => style(),
    useAnimatedProps: (props: () => object) => props(),
    createAnimatedComponent: (component: unknown) => component,
    interpolateColor: (amount: number, _range: number[], colors: string[]) => colors[amount >= 0.5 ? 1 : 0],
    cancelAnimation: (value: unknown) => motion_mock.cancel(value),
    withSpring: (value: number, config: unknown) => {
      motion_mock.spring(value, config);
      return value;
    },
    withDelay: (delay: number, value: number) => {
      motion_mock.delay(delay);
      return value;
    },
    withTiming: (value: number, config: unknown) => {
      motion_mock.timing(value, config);
      return value;
    },
    withRepeat: (value: number, count?: number) => {
      motion_mock.repeat(value, count);
      return value;
    },
    withSequence: (...values: number[]) => values[values.length - 1],
    FadeIn: { delay: () => ({ duration: () => undefined }), duration: () => undefined },
    FadeInUp: { duration: () => undefined },
    SlideInRight: { duration: (ms: number) => ({ easing: () => `slide ${ms}` }) },
    ReduceMotion: { Never: "never" },
    Easing: {
      linear: (t: number) => t,
      quad: (t: number) => t * t,
      cubic: (t: number) => t * t * t,
      // The real curves, so tests can work out where an animation is at a given moment.
      in: (easing: (t: number) => number) => easing,
      out: (easing: (t: number) => number) => (t: number) => 1 - easing(1 - t),
      inOut: (easing: (t: number) => number) => (t: number) => (t < 0.5 ? easing(t * 2) / 2 : 1 - easing((1 - t) * 2) / 2),
    },
  };
});

// Haptics are native-only and never change what's on screen.
vi.mock("expo-haptics", () => ({
  selectionAsync: () => Promise.resolve(),
  notificationAsync: () => Promise.resolve(),
  NotificationFeedbackType: { Success: "success" },
}));

// SVG is native-only: tests see its elements as plain host components with their props.
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Svg: "Svg",
  Circle: "Circle",
  Defs: "Defs",
  LinearGradient: "SvgGradient",
  Stop: "Stop",
  G: "G",
  Path: "Path",
  Rect: "Rect",
  Text: "SvgText",
}));
