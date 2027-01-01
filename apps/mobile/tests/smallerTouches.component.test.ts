// Part G: the Kitchen tab's dot (and the count it moved into the Kitchen), recipe covers that never repeat the title,
// and one pressed look for every tappable card and row.
import { createRequire } from "node:module";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  children: (Instance | string)[];
  findAllByType: (t: string) => Instance[];
  findAllByProps: (p: Record<string, unknown>) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({ unticked: 12 as number | null, colors: { accent: "#FF6F61", surface: "#1C1C1E", muted: "#999" } }));
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
  router: { navigate: vi.fn(), push: vi.fn() },
  Tabs: Object.assign(() => null, { Screen: () => null }),
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  Image: "Image",
  ScrollView: "ScrollView",
  StyleSheet: { create: (v: unknown) => v, absoluteFill: {} },
  useWindowDimensions: () => ({ width: 400, height: 800, fontScale: 1 }),
  // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method name
  BackHandler: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: mocks.colors, type: { body: {}, muted: {} } }),
  useThemedStyles: (f: (c: object) => unknown) => f(mocks.colors),
  fonts: { body: "Body", bodyMedium: "Body", bodyBold: "Body", display: "Display" },
}));
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: true }) }));
vi.mock("../src/paywall/PremiumGate", () => ({ PremiumGate: ({ children }: { children: unknown }) => children }));
vi.mock("../src/planner/useUntickedCount", () => ({ useUntickedCount: () => mocks.unticked }));
vi.mock("../src/camera/CameraProvider", () => ({ useCamera: () => ({ open_camera: vi.fn() }) }));
vi.mock("../src/tips/TipsProvider", () => ({ useTips: () => ({ is_due: () => false, mark_seen: vi.fn() }) }));
vi.mock("../src/saved/SavedView", () => ({ SavedView: () => null }));
vi.mock("../src/planner/PlanView", () => ({ PlanView: () => null }));
vi.mock("../src/planner/ShoppingView", () => ({ ShoppingView: () => null }));
vi.mock("../src/planner/PantryView", () => ({ PantryView: () => null }));
vi.mock("../src/log/LogView", () => ({ LogView: () => null }));
vi.mock("../src/AppContext", () => ({ useApp: () => ({ api: { image_uri: () => null }, set_current: vi.fn(), recipe_requests: null }) }));
vi.mock("../src/recipes/useRecipeOpenGuard", () => ({ useRecipeOpenGuard: () => ({ claim: () => true, release: vi.fn() }) }));
vi.mock("../src/saved/savedCover", () => ({
  saved_cover: () => ({ uri: null, source: null, fallback_uri: null }),
  saved_as_current: async () => ({}),
}));
vi.mock("../src/health/useHealth", () => ({ useHealthSettings: () => ({ goals: [], show_calories: true }) }));

const { KitchenIcon, tab_bar_height } = await import("../src/app/(tabs)/_layout");
const { default: KitchenScreen } = await import("../src/app/(tabs)/saved");
const { kitchen_tab_label } = await import("../src/home/kitchenStatus");
const { RecipeCover } = await import("../src/ui/RecipeCover");
const { SavedCard } = await import("../src/saved/SavedCard");
const { pressed_style, PRESSED_OPACITY } = await import("../src/ui/pressed");

const render = async (node: ReactElement) => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(node);
  });
  return tree;
};
const texts = (tree: Rendered) =>
  tree.root
    .findAllByType("Text")
    .flatMap((i) => i.children)
    .filter((c): c is string => typeof c === "string");

it("keeps the tab bar's 54 points of controls above Android's own buttons, and its usual height elsewhere", () => {
  expect(tab_bar_height(48) - 48).toBe(54);
  expect(tab_bar_height(24)).toBe(78);
  expect(tab_bar_height(0)).toBe(78);
});

describe("G1: the Kitchen tab's dot", () => {
  it("shows a small accent dot, not a count, while the list has unticked items", async () => {
    const tree = await render(createElement(KitchenIcon, { color: "#fff", dot: true }));
    const dot = tree.root.findAllByProps({ testID: "kitchen-dot" });
    expect(dot).toHaveLength(1);
    expect((dot[0].props.style as { backgroundColor: string }).backgroundColor).toBe(mocks.colors.accent);
    expect(texts(tree)).toEqual([]);
    expect(JSON.stringify(tree.toJSON())).not.toContain("9+");
  });
  it("shows no dot when everything is ticked", async () => {
    const tree = await render(createElement(KitchenIcon, { color: "#fff", dot: false }));
    expect(tree.root.findAllByProps({ testID: "kitchen-dot" })).toHaveLength(0);
  });
  it("keeps the count in the tab's spoken label", () => {
    expect(kitchen_tab_label(12)).toBe("Kitchen, 12 items to buy");
  });
  it("calls the list tab Shopping in the Kitchen, with the count said to a screen reader", async () => {
    mocks.unticked = 12;
    const tree = await render(createElement(KitchenScreen));
    const list = tree.root
      .findAllByProps({ accessibilityRole: "tab" })
      .find((t) => String(t.props.accessibilityLabel).startsWith("Shopping list"))!;
    expect(list.props.accessibilityLabel).toContain("Shopping list, 12 items to buy");
    expect(texts(tree)).toContain("Shopping");
  });
});

describe("G2: a cover without a photo shows the title once", () => {
  it("draws only the icon on the cover", async () => {
    const tree = await render(createElement(RecipeCover, { id: "x", title: "Grandma's Stew", kind: "meal" as const }));
    expect(texts(tree)).not.toContain("Grandma's Stew");
    expect(tree.root.findAllByProps({ testID: "recipe-cover-icon" }).length).toBeGreaterThan(0);
  });
  it("puts an own recipe's title once, under its cover, on Saved", async () => {
    const item = {
      id: "mine-1",
      kind: "meal",
      mine: true,
      folder: null,
      recipe: { title: "Grandma's Stew", ingredients: [], steps: [], prep_minutes: 10, cook_minutes: 20, servings: 2 },
    };
    const tree = await render(createElement(SavedCard, { item: item as never, width: 160, height: 220 }));
    expect(texts(tree).filter((t) => t === "Grandma's Stew")).toHaveLength(1);
    // The app's art fills the card, with the title over it (C3).
    expect(tree.root.findAllByProps({ testID: "photo-card-footer" }).length).toBeGreaterThan(0);
  });
});

describe("G3: one pressed look", () => {
  it("dims while held, with no movement, so it's the same with Reduce motion", () => {
    expect(pressed_style(true)).toEqual({ opacity: PRESSED_OPACITY });
    expect(pressed_style(false)).toBeNull();
  });
  it("is the only pressed style in the app's cards and rows", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (path.endsWith(".tsx")) files.push(path);
      }
    };
    walk(join(__dirname, "../src"));
    // The camera's shutter keeps its press-in shrink: it's a camera control, not a card or row.
    const others = files
      .filter((f) => !f.endsWith("CameraSheet.tsx"))
      .filter((f) => /pressed && \{ (opacity|transform|backgroundColor)/.test(readFileSync(f, "utf8")));
    expect(others).toEqual([]);
  });
  it("uses Ionicons outline icons for the version icons", async () => {
    const { version_icon } = await import("../src/recipes/makeIt");
    const keys = ["lighter", "vegetarian", "vegan", "dairy-free", "nut-free", "low-carb", "non-vegetarian", "non-vegan"] as const;
    for (const key of keys) expect(version_icon(key)).toMatch(/-outline$/);
  });
});
