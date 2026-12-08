import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { motion_mock } from "./motionControl";
type Node = {
  type: unknown;
  props: Record<string, unknown>;
  children: (Node | string)[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- renderer API
  findAll: (predicate: (node: Node) => boolean) => Node[];
};
type Tree = { root: Node; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Tree;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const mocks = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  Image: "Image",
  StyleSheet: { create: (value: unknown) => value },
  // eslint-disable-next-line @typescript-eslint/naming-convention -- native API
  AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => ({ remove: () => {} }) },
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: {}, type: {} }),
  useThemedStyles: (create_styles: (colors: object) => unknown) => create_styles({}),
}));
vi.mock("../src/recipes/useOpenWallDish", () => ({ useOpenWallDish: () => mocks.open }));
vi.mock("../src/settings/PreferencesProvider", () => ({ usePreferences: () => ({ ready: true, values: { pausePhotoWall: false } }) }));
vi.mock("../src/tips/TipsProvider", () => ({ useTips: () => ({ is_due: () => false, mark_seen: () => {} }) }));
const { PhotoWall } = await import("../src/ui/PhotoWall");
beforeEach(() => {
  vi.clearAllMocks();
  motion_mock.reduced = false;
});
it("uses gentle edge fades and the one-line caption, with no frame motion under reduce motion", async () => {
  motion_mock.reduced = true;
  let tree!: Tree;
  await act(async () => {
    tree = create(createElement(PhotoWall));
  });
  expect(motion_mock.active).not.toHaveBeenCalledWith(true);
  const photo = tree.root.findAll((node) => node.type === "Image")[0];
  await act(async () => {
    (photo.props.onLoad as () => void)();
  });
  expect(motion_mock.timing).not.toHaveBeenCalled();
  expect(tree.root.findAll((node) => node.type === "Gradient")).toHaveLength(2);
  expect(tree.root.findAll((node) => node.type === "Text" && node.children.includes("Tap any photo for its recipe"))).toHaveLength(1);
  await act(async () => tree.unmount());
});
it("pauses both rows for touch and for scrolling, while each tile still opens its recipe", async () => {
  let tree!: Tree;
  await act(async () => {
    tree = create(createElement(PhotoWall));
  });
  expect(motion_mock.active).toHaveBeenCalledWith(true);
  const tile = tree.root.findAll((node) => node.type === "Pressable")[0];
  vi.clearAllMocks();
  await act(async () => {
    (tile.props.onPressIn as () => void)();
  });
  expect(motion_mock.active.mock.calls.filter(([active]) => active)).toHaveLength(0);
  await act(async () => {
    (tile.props.onPress as () => void)();
  });
  expect(mocks.open).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
  vi.clearAllMocks();
  await act(async () => {
    tree = create(createElement(PhotoWall, { scrolling: true }));
  });
  expect(motion_mock.active).not.toHaveBeenCalledWith(true);
  await act(async () => tree.unmount());
});
