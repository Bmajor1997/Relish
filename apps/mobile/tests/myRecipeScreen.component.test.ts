// "Add your recipe": typing one in (free), reading one from a recipe card (Premium), saving it to My Recipes, and
// changing or deleting one already there.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Recipe, SavedRecipe } from "../src/recipes/types";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  findAllByProps: (p: Record<string, unknown>) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  navigate: vi.fn(),
  save_own: vi.fn(),
  find: vi.fn(),
  remove: vi.fn(),
  recipe_card: vi.fn(),
  set_current: vi.fn(),
  premium: true as boolean,
}));
vi.mock("expo-router", () => ({
  router: { push: mocks.push, replace: mocks.replace, back: mocks.back, navigate: mocks.navigate },
  useLocalSearchParams: () => mocks.params,
  Stack: { Screen: () => null },
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  TextInput: "TextInput",
  Image: "Image",
  ScrollView: "ScrollView",
  ActivityIndicator: "Spinner",
  StyleSheet: { create: (v: unknown) => v },
}));
vi.mock("../src/ui/theme", async () => {
  const { createElement: h } = await import("react");
  return {
    useTheme: () => ({ colors: {}, type: {} }),
    useThemedStyles: (f: (c: object) => unknown) => f({}),
    Button: (props: { label: string }) => h("Button", props),
    Notice: (props: { children: string }) => h("Notice", null, props.children),
    Chip: (props: { label: string }) => h("Chip", props),
  };
});
vi.mock("../src/camera/CameraSheet", async () => {
  const { createElement: h } = await import("react");
  return { CameraSheet: (props: Record<string, unknown>) => h("CameraSheet", { ...props, testID: "camera" }) };
});
vi.mock("../src/photos/prepare", () => ({
  prepare_photo: async () => ({ dataUrl: "data:image/jpeg;base64,AAAA", fileUri: "file:///small.jpg" }),
}));
vi.mock("../src/paywall/usePremium", () => ({
  usePremium: () => ({
    premium: mocks.premium,
    require_premium: async (reason: string) => {
      if (mocks.premium) return true;
      mocks.push({ pathname: "/upgrade", params: { reason } });
      return false;
    },
  }),
}));
vi.mock("../src/saved/savedCover", () => ({ saved_as_current: async (item: SavedRecipe) => ({ status: "ready", savedId: item.id }) }));
// The same objects every render, as the app's context gives them.
const app = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("../src/AppContext", () => ({ useApp: () => app.value }));
app.value = {
  api: { recipe_card: mocks.recipe_card },
  saved: { save_own: mocks.save_own, find: mocks.find, remove: mocks.remove },
  saved_sync: null,
  set_current: mocks.set_current,
};
const { default: MyRecipeScreen } = await import("../src/app/my-recipe");

let tree: Rendered;
const shown = () => JSON.stringify(tree.toJSON());
const input = (label: string) => tree.root.findAllByProps({ accessibilityLabel: label }).find((n) => n.type === "TextInput")!;
const type_in = async (label: string, text: string) =>
  act(async () => {
    (input(label).props.onChangeText as (t: string) => void)(text);
  });
const press = async (label: string) => {
  const target = tree.root.findAllByProps({ label })[0] ?? tree.root.findAllByProps({ accessibilityLabel: label })[0];
  if (!target) throw new Error(`No ${label} in ${shown()}`);
  await act(async () => {
    await (target.props.onPress as () => Promise<void> | void)();
  });
};
const render = async () =>
  act(async () => {
    tree = create(createElement(MyRecipeScreen));
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.params = {};
  mocks.premium = true;
  mocks.save_own.mockImplementation(async (kind: string, recipe: Recipe) => ({ id: "own1", kind, recipe, mine: true }));
});

it("says what's missing, then saves a typed recipe to My Recipes and opens it", async () => {
  await render();
  await press("Save to My Recipes");
  expect(shown()).toContain("Add a name, at least one ingredient and at least one step.");
  expect(mocks.save_own).not.toHaveBeenCalled();

  await type_in("Name", "Nana's Stew");
  await type_in("Ingredients", "2 lb beef chuck\n1 cup milk");
  await type_in("Steps", "Brown the beef.\nSimmer for 2 hours.");
  await type_in("Serves", "6x");
  await press("Save to My Recipes");
  const [kind, recipe, options] = mocks.save_own.mock.calls[0] as [string, Recipe, object];
  expect(kind).toBe("meal");
  expect(recipe.title).toBe("Nana's Stew");
  expect(recipe.servings).toBe(6);
  expect(recipe.ingredients[0]).toEqual({ amount: "2", unit: "lb", item: "beef chuck" });
  expect(recipe.allergens).toEqual(["milk"]);
  expect(options).toEqual({});
  expect(mocks.set_current).toHaveBeenCalledWith({ status: "ready", savedId: "own1" });
  expect(mocks.replace).toHaveBeenCalledWith("/recipe");
});

it("shows a save problem, such as a name already in Saved, beside the button", async () => {
  mocks.save_own.mockRejectedValue(new Error('You already have a recipe called "Paella" in Saved. Give this one a different name.'));
  await render();
  await type_in("Name", "Paella");
  await type_in("Ingredients", "rice");
  await type_in("Steps", "Cook.");
  await press("Save to My Recipes");
  expect(shown()).toContain("Give this one a different name.");
  expect(mocks.replace).not.toHaveBeenCalled();
});

it("reads a recipe card into the form for Premium, and sends a free account to the paywall", async () => {
  mocks.recipe_card.mockResolvedValue({
    kind: "recipe",
    dish_kind: "cocktail",
    recipe: {
      title: "Grandpa's Old Fashioned",
      description: "",
      servings: 1,
      prep_minutes: 5,
      cook_minutes: 0,
      ingredients: [{ amount: "2", unit: "oz", item: "bourbon" }],
      steps: ["Stir with ice."],
      allergens: [],
      cocktail: { glass: "Rocks glass", garnish: "", alcoholic: true, non_alcoholic_version: null },
      note: "",
    },
  });
  await render();
  await press("Read a recipe card");
  const sheet = () => tree.root.findAllByProps({ testID: "camera" })[0];
  expect(sheet().props.visible).toBe(true);
  await act(async () => {
    const send = sheet().props.onPhoto as (p: object) => void;
    // A second tap while the first is being read sends nothing.
    send({ uri: "file:///card.jpg", width: 3000, height: 4000 });
    send({ uri: "file:///card.jpg", width: 3000, height: 4000 });
  });
  expect(mocks.recipe_card).toHaveBeenCalledWith("data:image/jpeg;base64,AAAA");
  expect(mocks.recipe_card).toHaveBeenCalledTimes(1);
  expect(input("Name").props.value).toBe("Grandpa's Old Fashioned");
  expect(input("Ingredients").props.value).toBe("2 oz bourbon");
  expect(shown()).toContain("Check it against your recipe");
  expect(tree.root.findAllByProps({ label: "Drink" })[0].props.selected).toBe(true);

  // A photo with no recipe closes the camera and says why under the button, where it can be read.
  mocks.recipe_card.mockResolvedValue({ kind: "not_recipe", reason: "not_recipe" });
  await press("Read a recipe card");
  await act(async () => (sheet().props.onPhoto as (p: object) => void)({ uri: "file:///cat.jpg", width: 10, height: 10 }));
  expect(sheet().props.visible).toBe(false);
  expect(shown()).toContain("doesn't look like a recipe");
  expect(input("Name").props.value).toBe("Grandpa's Old Fashioned");

  await act(async () => tree.unmount());
  mocks.premium = false;
  mocks.recipe_card.mockClear();
  await render();
  expect(tree.root.findAllByProps({ label: "Read a recipe card (Premium)" }).length).toBeGreaterThan(0);
  await press("Read a recipe card (Premium)");
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "recipe_card" } });
  expect(mocks.recipe_card).not.toHaveBeenCalled();
});

it("changes an own recipe in place, and deletes it only after asking", async () => {
  mocks.params = { id: "own1" };
  mocks.find.mockResolvedValue({
    id: "own1",
    kind: "meal",
    mine: true,
    photo_uri: "file:///kept/own1.jpg",
    recipe: {
      title: "Nana's Stew",
      description: "",
      servings: 6,
      prep_minutes: 0,
      cook_minutes: 0,
      ingredients: [{ amount: "2", unit: "lb", item: "beef chuck" }],
      steps: ["Simmer."],
      allergens: [],
      cocktail: null,
      note: "",
    },
  });
  await render();
  expect(input("Name").props.value).toBe("Nana's Stew");
  expect(shown()).not.toContain("Read a recipe card");
  await type_in("Name", "Nana's Beef Stew");
  await press("Save changes");
  expect(mocks.save_own.mock.calls[0][1].title).toBe("Nana's Beef Stew");
  expect(mocks.save_own.mock.calls[0][2]).toEqual({ id: "own1" });
  expect(mocks.back).toHaveBeenCalled();

  await press("Delete recipe");
  expect(shown()).toContain("This can't be undone.");
  expect(mocks.remove).not.toHaveBeenCalled();
  await press("Yes, delete it");
  expect(mocks.remove).toHaveBeenCalledWith("own1");
  expect(mocks.navigate).toHaveBeenCalledWith({ pathname: "/saved", params: { section: "saved", at: expect.any(String) } });
});
