// Home's search bar sits at the top, right under "What are you having?" and above Plan / List / Pantry, and opens
// Explore with the search box ready. The old "Explore the collection" card (a photo collage and the same search bar)
// at the bottom of Home is gone: the photo wall already shows the collection, and the Explore tab opens it.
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
  expect(at("Kitchen shortcuts")).toBeGreaterThan(at(label));
  expect(at("Kitchen shortcuts")).toBeLessThan(at('"PhotoWall"'));
  expect(at("Tonight's pick")).toBeGreaterThan(at(label));

  await act(async () => (search[0].props.onPress as () => void)());
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/explore", params: { search: expect.any(String) } });
  expect(search[0].props.accessibilityHint).toBe("Opens search in Explore");
  tree.unmount();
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

it("has three equal connected shortcut buttons under search and each opens its Kitchen section", async () => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(HomeScreen));
  });
  const labels = ["Meal plan", "Shopping list", "Pantry"];
  for (const [index, label] of labels.entries()) {
    const button = tree.root.findAll((node) => node.type === "Pressable" && node.props.accessibilityLabel === label)[0];
    expect(button.props.accessibilityRole).toBe("button");
    expect(button.props.accessibilityState).toBeUndefined();
    expect((button.props.style as { flex: number }).flex).toBe(1);
    await act(async () => {
      (button.props.onPress as () => void)();
      await new Promise((resolve) => setTimeout(resolve, 140));
    });
    expect(mocks.navigate).toHaveBeenLastCalledWith({
      pathname: "/saved",
      params: expect.objectContaining({ section: ["plan", "list", "pantry"][index] }),
    });
  }
  expect(JSON.stringify(tree.toJSON())).not.toContain("Your kitchen");
  await act(async () => tree.unmount());
});
