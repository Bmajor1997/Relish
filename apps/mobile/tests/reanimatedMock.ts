/* eslint-disable @typescript-eslint/naming-convention -- mock methods retain Reanimated API names */
import { vi } from "vitest";
vi.mock("react-native-reanimated", async () => {
  const { motion_mock } = await import("./motionControl");
  const { useRef } = await import("react");
  return {
    default: { View: "AnimatedView", Text: "Text", Image: "Image" },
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
    interpolateColor: (amount: number, _range: number[], colors: string[]) => colors[amount >= 0.5 ? 1 : 0],
    cancelAnimation: vi.fn(),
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
    withRepeat: (value: number) => value,
    withSequence: (...values: number[]) => values[values.length - 1],
    ReduceMotion: { Never: "never" },
  };
});

// Haptics are native-only and never change what's on screen.
vi.mock("expo-haptics", () => ({
  selectionAsync: () => Promise.resolve(),
  notificationAsync: () => Promise.resolve(),
  NotificationFeedbackType: { Success: "success" },
}));
