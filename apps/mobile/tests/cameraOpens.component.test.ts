// Snap opened nothing on phones with animations on (30 December 2026). At start-up the hidden camera ran its closing
// animation, whose "finished" was still waiting when the camera first opened, and it then hid the open camera.
import { createRequire } from "node:module";
import { createElement, startTransition, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Rendered = { update: (node: ReactElement) => void; unmount: () => void; toJSON: () => unknown };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type Ended = (result: { finished: boolean }) => void;
/** The animations that are running: a test ends them, as the phone would. */
const running = vi.hoisted(() => ({ ends: [] as Ended[] }));
vi.mock("react-native", () => {
  const animation = () => ({ start: (ended?: Ended) => void (ended && running.ends.push(ended)) });
  class Value {
    /* eslint-disable @typescript-eslint/naming-convention -- React Native's own method names */
    setValue() {}
    interpolate() {
      return 0;
    }
  }
  return {
    AccessibilityInfo: {
      isReduceMotionEnabled: async () => false,
      addEventListener: () => ({ remove: () => undefined }),
      announceForAccessibility: () => undefined,
    },
    AppState: { currentState: "active", addEventListener: () => ({ remove: () => undefined }) },
    /* eslint-enable @typescript-eslint/naming-convention */
    ActivityIndicator: "ActivityIndicator",
    Animated: {
      Value,
      View: "AnimatedView",
      parallel: animation,
      sequence: animation,
      timing: animation,
      spring: animation,
      delay: animation,
    },
    Easing: { in: () => undefined, out: () => undefined, cubic: undefined, quad: undefined },
    Image: "Image",
    Linking: {},
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Platform: { OS: "android", select: (o: Record<string, unknown>) => o.android ?? o.default },
    Pressable: "Pressable",
    StyleSheet: { create: (v: unknown) => v, absoluteFill: {}, hairlineWidth: 1 },
    Text: "Text",
    View: "View",
    useWindowDimensions: () => ({ width: 400, height: 800, fontScale: 1 }),
  };
});
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("expo-camera", () => ({ CameraView: "CameraView", useCameraPermissions: () => [{ granted: true }, vi.fn()] }));
vi.mock("expo-image-picker", () => ({}));
vi.mock("../src/ui/SheetModal", () => ({
  SheetModal: ({ children }: { children: ReactNode }) => createElement("SheetModal", null, children),
}));
vi.mock("../src/ui/theme", () => ({ CAMERA_THEME: { colors: {}, type: {} } }));

const { CameraSheet } = await import("../src/camera/CameraSheet");
const camera = (visible: boolean) => createElement(CameraSheet, { visible, onClose: vi.fn(), onPhoto: vi.fn() });
const finish_animations = () => {
  for (const ended of running.ends.splice(0)) ended({ finished: true });
};
let tree: Rendered;
beforeEach(async () => {
  running.ends = [];
  await act(async () => {
    tree = create(camera(false));
  });
});
afterEach(async () => {
  await act(async () => tree.unmount());
});

it("stays open when an animation from before it opened is only now reported as finished", async () => {
  expect(tree.toJSON()).toBeNull();
  await act(async () => {
    // On a phone this has a lower priority than the tap on Snap, so React handles it after the camera opens.
    startTransition(finish_animations);
    tree.update(camera(true));
  });
  expect(tree.toJSON()).not.toBeNull();
});

it("slides away when closed, then can be opened again", async () => {
  await act(async () => tree.update(camera(true)));
  expect(tree.toJSON()).not.toBeNull();
  await act(async () => tree.update(camera(false)));
  // Still there while it slides down.
  expect(tree.toJSON()).not.toBeNull();
  await act(async () => finish_animations());
  expect(tree.toJSON()).toBeNull();
  await act(async () => tree.update(camera(true)));
  expect(tree.toJSON()).not.toBeNull();
});

it("stays open when it is opened again before the closing animation is reported as finished", async () => {
  await act(async () => tree.update(camera(true)));
  await act(async () => tree.update(camera(false)));
  await act(async () => tree.update(camera(true)));
  await act(async () => finish_animations());
  expect(tree.toJSON()).not.toBeNull();
});
