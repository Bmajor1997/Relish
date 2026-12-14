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

// SVG is native-only: tests see its elements as plain host components with their props.
vi.mock("react-native-svg", () => ({ default: "Svg", Svg: "Svg", Circle: "Circle", G: "G", Path: "Path", Line: "Line" }));

// Native-only capture and the date picker: tests see a stub (the Weekly Wrap's share card, the Log's time picker).
vi.mock("react-native-view-shot", () => ({ captureRef: async () => "file:///capture.png" }));
vi.mock("@react-native-community/datetimepicker", () => ({ default: "DateTimePicker", DateTimePickerAndroid: { open: vi.fn() } }));
vi.mock("expo-sharing", () => ({ isAvailableAsync: async () => true, shareAsync: async () => undefined }));
