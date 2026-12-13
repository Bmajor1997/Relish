// The accent (coral unless changed) is kept for the one primary button on a screen and for selected states: the
// selected tab, pill, chip or card, switches and progress (palette.ts). This renders Home, the Log, a recipe and
// Explore with the real theme and counts every accent-coloured text, icon and fill on each.
import { createRequire } from "node:module";
import { createElement, useEffect, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  parent: Instance | null;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// The same objects every render, as the app's providers give them.
const mocks = vi.hoisted(() => ({
  app: {} as Record<string, unknown>,
  storage: new Map<string, string>(),
  camera: { photosLeft: null, refresh_allowance: () => undefined, open_camera: () => undefined },
  onboarding: { values: { interest: "both", diets: [] } },
  preferences: { busy: false, error: null, values: {} },
  premium: { premium: true, check: async () => true, require_premium: async () => true },
  tips: { is_due: () => false, mark_seen: () => undefined },
}));
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), navigate: vi.fn(), back: vi.fn(), setParams: vi.fn() },
  useLocalSearchParams: () => ({}),
  useFocusEffect: (fn: () => void | (() => void)) => useEffect(fn, [fn]),
}));
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method names
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => undefined, localUri: null }) } }));
vi.mock("expo-sharing", () => ({ shareAsync: vi.fn() }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("@expo/vector-icons/MaterialCommunityIcons", () => ({ default: "Icon" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => mocks.storage.get(key) ?? null,
    setItem: async (key: string, value: string) => void mocks.storage.set(key, value),
    removeItem: async (key: string) => void mocks.storage.delete(key),
  },
}));
vi.mock("react-native", async () => {
  const { createElement: h } = await import("react");
  type ListProps = Record<string, unknown> & { data: unknown[] };
  return {
    View: "View",
    Text: "Text",
    Pressable: "Pressable",
    TextInput: "TextInput",
    Image: "Image",
    ScrollView: "ScrollView",
    Modal: "Modal",
    Switch: "Switch",
    ActivityIndicator: "Spinner",
    // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method names
    AppState: { addEventListener: () => ({ remove: () => undefined }) },
    Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
    // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method names
    AccessibilityInfo: { isScreenReaderEnabled: async () => false, announceForAccessibility: vi.fn(), sendAccessibilityEvent: vi.fn() },
    Alert: { alert: vi.fn() },
    Share: { share: vi.fn() },
    Platform: { OS: "android" },
    StyleSheet: { create: (v: unknown) => v, absoluteFill: {}, hairlineWidth: 1 },
    useWindowDimensions: () => ({ width: 400, height: 800, fontScale: 1 }),
    FlatList: (p: ListProps) => {
      const render_item = p["renderItem"] as (x: { item: unknown; index: number }) => ReactNode;
      return h("List", null, p.ListHeaderComponent as ReactNode, ...p.data.map((item, index) => render_item({ item, index })));
    },
  };
});
vi.mock("../src/AppContext", () => ({ useApp: () => mocks.app }));
vi.mock("../src/camera/CameraProvider", () => ({
  useCamera: () => mocks.camera,
  photos_left_text: () => null,
}));
vi.mock("../src/onboarding/OnboardingProvider", () => ({ useOnboarding: () => ({ values: { interest: "both", diets: [] } }) }));
vi.mock("../src/settings/PreferencesProvider", () => ({ usePreferences: () => ({ busy: false, error: null, values: {} }) }));
vi.mock("../src/paywall/usePremium", () => ({
  usePremium: () => ({ premium: true, check: async () => true, require_premium: async () => true }),
}));
vi.mock("../src/ui/PhotoWall", () => ({ PhotoWall: () => null }));
// A fixed afternoon (the app's clock would re-render every time it's read).
const clock = vi.hoisted(() => ({ now: new Date(2026, 11, 12, 13, 0), refresh: () => undefined }));
vi.mock("../src/ui/useLocalClock", () => ({ useLocalClock: () => clock }));
vi.mock("../src/recipes/useDishImage", () => ({ useDishImage: () => ({ uri: null, path: null, pending: false }) }));
vi.mock("../src/tips/TipsProvider", () => ({ useTips: () => mocks.tips }));
vi.mock("../src/review/useStoreReviewPrompt", () => ({ useStoreReviewPrompt: () => vi.fn() }));
vi.mock("../src/recipes/ReportRecipe", () => ({ ReportRecipe: () => null }));
vi.mock("../src/recipes/RateRecipe", () => ({ RateRecipe: () => null }));

const { palette_for } = await import("../src/ui/palette");
const { OnboardingContext } = await import("../src/onboarding/onboardingContext");
const { DEFAULT_ONBOARDING } = await import("../src/onboarding/onboarding");
const { create_portion_log, local_at } = await import("../src/log/portionLog");
const { create_recipe_requests } = await import("../src/recipes/recipeRequests");
const { parse_recipe } = await import("../src/recipes/parse");
const recipes = (await import("../src/recipes/collection.json")).default as unknown as Record<string, unknown>;

// The theme's default is the dark look with coral.
const C = palette_for("dark");
const ACCENTS = new Set([C.accent, C.accentInk]);
const flat = (style: unknown): Record<string, unknown> =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : typeof style === "function"
      ? flat((style as (s: { pressed: boolean }) => unknown)({ pressed: false }))
      : typeof style === "object" && style
        ? (style as Record<string, unknown>)
        : {};
/** A node in a selected or state-showing control: allowed to use the accent. */
function in_selected_state(node: Instance): boolean {
  for (let at: Instance | null = node; at; at = at.parent) {
    const state = at.props.accessibilityState as { selected?: boolean; checked?: boolean } | undefined;
    if (state?.selected || state?.checked) return true;
    if (["progressbar", "switch", "adjustable"].includes(String(at.props.accessibilityRole))) return true;
    // The tab highlight and the "filters on" count are what's selected.
    if (["segment-highlight", "explore-filter-count"].includes(String(at.props.testID))) return true;
  }
  return false;
}
function accent_use(tree: Rendered) {
  const hosts = tree.root.findAll((n) => typeof n.type === "string");
  const coloured = hosts.filter((n) => {
    const s = flat(n.props.style);
    return ACCENTS.has(String(s.color)) || ACCENTS.has(String(s.backgroundColor)) || ACCENTS.has(String(n.props.color));
  });
  const stray = coloured.filter((n) => !in_selected_state(n));
  const primary = stray.filter((n) => n.type === "Pressable" && flat(n.props.style).backgroundColor === C.accent);
  // Text and icons drawn on the primary button belong to it.
  const inside_primary = (n: Instance) => {
    for (let at: Instance | null = n; at; at = at.parent) if (primary.includes(at)) return true;
    return false;
  };
  const other = stray.filter((n) => !inside_primary(n));
  return {
    primary: primary.map((n) => String(n.props.accessibilityLabel)),
    other: other.map(
      (n) => `${String(n.type)} ${String(n.props.accessibilityLabel ?? n.props.name ?? n.props.children ?? n.props.testID ?? "")}`,
    ),
  };
}
async function render(screen: ReactElement) {
  let tree!: Rendered;
  const value = { loaded: true, values: { ...DEFAULT_ONBOARDING, done: true }, update: () => {} };
  await act(async () => {
    tree = create(createElement(OnboardingContext.Provider, { value }, screen));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return tree;
}
function memory_storage() {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
}
const base_app = () => ({
  user: { uid: "u1" },
  api: { allowance: async () => ({ premium: true }), image_uri: () => null },
  saved: { list: async () => [], restore_cover: async () => true },
  saved_sync: null,
  set_current: vi.fn(),
  recipe_requests: create_recipe_requests(),
  recent: { list: async () => [], add: async () => undefined },
  ratings: { get: async () => null },
  pantry: { list: async () => [] },
  plan: { list: async () => [], subscribe: () => () => undefined },
  shopping: { list: async () => [], subscribe: () => () => undefined },
});

describe("the accent is only for the primary button and selected states (C1)", () => {
  it("on Home", async () => {
    mocks.app = base_app();
    const { default: HomeScreen } = await import("../src/app/(tabs)/index");
    const tree = await render(createElement(HomeScreen));
    const use = accent_use(tree);
    expect(use.primary.length).toBeLessThanOrEqual(1);
    expect(use.other).toEqual([]);
    tree.unmount();
  });
  it("on the Log, with entries", async () => {
    const log = create_portion_log(memory_storage(), "u1");
    const at = local_at(new Date());
    await log.add_manual({ kind: "meal", name: "Oatmeal", at, calories: 300, estimated: true });
    await log.add_manual({ kind: "meal", name: "Oatmeal", at, calories: 300, estimated: true });
    await log.set_goals({ daily: 2000 });
    mocks.app = { ...base_app(), log };
    const { LogView } = await import("../src/log/LogView");
    const tree = await render(createElement(LogView));
    const use = accent_use(tree);
    expect(use.primary).toEqual(["Add food or drink"]);
    expect(use.other).toEqual([]);
    tree.unmount();
  });
  it("on a recipe", async () => {
    const recipe = parse_recipe(recipes["beef-stroganoff"]);
    mocks.app = {
      ...base_app(),
      current: {
        status: "ready",
        recipe,
        kind: "meal",
        guesses: [{ name: recipe.title, confidence: "high", image: { status: "unavailable", url: null } }],
        selected: 0,
        image: { status: "unavailable", url: null },
        localPhoto: null,
        savedId: null,
        picked: true,
        bundledId: "beef-stroganoff",
      },
    };
    const { default: RecipeScreen } = await import("../src/app/recipe");
    const tree = await render(createElement(RecipeScreen));
    const use = accent_use(tree);
    expect(use.primary).toEqual(["Start cooking"]);
    expect(use.other).toEqual([]);
    tree.unmount();
  });
  it("on the Plan tab: the week arrows and Plan a balanced week are neutral (E1)", async () => {
    const { day_key } = await import("../src/planner/mealPlan");
    const today = day_key(new Date());
    mocks.app = {
      ...base_app(),
      plan: {
        list: async () => [{ id: "p1", day: today, meal: "dinner", recipe: parse_recipe(recipes["beef-stroganoff"]) }],
        subscribe: () => () => undefined,
      },
    };
    const { PlanView } = await import("../src/planner/PlanView");
    const tree = await render(createElement(PlanView));
    const use = accent_use(tree);
    expect(use.other).toEqual([]);
    const arrow = tree.root.findAll((n) => n.props.accessibilityLabel === "Next week" && n.type === "Pressable")[0];
    const icon = arrow.findAll((n) => n.type === "Icon")[0];
    expect(icon.props.color).toBe(C.text);
    const balanced = tree.root.findAll((n) => n.props.testID === "balanced-week")[0];
    for (const i of balanced.findAll((n) => n.type === "Icon")) expect(ACCENTS.has(String(i.props.color))).toBe(false);
    tree.unmount();
  });
  it("on Explore", async () => {
    mocks.app = base_app();
    const { default: ExploreScreen } = await import("../src/app/(tabs)/explore");
    const tree = await render(createElement(ExploreScreen));
    const use = accent_use(tree);
    expect(use.primary.length).toBeLessThanOrEqual(1);
    expect(use.other).toEqual([]);
    tree.unmount();
  });
});
