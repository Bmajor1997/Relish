// Home's search bar sits at the top, right under "What are you having?" and above the photo wall, and opens
// Explore with the search box ready. The old "Explore the collection" card (a photo collage and the same search bar)
// at the bottom of Home is gone: the photo wall already shows the collection, and the Explore tab opens it.
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import { expect, it, vi } from "vitest";
import type { PortionLogStore } from "../src/log/portionLog";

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

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), push: vi.fn() }));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return { router: { navigate: mocks.navigate, push: mocks.push }, useFocusEffect: (fn: () => void) => useEffect(fn, [fn]) };
});
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("../src/ui/SheetModal", () => ({ SheetModal: "Modal" }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("react-native", async () => {
  const { createElement: h } = await import("react");
  type ListProps = Record<string, unknown> & { data: unknown[] };
  return {
    AppState: { currentState: "active", addEventListener: vi.fn(() => ({ remove: () => undefined })) },
    View: "View",
    Text: "Text",
    Pressable: "Pressable",
    ScrollView: "ScrollView",
    Image: "Image",
    StyleSheet: { create: (v: unknown) => v, absoluteFill: {} },
    useWindowDimensions: () => ({ width: 411, height: 914 }),
    FlatList: (p: ListProps) => {
      const render_item = p["renderItem"] as (x: { item: unknown }) => ReactNode;
      return h("List", null, ...p.data.map((item) => render_item({ item })));
    },
  };
});
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: {}, type: {} }),
  useThemedStyles: (f: (c: object) => unknown) => f({}),
  fonts: {},
  Button: ({ label, onPress }: { label: string; onPress: () => void }) =>
    createElement("Pressable", { accessibilityLabel: label, onPress }),
  Notice: "Notice",
}));
// A fixed afternoon, so the title reads "What are you having?".
const clock = vi.hoisted(() => ({ now: new Date(2026, 11, 1, 13, 0), refresh: () => undefined }));
vi.mock("../src/ui/useLocalClock", () => ({ useLocalClock: () => clock }));
vi.mock("../src/ui/PhotoWall", () => ({ PhotoWall: () => createElement("PhotoWall") }));
vi.mock("../src/saved/SavedCard", () => ({ SavedCard: () => null }));
// The same objects every render, as the app's providers give them (new ones each time would re-run Home's focus effect).
const ctx = vi.hoisted(() => ({
  app: {
    user: null as { displayName?: string | null; name?: string | null; email?: string | null } | null,
    log: undefined as PortionLogStore | undefined,
    saved: { list: async () => [] },
    set_current: () => undefined,
    recent: { list: async () => [] },
    api: {},
  },
  camera: { photosLeft: null, refresh_allowance: () => undefined },
  onboarding: { values: { interest: "both", diets: [] } },
}));
vi.mock("../src/AppContext", () => ({ useApp: () => ctx.app }));
vi.mock("../src/camera/CameraProvider", () => ({ useCamera: () => ctx.camera, photos_left_text: () => null }));
vi.mock("../src/onboarding/OnboardingProvider", () => ({ useOnboarding: () => ctx.onboarding }));
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: true }) }));
const { default: HomeScreen } = await import("../src/app/(tabs)/index");

const text_of = (node: Instance | string): string => (typeof node === "string" ? node : node.children.map((c) => text_of(c)).join(""));

it("puts the search bar at the top, under the title and above the photo wall, and opens Explore ready to type", async () => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(HomeScreen));
  });
  const label = "Search recipes";
  const search = tree.root.findAll((i) => i.type === "Pressable" && i.props.accessibilityLabel === label);
  expect(search).toHaveLength(1);
  expect(search[0].props.accessibilityRole).toBe("search");

  // Order on screen: title, search, then the photo wall and the rest of Home.
  const shown = JSON.stringify(tree.toJSON());
  const at = (s: string) => shown.indexOf(s);
  expect(at("What are you having")).toBeGreaterThan(-1);
  expect(at("What are you having")).toBeLessThan(at(label));
  expect(at(label)).toBeLessThan(at('"PhotoWall"'));
  expect(at("Your kitchen")).toBe(-1);
  // The Kitchen shortcuts (Meal plan, Shopping list, Pantry) were removed from Home: the Kitchen tab is one tap away.
  expect(at("Kitchen shortcuts")).toBe(-1);
  expect(at("Tonight's pick")).toBeGreaterThan(at(label));

  await act(async () => (search[0].props.onPress as () => void)());
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/explore", params: { search: expect.any(String) } });
  expect(search[0].props.accessibilityHint).toBe("Opens search in Explore");
  tree.unmount();
});

it("opens the redesigned story from the Home headline on Sunday only", async () => {
  const { create_portion_log } = await import("../src/log/portionLog");
  const memory = new Map<string, string>();
  const log = create_portion_log(
    {
      getItem: async (key) => memory.get(key) ?? null,
      setItem: async (key, value) => void memory.set(key, value),
      removeItem: async (key) => void memory.delete(key),
    },
    "wrap",
  );
  await log.set_goals({ daily: 2000 });
  await log.add_manual({ kind: "meal", name: "Eggs", calories: 180, at: "2026-12-19T08:00" });
  ctx.app.log = log;
  ctx.app.user = { displayName: "Ben Major" };
  const previous = clock.now;
  clock.now = new Date(2026, 11, 20, 5, 59);
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(HomeScreen));
  });
  const label = "Open your Weekly Wrap";
  const find = (name: string) => tree.root.findAll((node) => node.props.accessibilityLabel === name)[0];
  expect(find(label)).toBeUndefined();
  const update = tree as Rendered & { update: (node: ReactElement) => void };
  await act(async () => {
    clock.now = new Date(2026, 11, 20, 6);
    update.update(createElement(HomeScreen));
  });
  expect(JSON.stringify(tree.toJSON())).toContain("Good morning, Ben");
  expect(tree.root.findAll((node) => node.type === "Modal")).toHaveLength(0);
  await act(async () => (find(label).props.onPress as () => void)());
  expect(JSON.stringify(tree.toJSON())).toContain("Your week in food");
  expect(JSON.stringify(tree.toJSON())).toContain("1 day logged · 180 calories");
  const tap_side = async (page_x: number) => {
    const page = tree.root.findAll((node) => node.props.testID === "weekly-wrap-page")[0];
    await act(async () => (page.props.onPress as (event: { nativeEvent: { pageX: number } }) => void)({ nativeEvent: { pageX: page_x } }));
  };
  await tap_side(390);
  expect(find("Slide 2 of 7")).toBeDefined();
  await tap_side(20);
  expect(find("Slide 1 of 7")).toBeDefined();
  const next = async () => act(async () => (find("Next").props.onPress as () => void)());
  await next();
  await next();
  expect(JSON.stringify(tree.toJSON())).toContain("Goal 2,000 cal a day");
  await act(async () => {
    (find("Next").props.onAccessibilityAction as (event: { nativeEvent: { actionName: string } }) => void)({
      nativeEvent: { actionName: "back" },
    });
  });
  expect(find("Slide 2 of 7")).toBeDefined();
  await next();
  await next();
  await next();
  expect(find("What you had this week")).toBeDefined();
  expect(JSON.stringify(tree.toJSON())).toContain("Eggs");
  // With no real favorite, the small label says "This week", not "Favorites".
  expect(JSON.stringify(tree.toJSON())).toContain("This week");
  expect(JSON.stringify(tree.toJSON())).not.toContain('"Favorites"');
  await next();
  expect(find("Fruit, unknown")).toBeDefined();
  expect(find("Vegetables, unknown")).toBeDefined();
  await next();
  expect(find("Share image")).toBeDefined();
  expect(find("Plan next week")).toBeDefined();
  // Plan next week is the summary's main action, a full-width button.
  const plan_style = find("Plan next week").props.style as (state: { pressed: boolean }) => unknown;
  expect(JSON.stringify(plan_style({ pressed: false }))).toContain('"alignSelf":"stretch"');
  expect(find(label).props.accessibilityHint).toBe("Already watched");
  await act(async () => {
    clock.now = new Date(2026, 11, 21, 0);
    update.update(createElement(HomeScreen));
  });
  expect(find(label)).toBeUndefined();
  expect(tree.root.findAll((node) => node.type === "Modal")).toHaveLength(0);
  await act(async () => tree.unmount());
  clock.now = previous;
  ctx.app.user = null;
  ctx.app.log = undefined;
});

it("no longer has the Explore the collection card or its photo collage", async () => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(HomeScreen));
  });
  const headers = tree.root.findAll((i) => i.type === "Text" && i.props.accessibilityRole === "header").map((h) => text_of(h));
  expect(headers).not.toContain("Explore the collection");
  expect(JSON.stringify(tree.toJSON())).not.toContain("Explore the collection");
  tree.unmount();
});

it("each See all opens its row afresh, even the same row twice, so earlier Explore filters never carry over", async () => {
  mocks.navigate.mockClear();
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(HomeScreen));
  });
  const see_all = tree.root.findAll((i) => i.type === "Pressable" && String(i.props.accessibilityLabel).startsWith("See all "));
  expect(see_all.length).toBeGreaterThan(1);
  for (const link of [see_all[0], see_all[0], see_all[1]]) {
    await act(async () => (link.props.onPress as () => void)());
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  const calls = mocks.navigate.mock.calls.map(([to]) => to as { pathname: string; params: { shelf: string; open: string } });
  expect(calls.map((c) => c.pathname)).toEqual(["/explore", "/explore", "/explore"]);
  expect(calls[0].params.shelf).toBe(calls[1].params.shelf);
  expect(calls[2].params.shelf).not.toBe(calls[0].params.shelf);
  expect(new Set(calls.map((c) => c.params.open)).size).toBe(3);
  tree.unmount();
});

it("reads the greeting and question as one heading with a first name, with no email fallback", async () => {
  let tree!: Rendered;
  ctx.app.user = { displayName: "Ben Major", email: "private@example.com" };
  await act(async () => {
    tree = create(createElement(HomeScreen));
  });
  expect(
    tree.root.findAll(
      (node) => node.props.accessibilityRole === "header" && node.props.accessibilityLabel === "Good afternoon, Ben. What are you having?",
    ),
  ).toHaveLength(1);
  expect(JSON.stringify(tree.toJSON())).not.toContain("private@example.com");
  await act(async () => tree.unmount());
  ctx.app.user = { email: "private@example.com" };
  await act(async () => {
    tree = create(createElement(HomeScreen));
  });
  expect(tree.root.findAll((node) => node.props.accessibilityLabel === "Good afternoon. What are you having?")).toHaveLength(1);
  await act(async () => tree.unmount());
  ctx.app.user = null;
});
