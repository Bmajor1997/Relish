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
/** What the phone says about the camera permission, and the app's listener for coming back to the foreground. */
const phone = vi.hoisted(() => ({ granted: true, listeners: [] as ((state: string) => void)[] }));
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
    AppState: {
      currentState: "active",
      addEventListener: (_event: string, heard: (state: string) => void) => {
        phone.listeners.push(heard);
        return { remove: () => undefined };
      },
    },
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
// Like expo-camera: the permission is read once when the screen mounts, and again only when it is asked to be.
vi.mock("expo-camera", async () => {
  const { useState } = await import("react");
  return {
    CameraView: "CameraView",
    useCameraPermissions: () => {
      const [status, set_status] = useState({ granted: phone.granted, canAskAgain: phone.granted });
      const read = async () => set_status({ granted: phone.granted, canAskAgain: phone.granted });
      return [status, read, read];
    },
  };
});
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
  phone.granted = true;
  phone.listeners = [];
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

it("starts the camera after its permission is turned on in the phone's Settings", async () => {
  await act(async () => tree.unmount());
  phone.granted = false;
  await act(async () => {
    tree = create(camera(true));
  });
  expect(JSON.stringify(tree.toJSON())).toContain("Camera access is turned off");
  // The person opens Settings, allows the camera and comes back.
  phone.granted = true;
  await act(async () => phone.listeners.forEach((heard) => heard("background")));
  await act(async () => phone.listeners.forEach((heard) => heard("active")));
  expect(JSON.stringify(tree.toJSON())).not.toContain("Camera access is turned off");
});
