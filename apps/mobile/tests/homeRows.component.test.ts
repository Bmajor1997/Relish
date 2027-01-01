// Home's order: greeting and question, search, the photo wall, Tonight's pick, "For you",
// Recently viewed and Saved (only when they have something), then two general rows. Row cards show at most one badge,
// and the drinks in "For you" that come from Alcohol-free drinks open as their alcohol-free version.
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import { expect, it, vi } from "vitest";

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
    saved: { list: async () => [] },
    set_current: vi.fn(),
    recipe_requests: { capture: () => () => true, invalidate: () => undefined },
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
const headers = (tree: Rendered) =>
  tree.root.findAll((i) => i.type === "Text" && i.props.accessibilityRole === "header").map((h) => text_of(h));

it("shows its sections in order, For you before the two general rows, with no empty Recently viewed or Saved", async () => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(HomeScreen));
  });
  const shown = JSON.stringify(tree.toJSON());
  const at = (s: string) => shown.indexOf(s);
  for (const [a, b] of [
    ["What are you having", "Search recipes"],
    ["Search recipes", '"PhotoWall"'],
    ['"PhotoWall"', "Tonight's pick"],
    ["Tonight's pick", '"For you"'],
    ['"For you"', '"30 minutes or less"'],
    ['"30 minutes or less"', '"Classic drinks"'],
  ])
    expect(at(a), `${a} before ${b}`).toBeLessThan(at(b));
  expect(at('"For you"')).toBeGreaterThan(-1);
  const h = headers(tree);
  expect(h).not.toContain("Recently viewed");
  expect(h).not.toContain("Saved");
  // Six rows became two (plus For you): no old row names.
  for (const old of ["Mocktail hour", "Plant-packed meals", "Weekend projects", "Brunch"]) expect(h).not.toContain(old);
  // See all only on the general rows.
  const see_all = tree.root.findAll((i) => i.type === "Pressable" && String(i.props.accessibilityLabel).startsWith("See all "));
  expect(see_all.map((s) => s.props.accessibilityLabel)).toEqual(["See all 30 minutes or less", "See all classic drinks"]);
  tree.unmount();
});

it("gives every card's title, and each Recently viewed name, two lines, never a one-line cut (E2)", async () => {
  ctx.app.recent = { list: async () => [{ type: "bundled", id: "harissa-salmon-with-cucumber-yogurt" }] } as never;
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(HomeScreen));
  });
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  const cards = tree.root.findAll((i) => i.props.testID === "photo-card");
  expect(cards.length).toBeGreaterThan(3);
  for (const card of cards) {
    const title = card.findAll((i) => i.type === "Text" && typeof i.props.numberOfLines === "number")[0];
    expect(title.props.numberOfLines).toBe(2);
  }
  const recent = tree.root.findAll(
    (i) => i.type === "Text" && text_of(i) === "Harissa Salmon with Cucumber Yogurt" && typeof i.props.numberOfLines === "number",
  );
  expect(recent.length).toBeGreaterThan(0);
  for (const name of recent) expect(name.props.numberOfLines).toBe(2);
  tree.unmount();
  ctx.app.recent = { list: async () => [] };
});

it("shows at most one badge on a row card, and opens For you's drinks alcohol-free", async () => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(HomeScreen));
  });
  for (const group of tree.root.findAll((i) => i.props.testID === "card-badges"))
    expect(group.findAll((i) => i.type === "Text").length).toBeLessThanOrEqual(1);
  const row = tree.root.findAll((i) => i.props.testID === "home-row-for-you")[0];
  expect(row).toBeDefined();
  const drink = row.findAll((i) => i.type === "Pressable" && /alcohol-free/i.test(String(i.props.accessibilityLabel)))[0];
  expect(drink).toBeDefined();
  await act(async () => {
    await (drink.props.onPress as () => Promise<void> | void)();
    await new Promise((r) => setTimeout(r, 20));
  });
  const calls = (ctx.app.set_current as unknown as { mock: { calls: unknown[][] } }).mock.calls;
  const ready = calls.map((c) => c[0] as { status?: string }).filter((c) => c?.status === "ready");
  expect(ready.at(-1)).toMatchObject({ diet: "non-alcoholic" });
  tree.unmount();
});

it("starts Tonight's pick from the pantry, and waits for the pantry instead of changing the card", async () => {
  // Tuesday 1 December 2026, a night for an everyday drink.
  let read: (items: { name: string }[]) => void = () => undefined;
  Object.assign(ctx.app, { pantry: { list: () => new Promise((resolve) => (read = resolve)) } });
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(HomeScreen));
  });
  expect(headers(tree)).not.toContain("Tonight's pick");
  await act(async () => read([{ name: "Eggs" }, { name: "Orange juice" }]));
  expect(headers(tree)).toContain("Tonight's pick");
  expect(text_of(tree.root)).toContain("with orange juice");
  expect(text_of(tree.root)).toContain("In your pantry: Orange juice");
  tree.unmount();
  // A pantry that can't be read leaves the usual pick.
  Object.assign(ctx.app, { pantry: { list: () => Promise.reject(new Error("locked")) } });
  await act(async () => {
    tree = create(createElement(HomeScreen));
  });
  expect(headers(tree)).toContain("Tonight's pick");
  expect(text_of(tree.root)).not.toContain("In your pantry");
  tree.unmount();
  Object.assign(ctx.app, { pantry: undefined });
});
