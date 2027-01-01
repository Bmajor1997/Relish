// The bottom tabs draw their own one-line word (so large text never cuts it), which means the tab bar no longer makes a
// spoken name for them: each tab must bring one, or an iPhone reads the icon's hidden character before the word.
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => unknown;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type Options = { title?: string; tabBarAccessibilityLabel?: string; tabBarButton?: unknown };
const mocks = vi.hoisted(() => ({ os: "ios", screens: [] as { name: string; options: Options }[] }));
vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return mocks.os;
    },
  },
  Pressable: "Pressable",
  StyleSheet: { create: (styles: unknown) => styles },
  Text: "Text",
  View: "View",
}));
vi.mock("expo-router", () => {
  function Tabs({ children }: { children: ReactNode }) {
    return createElement("Tabs", null, children);
  }
  Tabs.Screen = function Screen(screen: { name: string; options: Options }) {
    mocks.screens.push(screen);
    return null;
  };
  return { Tabs, usePathname: () => "/explore" };
});
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/camera/CameraProvider", () => ({ useCamera: () => ({ open_camera: vi.fn() }) }));
vi.mock("../src/planner/useUntickedCount", () => ({ useUntickedCount: () => 2 }));
vi.mock("../src/tips/TipsProvider", () => ({ useTips: () => ({ is_due: () => false, mark_seen: vi.fn() }) }));
vi.mock("../src/ui/TipBubble", () => ({ TipBubble: "TipBubble" }));
vi.mock("../src/ui/theme", () => ({ useTheme: () => ({ colors: {} }), useThemedStyles: () => ({}) }));
const { default: TabsLayout } = await import("../src/app/(tabs)/_layout");

/** What each tab says, apart from Snap, which is a button with a name of its own. */
const spoken = async (os: string) => {
  mocks.os = os;
  await act(async () => void create(createElement(TabsLayout)));
  return mocks.screens.filter((screen) => !screen.options.tabBarButton).map((screen) => screen.options.tabBarAccessibilityLabel);
};
beforeEach(() => {
  mocks.screens = [];
});

it("gives every bottom tab a spoken name that starts with its word on an iPhone", async () => {
  expect(await spoken("ios")).toEqual(["Home, tab, 1 of 5", "Explore, tab, 2 of 5", "Kitchen, 2 items to buy", "Settings, tab, 5 of 5"]);
});

it("gives every bottom tab a spoken name on Android, which adds the position itself", async () => {
  expect(await spoken("android")).toEqual(["Home", "Explore", "Kitchen, 2 items to buy", "Settings"]);
});
