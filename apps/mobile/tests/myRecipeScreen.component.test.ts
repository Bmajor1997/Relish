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
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (match: (node: Instance) => boolean) => Instance[];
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
  photos_left: null as number | null | undefined,
  refresh_allowance: vi.fn(),
  list: vi.fn(),
  allowance: vi.fn(),
}));
vi.mock("expo-router", () => ({
  useFocusEffect: () => undefined,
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
    fonts: {},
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
  usePremium: () => ({ premium: mocks.premium, check: async () => mocks.premium }),
}));
vi.mock("../src/camera/CameraProvider", () => ({
  useCamera: () => ({ photosLeft: mocks.photos_left, refresh_allowance: mocks.refresh_allowance }),
}));
vi.mock("../src/saved/savedCover", () => ({ saved_as_current: async (item: SavedRecipe) => ({ status: "ready", savedId: item.id }) }));
// The same objects every render, as the app's context gives them.
const app = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("../src/AppContext", () => ({ useApp: () => app.value }));
app.value = {
  api: { recipe_card: mocks.recipe_card, allowance: mocks.allowance },
  saved: { save_own: mocks.save_own, find: mocks.find, remove: mocks.remove, list: mocks.list },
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
  const target =
    tree.root.findAllByProps({ label })[0] ??
    tree.root.findAllByProps({ title: label })[0] ??
    tree.root.findAllByProps({ accessibilityLabel: label })[0] ??
    tree.root.findAllByProps({ accessibilityLabel: `${label}, tab, ${["Meal", "Has alcohol"].includes(label) ? 1 : 2} of 2` })[0];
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
  mocks.photos_left = null;
  mocks.list.mockResolvedValue([]);
  mocks.allowance.mockImplementation(async () => ({ premium: mocks.premium, free_photos_left: 3, free_photos_total: 3 }));
  mocks.save_own.mockImplementation(async (kind: string, recipe: Recipe) => ({ id: "own1", kind, recipe, mine: true }));
});

it("says what's missing, then saves a typed recipe to My Recipes and opens it", async () => {
  await render();
  const engraved = () =>
    tree.root.findAllByProps({ testID: "own-recipe-cover-name" }).map((node) => String(node.props.children).replace(/\n/g, " "));
  expect(engraved()).toEqual(["My Recipe"]);
  await press("Save to My Recipes");
  expect(shown()).toContain("Add a name, at least one ingredient and at least one step.");
  expect(mocks.save_own).not.toHaveBeenCalled();

  await type_in("Name", "Test Hake Stew");
  expect(engraved()).toEqual(["Test Hake Stew"]);
  await type_in("Name", "Nana's Stew");
  expect(engraved()).toEqual(["Nana's Stew"]);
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
  expect(shown()).not.toContain("free scans");
  expect(input("Name").props.value).toBe("Grandpa's Old Fashioned");
  expect(input("Ingredients").props.value).toBe("2 oz bourbon");
  expect(shown()).toContain("Check it against your recipe");
  expect(
    (tree.root.findAllByProps({ accessibilityLabel: "Drink, tab, 2 of 2" })[0].props.accessibilityState as { selected: boolean }).selected,
  ).toBe(true);

  // A photo with no recipe closes the camera and says why under the button, where it can be read.
  mocks.recipe_card.mockResolvedValue({ kind: "not_recipe", reason: "not_recipe" });
  await press("Read a recipe card");
  await act(async () => (sheet().props.onPhoto as (p: object) => void)({ uri: "file:///cat.jpg", width: 10, height: 10 }));
  expect(sheet().props.visible).toBe(false);
  expect(shown()).toContain("doesn't look like a recipe");
  expect(input("Name").props.value).toBe("Grandpa's Old Fashioned");

  await act(async () => tree.unmount());
});

it("on the free plan, reads a card with a free scan and says how many are left, then sends to Premium when none are", async () => {
  mocks.premium = false;
  mocks.photos_left = 2;
  mocks.recipe_card.mockResolvedValue({ kind: "not_recipe", reason: "not_recipe", free_photos_left: 2 });
  await render();
  expect(shown()).toContain("Uses 1 free scan (2 left)");
  await press("Read a recipe card");
  const sheet = () => tree.root.findAllByProps({ testID: "camera" })[0];
  expect(sheet().props.visible).toBe(true);
  await act(async () => (sheet().props.onPhoto as (p: object) => void)({ uri: "file:///c.jpg", width: 10, height: 10 }));
  expect(mocks.refresh_allowance).toHaveBeenCalled();

  await act(async () => tree.unmount());
  mocks.photos_left = 0;
  await render();
  expect(shown()).toContain("Free scans used: unlimited with Premium");
  await press("Read a recipe card");
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "photos" } });
  expect(tree.root.findAllByProps({ testID: "camera" })[0].props.visible).toBe(false);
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
  expect(tree.root.findAllByProps({ accessibilityLabel: "Photo of Nana's Stew" })[0].props.source).toEqual({
    uri: "file:///kept/own1.jpg",
  });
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

it("shows the journal in the form when the recipe's photo is gone from the phone, without dropping the photo on save", async () => {
  mocks.params = { id: "own1" };
  mocks.find.mockResolvedValue({
    id: "own1",
    kind: "meal",
    mine: true,
    photo_uri: "file:///kept/gone.jpg",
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
  const engraved = () =>
    tree.root.findAllByProps({ testID: "own-recipe-cover-name" }).map((node) => String(node.props.children).replace(/\n/g, " "));
  const photo = () => tree.root.findAllByProps({ accessibilityLabel: "Photo of Nana's Stew" });
  expect(engraved()).toEqual([]);
  await act(async () => (photo()[0].props.onError as () => void)());
  expect(engraved()).toEqual(["Nana's Stew"]);
  expect(photo()).toHaveLength(0);
  await press("Save changes");
  expect(mocks.save_own.mock.calls[0][2]).toEqual({ id: "own1" });
});

it("lets a free account add 3 of its own recipes: at the limit it says so, and saving opens Premium with the form kept", async () => {
  mocks.premium = false;
  mocks.photos_left = 3;
  const own = (title: string) => ({ id: title, kind: "meal", mine: true, recipe: { title } });
  mocks.list.mockResolvedValue([own("A"), own("B"), own("C")]);
  const { OwnRecipeLimitError } = await import("../src/saved/savedRecipes");
  mocks.save_own.mockRejectedValue(new OwnRecipeLimitError(3));
  await render();
  expect(shown()).toContain("Free accounts can add 3 of their own recipes, and you've added 3.");
  await type_in("Name", "Four");
  await type_in("Ingredients", "rice");
  await type_in("Steps", "Cook.");
  await press("Save to My Recipes");
  expect(mocks.save_own.mock.calls[0][2]).toEqual({ limit: 3 });
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "own_recipes" } });
  expect(input("Name").props.value).toBe("Four");

  // Upgraded on the paywall: the server says Premium, so the same form saves with no limit.
  mocks.allowance.mockResolvedValue({ premium: true, free_photos_left: null, free_photos_total: 3 });
  mocks.save_own.mockImplementation(async (kind: string, recipe: Recipe) => ({ id: "own4", kind, recipe, mine: true }));
  await press("Save to My Recipes");
  expect(mocks.save_own.mock.calls[1][2]).toEqual({});
  expect(mocks.replace).toHaveBeenCalledWith("/recipe");
});

it("shows allergens the ingredients name as ticked, and saves one the cook ticks", async () => {
  await render();
  await type_in("Name", "Zander stew");
  await type_in("Ingredients", "1 lb zander\n1 cup milk");
  await type_in("Steps", "Simmer.");
  const chip = (label: string) => tree.root.findAllByProps({ label })[0];
  expect(chip("Milk (in ingredients)").props.selected).toBe(true);
  expect(chip("Fish").props.selected).toBe(false);
  await press("Fish");
  expect(chip("Fish").props.selected).toBe(true);
  await press("Save to My Recipes");
  expect((mocks.save_own.mock.calls[0][1] as Recipe).allergens).toEqual(["milk", "fish"]);
});

it("does nothing when the form is closed while its save is still waiting for the plan", async () => {
  mocks.premium = false;
  const own = (title: string) => ({ id: title, kind: "meal", mine: true, recipe: { title } });
  mocks.list.mockResolvedValue([own("A"), own("B"), own("C")]);
  let answer: (v: object) => void = () => {};
  mocks.allowance.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  await render();
  await type_in("Name", "Toast");
  await type_in("Ingredients", "bread");
  await type_in("Steps", "Toast it.");
  // Started outside act, so the form can be closed while the save is still waiting.
  const save = tree.root.findAllByProps({ label: "Save to My Recipes" })[0].props.onPress as () => Promise<void>;
  const pending = save();
  await act(async () => tree.unmount());
  await act(async () => answer({ premium: false, free_photos_left: 3, free_photos_total: 3 }));
  await pending;
  expect(mocks.save_own).not.toHaveBeenCalled();
  expect(mocks.set_current).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it("saves straight away on the free plan while under the limit, without waiting for the server", async () => {
  mocks.premium = false;
  mocks.allowance.mockImplementation(() => new Promise(() => {}));
  await render();
  await type_in("Name", "Toast");
  await type_in("Ingredients", "bread");
  await type_in("Steps", "Toast it.");
  await press("Save to My Recipes");
  expect(mocks.allowance).not.toHaveBeenCalled();
  expect(mocks.save_own.mock.calls[0][2]).toEqual({});
  expect(mocks.replace).toHaveBeenCalledWith("/recipe");
});

it("starts a drink at 1 serving with drink examples", async () => {
  await render();
  await press("Drink");
  expect(input("Serves").props.value).toBe("1");
  expect(input("Name").props.placeholder).toContain("Old Fashioned");
  await press("Meal");
  expect(input("Serves").props.value).toBe("4");
});

it("says plainly when the server can't read recipe cards", async () => {
  const { ApiError } = await import("../src/api/client");
  mocks.recipe_card.mockRejectedValue(new ApiError("Not found.", 404));
  await render();
  await press("Read a recipe card");
  const sheet = () => tree.root.findAllByProps({ testID: "camera" })[0];
  await act(async () => (sheet().props.onPhoto as (p: object) => void)({ uri: "file:///c.jpg", width: 10, height: 10 }));
  expect(shown()).toContain("Reading recipe cards isn't available right now.");
  expect(shown()).not.toContain("Not found.");
});

it("lists a drink's usual allergens with an Other box, and saves what is written there", async () => {
  await render();
  await press("Drink");
  // The chips as drawn (the mocked Chip draws a "Chip" element with its label).
  const labels = () => [...shown().matchAll(/"type":"Chip","props":\{[^}]*?"label":"([^"]+)"/g)].map((m) => m[1]);
  expect(labels()).toEqual(expect.arrayContaining(["Milk", "Eggs", "Tree nuts", "Fish", "Other"]));
  expect(labels()).not.toContain("Sesame");
  expect(labels()).not.toContain("Peanuts");
  await type_in("Name", "Pink Sour");
  // An allergen the ingredients name is always listed, even one drinks rarely have.
  await type_in("Ingredients", "2 oz gin\n1 tbsp sesame syrup");
  expect(labels()).toContain("Sesame (in ingredients)");
  await type_in("Steps", "Shake.");
  await press("Other");
  await type_in("Other allergens", "Sulfites, peanut");
  await press("Save to My Recipes");
  expect((mocks.save_own.mock.calls[0][1] as Recipe).allergens).toEqual(["peanuts", "sesame", "sulfites"]);
});

it("puts the journal back when the recipe's own photo is removed, and saves it without the photo", async () => {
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
  const journal = () => tree.root.findAllByProps({ testID: "own-recipe-cover-name" });
  expect(journal()).toHaveLength(0);
  const remove = tree.root.findAll(
    (n) => n.type === "Pressable" && n.findAll((t) => t.type === "Text" && t.props.children === "Remove photo").length > 0,
  )[0];
  await act(async () => (remove.props.onPress as () => void)());
  expect(journal()).toHaveLength(1);
  expect(String(journal()[0].props.children).replace(/\n/g, " ")).toBe("Nana's Stew");
  await press("Save changes");
  expect((mocks.save_own.mock.calls[0] as unknown[])[2]).toEqual({ id: "own1", photo_uri: null });
});
