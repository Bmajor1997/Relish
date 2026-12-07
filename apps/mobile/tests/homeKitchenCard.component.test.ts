// Home's "Your kitchen" card replaces the sideways row of Meal plan / Shopping list / Pantry shortcuts under the search:
// three rows in one card below Tonight's pick, each with a live status and each opening its Kitchen tab. The Kitchen
// tab in the bottom bar shows how many shopping-list items are left to buy, kept current as the list changes.
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { create_meal_plan, day_key } from "../src/planner/mealPlan";
import { create_pantry } from "../src/planner/pantryInventory";
import { create_shopping_list } from "../src/planner/shoppingList";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  children: (Instance | string)[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// useFocusEffect runs on mount, and `refocus` runs it again, as coming back to Home from the Kitchen tab does.
const mocks = vi.hoisted(() => ({ navigate: vi.fn(), focused: new Set<() => void>(), premium: true as boolean | undefined }));
vi.mock("expo-router", async () => {
  const { useEffect, createElement: h } = await import("react");
  const Tabs = ({ children }: { children: ReactNode }) => h("Tabs", null, children);
  Tabs.Screen = (props: Record<string, unknown>) => h("TabScreen", props);
  return {
    router: { navigate: mocks.navigate, push: vi.fn() },
    Tabs,
    useFocusEffect: (fn: () => void | (() => void)) =>
      useEffect(() => {
        mocks.focused.add(fn);
        const cleanup = fn();
        return () => {
          mocks.focused.delete(fn);
          cleanup?.();
        };
      }, [fn]),
  };
});
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("react-native", async () => {
  const { createElement: h } = await import("react");
  type ListProps = Record<string, unknown> & { data: unknown[] };
  return {
    View: "View",
    Text: "Text",
    Pressable: "Pressable",
    ScrollView: "ScrollView",
    Image: "Image",
    ActivityIndicator: "Spinner",
    StyleSheet: { create: (v: unknown) => v, absoluteFill: {}, hairlineWidth: 0.5 },
    useWindowDimensions: () => ({ width: 411, height: 914 }),
    FlatList: (p: ListProps) => {
      const render_item = p["renderItem"] as (x: { item: unknown }) => ReactNode;
      return h("List", null, ...p.data.map((item) => render_item({ item })));
    },
  };
});
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: { accent: "ACCENT", accentText: "ACCENT_TEXT" }, type: {} }),
  useThemedStyles: (f: (c: object) => unknown) => f({}),
  fonts: {},
}));
const clock = vi.hoisted(() => ({ now: new Date(2026, 11, 7, 13, 0), refresh: () => undefined }));
vi.mock("../src/ui/useLocalClock", () => ({ useLocalClock: () => clock }));
vi.mock("../src/ui/PhotoWall", () => ({ PhotoWall: () => createElement("PhotoWall") }));
vi.mock("../src/ui/TipBubble", () => ({ TipBubble: () => null }));
vi.mock("../src/saved/SavedCard", () => ({ SavedCard: () => null }));

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};
const failing = {
  getItem: async () => Promise.reject(new Error("unreadable")),
  setItem: async () => undefined,
  removeItem: async () => undefined,
};
let n = 0;
const new_id = () => `x${++n}`;
const fresh_stores = () => ({
  plan: create_meal_plan(memory(), "alice", { now: () => clock.now, new_id }),
  shopping: create_shopping_list(memory(), "alice", { new_id }),
  pantry: create_pantry(memory(), "alice", { now: () => clock.now, new_id }),
});
// The same objects every render, as the app's providers give them.
const ctx = vi.hoisted(() => ({
  app: {} as Record<string, unknown>,
  camera: { photosLeft: null, refresh_allowance: () => undefined, open_camera: () => undefined },
  onboarding: { values: { interest: "both", diets: [] } },
  tips: { is_due: () => false, mark_seen: () => undefined },
}));
vi.mock("../src/AppContext", () => ({ useApp: () => ctx.app }));
vi.mock("../src/camera/CameraProvider", () => ({ useCamera: () => ctx.camera, photos_left_text: () => null }));
vi.mock("../src/onboarding/OnboardingProvider", () => ({ useOnboarding: () => ctx.onboarding }));
vi.mock("../src/tips/TipsProvider", () => ({ useTips: () => ctx.tips }));
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: mocks.premium }) }));
const { default: HomeScreen } = await import("../src/app/(tabs)/index");
const { default: TabsLayout } = await import("../src/app/(tabs)/_layout");

let stores: ReturnType<typeof fresh_stores>;
beforeEach(() => {
  stores = fresh_stores();
  mocks.premium = true;
  mocks.navigate.mockClear();
  Object.assign(ctx.app, {
    ...stores,
    saved: { list: async () => [] },
    recent: { list: async () => [] },
    set_current: () => undefined,
    api: {},
  });
});

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 5)));
async function render(node: ReactElement): Promise<Rendered> {
  let tree!: Rendered;
  await act(async () => {
    tree = create(node);
  });
  await settle();
  return tree;
}
const refocus = async () => {
  await act(async () => {
    for (const fn of [...mocks.focused]) fn();
  });
  await settle();
};
const ROW_TITLES = ["Meal plan", "Shopping list", "Pantry"];
const rows = (tree: Rendered) =>
  tree.root.findAll((i) => i.type === "Pressable" && ROW_TITLES.some((t) => String(i.props.accessibilityLabel).startsWith(t)));
const row = (tree: Rendered, title: string) => rows(tree).find((r) => String(r.props.accessibilityLabel).startsWith(title))!;
const text_of = (node: Instance | string): string => (typeof node === "string" ? node : node.children.map((c) => text_of(c)).join(""));

describe("Home's Your kitchen card", () => {
  it("has no shortcut row under the search any more", async () => {
    const tree = await render(createElement(HomeScreen));
    const sideways = tree.root.findAll((i) => i.type === "ScrollView" && i.props.horizontal === true);
    for (const scroller of sideways) {
      expect(scroller.findAll((i) => ROW_TITLES.includes(text_of(i)) && i.type === "Text")).toHaveLength(0);
    }
    for (const old of ["Open your meal plan", "Open your shopping list", "Open your pantry"]) {
      expect(tree.root.findAll((i) => i.props.accessibilityLabel === old)).toHaveLength(0);
    }
    const shown = JSON.stringify(tree.toJSON());
    // Nothing kitchen-related between the search bar and the photo wall.
    const between = shown.slice(shown.indexOf("Search by recipe or ingredient"), shown.indexOf('"PhotoWall"'));
    for (const title of ROW_TITLES) expect(between).not.toContain(`"${title}"`);
    tree.unmount();
  });

  it("sits below Tonight's pick under a Your kitchen heading, with Meal plan, Shopping list and Pantry in order", async () => {
    const tree = await render(createElement(HomeScreen));
    const headers = tree.root.findAll((i) => i.type === "Text" && i.props.accessibilityRole === "header").map((h) => text_of(h));
    expect(headers.indexOf("Your kitchen")).toBe(headers.indexOf("Tonight's pick") + 1);
    const shown = JSON.stringify(tree.toJSON());
    const at = (s: string) => shown.indexOf(s);
    expect(at('"Your kitchen"')).toBeGreaterThan(at("Tap either photo for its recipe."));
    expect(at('"Meal plan"')).toBeGreaterThan(at('"Your kitchen"'));
    expect(at('"Meal plan"')).toBeLessThan(at('"Shopping list"'));
    expect(at('"Shopping list"')).toBeLessThan(at('"Pantry"'));
    // One card: three grouped rows with two hairline dividers between them.
    const found = rows(tree);
    expect(found).toHaveLength(3);
    const card = tree.root.findAll((i) => i.type === "View" && rows({ root: i } as Rendered).length === 3).at(-1)!;
    const dividers = card.findAll((i) => i.type === "View" && (i.props.style as { height?: number })?.height === 0.5);
    expect(dividers).toHaveLength(2);
    tree.unmount();
  });

  it("opens each row's Kitchen tab", async () => {
    const tree = await render(createElement(HomeScreen));
    for (const [title, section] of [
      ["Meal plan", "plan"],
      ["Shopping list", "list"],
      ["Pantry", "pantry"],
    ]) {
      mocks.navigate.mockClear();
      await act(async () => (row(tree, title).props.onPress as () => void)());
      expect(mocks.navigate).toHaveBeenCalledWith({ pathname: "/saved", params: { section, at: expect.any(String) } });
    }
    tree.unmount();
  });

  it("reads each row as one item with its status and a hint, and shows the empty statuses", async () => {
    const tree = await render(createElement(HomeScreen));
    expect(row(tree, "Meal plan").props.accessibilityLabel).toBe("Meal plan, Plan tonight's dinner");
    expect(row(tree, "Shopping list").props.accessibilityLabel).toBe("Shopping list, Empty, add from a recipe");
    expect(row(tree, "Pantry").props.accessibilityLabel).toBe("Pantry, Add what you have");
    expect(row(tree, "Shopping list").props.accessibilityHint).toBe("Opens your shopping list");
    expect(row(tree, "Meal plan").props.accessibilityHint).toBe("Opens your meal plan");
    expect(row(tree, "Pantry").props.accessibilityHint).toBe("Opens your pantry");
    expect(row(tree, "Shopping list").props.accessibilityLiveRegion).toBeUndefined();
    tree.unmount();
  });

  it("updates the statuses after a change in the Kitchen, when Home comes back into view", async () => {
    const tree = await render(createElement(HomeScreen));
    expect(row(tree, "Shopping list").props.accessibilityLabel).toBe("Shopping list, Empty, add from a recipe");

    // In the Kitchen: plan tonight's dinner, add six things to buy, and stock the pantry.
    const recipe = {
      title: "Mushroom risotto",
      description: "",
      servings: 2,
      prep_minutes: 10,
      cook_minutes: 30,
      ingredients: [{ amount: "1", unit: "cup", item: "arborio rice" }],
      steps: ["Cook."],
      allergens: [],
      cocktail: null,
      note: "",
    };
    await stores.plan.add({ day: day_key(clock.now), meal: "dinner" }, { kind: "meal", recipe });
    for (const thing of ["milk", "eggs", "rice", "limes", "basil", "flour"]) await stores.shopping.add_item(thing);
    await stores.pantry.add({ name: "eggs" });
    await stores.pantry.add({ name: "spinach" });

    await refocus();
    expect(row(tree, "Meal plan").props.accessibilityLabel).toBe("Meal plan, Tonight: Mushroom risotto");
    expect(row(tree, "Shopping list").props.accessibilityLabel).toBe("Shopping list, 6 items to buy");
    expect(String(row(tree, "Pantry").props.accessibilityLabel)).toMatch(/^Pantry, 2 items/);

    const [first] = await stores.shopping.list();
    await stores.shopping.toggle(first.id);
    await refocus();
    expect(row(tree, "Shopping list").props.accessibilityLabel).toBe("Shopping list, 5 items to buy");
    tree.unmount();
  });

  it("counts recipes ready to cook with the Pantry tab's own rule", async () => {
    const { pantry_groups, best_matches } = await import("../src/planner/pantryMatch");
    const { all_candidates } = await import("../src/planner/candidates");
    const { pantry_keys } = await import("../src/planner/pantryInventory");
    for (const name of ["gin", "lime juice", "simple syrup", "tonic water", "vodka", "eggs", "spaghetti", "parmesan"])
      await stores.pantry.add({ name });
    const ready = pantry_groups(best_matches(all_candidates([]), pantry_keys(await stores.pantry.list()), { limit: Infinity })).ready
      .length;
    expect(ready).toBeGreaterThan(0);
    const tree = await render(createElement(HomeScreen));
    expect(row(tree, "Pantry").props.accessibilityLabel).toBe(`Pantry, 8 items, ${ready} ${ready === 1 ? "recipe" : "recipes"} ready`);
    tree.unmount();
  });

  it("shows quiet placeholders while loading, and just the name when a store can't be read", async () => {
    let release!: () => void;
    const slow = new Promise<void>((resolve) => (release = resolve));
    ctx.app.shopping = { ...stores.shopping, list: async () => (await slow, []) };
    ctx.app.plan = create_meal_plan(failing, "alice");
    const tree = await render(createElement(HomeScreen));
    const list_row = row(tree, "Shopping list");
    expect(list_row.props.accessibilityLabel).toBe("Shopping list");
    expect(list_row.findAll((i) => i.type === "Spinner")).toHaveLength(0);
    expect(JSON.stringify(tree.toJSON())).not.toContain("0 items");
    expect(list_row.findAll((i) => i.type === "View" && i.props.accessible === false).length).toBeGreaterThan(0);
    // The failed meal plan: its name only, with no placeholder and no error.
    const plan_row = row(tree, "Meal plan");
    expect(plan_row.props.accessibilityLabel).toBe("Meal plan");
    expect(plan_row.findAll((i) => i.type === "View" && i.props.accessible === false)).toHaveLength(0);
    // The plan-aware hero reports its own load problem; this status row stays quiet.
    expect(text_of(plan_row).toLowerCase()).not.toMatch(/error|couldn|failed/);

    release();
    await settle();
    expect(row(tree, "Shopping list").props.accessibilityLabel).toBe("Shopping list, Empty, add from a recipe");
    tree.unmount();
  });

  it("keeps the Premium lock wording for a free account", async () => {
    mocks.premium = false;
    const tree = await render(createElement(HomeScreen));
    expect(row(tree, "Shopping list").props.accessibilityLabel).toBe("Shopping list, Part of Premium");
    tree.unmount();
  });
});

describe("the Kitchen tab badge", () => {
  const kitchen = (tree: Rendered) =>
    tree.root.findAll((i) => i.type === "TabScreen" && i.props.name === "saved")[0].props.options as Record<string, unknown>;

  it("shows the unticked count, follows changes made anywhere, and disappears at 0", async () => {
    const tree = await render(createElement(TabsLayout));
    expect(kitchen(tree).tabBarBadge).toBeUndefined();
    expect(kitchen(tree).tabBarAccessibilityLabel).toBe("Kitchen");

    await act(async () => {
      for (const thing of ["milk", "eggs", "rice", "limes", "basil", "flour"]) await stores.shopping.add_item(thing);
    });
    expect(kitchen(tree).tabBarBadge).toBe("6");
    expect(kitchen(tree).tabBarAccessibilityLabel).toBe("Kitchen, 6 items to buy");
    expect(kitchen(tree).tabBarBadgeStyle).toMatchObject({ backgroundColor: "ACCENT", color: "ACCENT_TEXT" });

    const items = await stores.shopping.list();
    await act(async () => {
      for (const item of items.slice(0, 5)) await stores.shopping.toggle(item.id);
    });
    expect(kitchen(tree).tabBarBadge).toBe("1");
    expect(kitchen(tree).tabBarAccessibilityLabel).toBe("Kitchen, 1 item to buy");

    await act(async () => void (await stores.shopping.remove(items[5].id)));
    expect(kitchen(tree).tabBarBadge).toBeUndefined();
    expect(kitchen(tree).tabBarAccessibilityLabel).toBe("Kitchen");
    tree.unmount();
  });

  it("shows 9+ above nine, with the full count spoken", async () => {
    for (let i = 0; i < 12; i++) await stores.shopping.add_item(`thing ${i}`);
    const tree = await render(createElement(TabsLayout));
    expect(kitchen(tree).tabBarBadge).toBe("9+");
    expect(kitchen(tree).tabBarAccessibilityLabel).toBe("Kitchen, 12 items to buy");
    tree.unmount();
  });
});
