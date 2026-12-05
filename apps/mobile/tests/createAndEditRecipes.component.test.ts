/* eslint-disable @typescript-eslint/naming-convention -- test renderer and Expo mocks keep their library names (findAll, fromModule, canGoBack) */
// "Create a recipe" and the recipe editor, as a person uses them (2026-12-05):
// - the exact credit cost is asked about first, nothing is spent before "yes", and a quick double tap creates once;
// - a failed or cancelled creation says no credits were used, and a retry of the same description reuses its key;
// - the created recipe opens in the editor, and edits save to Kitchen as the person's own recipe;
// - a personal copy keeps Relish's recipe unchanged, and a suggestion to Relish is sent separately from saving.
import { createRequire } from "node:module";
import { createElement, type ComponentType, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppProvider } from "../src/AppContext";
import { ApiError } from "../src/api/client";
import collection from "../src/recipes/collection.json";
import { editing_session, start_editing } from "../src/recipes/editorSession";
import type { CreditBalance, Recipe } from "../src/recipes/types";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  findByProps: (p: Record<string, unknown>) => Instance;
  findAll: (test: (n: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const mocks = vi.hoisted(() => ({
  credits: vi.fn(),
  create_recipe: vi.fn(),
  allowance: vi.fn(),
  send_feedback: vi.fn(),
  save_personal: vi.fn(),
  set_current: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  params: {} as Record<string, string>,
}));
vi.mock("../src/AppContext", async () => {
  const { createContext: create_context, useContext } = await import("react");
  const Context = create_context<unknown>(null);
  return { AppProvider: Context.Provider, useApp: () => useContext(Context) };
});
const TestProvider = AppProvider as unknown as ComponentType<{ value: unknown; children?: ReactNode }>;
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ localUri: "file:///cover.jpg", downloadAsync: async () => {} }) } }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("expo-router", () => ({
  router: { push: mocks.push, replace: mocks.replace, back: mocks.back, canGoBack: () => true },
  useLocalSearchParams: () => mocks.params,
}));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  TextInput: "TextInput",
  KeyboardAvoidingView: "KeyboardAvoidingView",
  ActivityIndicator: "Spinner",
  Platform: { OS: "android" },
  StyleSheet: { create: (v: unknown) => v },
}));
vi.mock("../src/settings/SettingsUI", () => ({
  SettingsScreen: ({ children }: { children: ReactNode }) => createElement("SettingsScreen", null, children),
}));
vi.mock("../src/ui/theme", () => ({
  Button: (props: Record<string, unknown>) => createElement("Button", props),
  Chip: (props: Record<string, unknown>) => createElement("Chip", props),
  Notice: ({ children }: { children: ReactNode }) => createElement("Notice", null, children),
  useTheme: () => ({ type: {}, colors: new Proxy({}, { get: () => "#000" }) }),
  useThemedStyles: (f: (c: object) => unknown) => f(new Proxy({}, { get: () => "#000" })),
}));
vi.mock("../src/saved/savedCover", () => ({ saved_as_current: async (item: unknown) => ({ status: "ready", from: item }) }));
const { default: CreateRecipeScreen } = await import("../src/app/create");
const { default: EditRecipeScreen } = await import("../src/app/edit-recipe");

const CREDITS: CreditBalance = {
  premium: true,
  allowance: 20,
  used: 4,
  balance: 16,
  renews_at: "2027-01-01T00:00:00.000Z",
  costs: { meal: 2, cocktail: 2 },
};
const tikka = (collection as unknown as Record<string, Recipe>)["chicken-tikka-masala"];
const MADE: Recipe = {
  title: "Smoky Pineapple Mezcal Sour",
  description: "Mezcal and pineapple.",
  servings: 1,
  prep_minutes: 5,
  cook_minutes: 0,
  ingredients: [
    { amount: "2", unit: "oz", item: "mezcal" },
    { amount: "1", unit: "oz", item: "pineapple juice" },
  ],
  steps: ["Shake with ice.", "Strain."],
  allergens: [],
  cocktail: { glass: "rocks", garnish: "pineapple wedge", alcoholic: true, non_alcoholic_version: null },
  note: "",
};

let tree: Rendered | undefined;
const value = () => ({
  api: { credits: mocks.credits, create_recipe: mocks.create_recipe, allowance: mocks.allowance, send_feedback: mocks.send_feedback },
  saved: { save_personal: mocks.save_personal },
  set_current: mocks.set_current,
});
async function render(Screen: ComponentType) {
  await act(async () => {
    tree = create(createElement(TestProvider, { value: value() }, createElement(Screen)));
  });
}
const text = () => JSON.stringify(tree!.toJSON());
const by_label = (label: string) => tree!.root.findAll((n) => n.props.label === label)[0];
async function press(label: string) {
  await act(async () => {
    await (by_label(label).props.onPress as () => unknown)();
  });
}
async function type_into(accessibility_label: string, value: string) {
  const input = tree!.root.findAll((n) => n.type === "TextInput" && n.props.accessibilityLabel === accessibility_label)[0];
  await act(async () => (input.props.onChangeText as (v: string) => void)(value));
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.params = {};
  mocks.credits.mockResolvedValue(CREDITS);
  mocks.allowance.mockResolvedValue({ premium: true, free_photos_left: null, free_photos_total: 3 });
  mocks.save_personal.mockImplementation(async (input: Record<string, unknown>) => ({ id: "s1", ...input }));
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
});

it("starts from the Explore search, asks with the exact cost, and creates only after yes", async () => {
  mocks.params = { kind: "cocktail", describe: "smoky mezcal sour with pineapple" };
  mocks.create_recipe.mockResolvedValue({ recipe: MADE, credits: { ...CREDITS, used: 6, balance: 14 } });
  await render(CreateRecipeScreen);
  expect(text()).toContain("16 of 20 AI credits left");
  await press("Create this cocktail");
  expect(mocks.create_recipe).not.toHaveBeenCalled();
  expect(text()).toContain("Creating this cocktail uses 2 AI credits. Create it?");
  await press("Create cocktail");
  expect(mocks.create_recipe).toHaveBeenCalledTimes(1);
  const [input] = mocks.create_recipe.mock.calls[0] as [{ kind: string; description: string; request_key: string }];
  expect(input).toMatchObject({ kind: "cocktail", description: "smoky mezcal sour with pineapple" });
  expect(input.request_key).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  expect(mocks.replace).toHaveBeenCalledWith("/edit-recipe");
  expect(editing_session()).toMatchObject({ mode: "created", kind: "cocktail", original: MADE, ai: true });
});

it("says why it can't create when the balance is too low, without calling the AI", async () => {
  mocks.credits.mockResolvedValue({ ...CREDITS, balance: 1, used: 19 });
  await render(CreateRecipeScreen);
  await type_into("Describe the meal", "a weeknight chickpea curry");
  await press("Create this meal");
  expect(text()).toContain("This needs 2 AI credits and you have 1. Credits renew January 1.");
  expect(mocks.create_recipe).not.toHaveBeenCalled();
});

it("offers to check the balance again when it can't be read", async () => {
  mocks.credits.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(CREDITS);
  await render(CreateRecipeScreen);
  expect(text()).toContain("Your AI credit balance couldn't be checked.");
  await press("Check AI credits again");
  expect(text()).toContain("16 of 20 AI credits left");
});

it("creates once however fast Create is tapped", async () => {
  let finish: (v: unknown) => void = () => {};
  mocks.create_recipe.mockReturnValue(new Promise((r) => (finish = r)));
  await render(CreateRecipeScreen);
  await type_into("Describe the meal", "a weeknight chickpea curry");
  await press("Create this meal");
  const confirm = by_label("Create meal").props.onPress as () => void;
  await act(async () => {
    confirm();
    confirm();
  });
  expect(mocks.create_recipe).toHaveBeenCalledTimes(1);
  await act(async () => finish({ recipe: MADE, credits: null }));
});

it("says no credits were used after a failure, and retries the same description with the same key", async () => {
  mocks.create_recipe.mockRejectedValueOnce(new ApiError("Couldn't get a recipe right now. Please try again.", 502));
  mocks.create_recipe.mockResolvedValueOnce({ recipe: MADE, credits: null });
  await render(CreateRecipeScreen);
  await type_into("Describe the meal", "a weeknight chickpea curry");
  await press("Create this meal");
  await press("Create meal");
  expect(text()).toContain("No AI credits were used. You can try again.");
  await press("Create this meal");
  await press("Create meal");
  const keys = mocks.create_recipe.mock.calls.map((c) => (c[0] as { request_key: string }).request_key);
  expect(keys[0]).toBe(keys[1]);
});

it("uses a new key for a changed description", async () => {
  mocks.create_recipe.mockRejectedValue(new ApiError("Couldn't get a recipe right now.", 502));
  await render(CreateRecipeScreen);
  await type_into("Describe the meal", "a weeknight chickpea curry");
  await press("Create this meal");
  await press("Create meal");
  await type_into("Describe the meal", "a weeknight lentil curry");
  await press("Create this meal");
  await press("Create meal");
  const keys = mocks.create_recipe.mock.calls.map((c) => (c[0] as { request_key: string }).request_key);
  expect(keys[0]).not.toBe(keys[1]);
});

it("cancels a creation in progress, and says no credits were used", async () => {
  mocks.create_recipe.mockImplementation(
    (_input: unknown, { signal }: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new ApiError("Cancelled.", 0, "CANCELLED")))),
  );
  await render(CreateRecipeScreen);
  await type_into("Describe the meal", "a weeknight chickpea curry");
  await press("Create this meal");
  await act(async () => void (by_label("Create meal").props.onPress as () => void)());
  expect(text()).toContain("Creating your recipe…");
  await press("Cancel");
  expect(text()).toContain("Cancelled. No AI credits were used.");
  expect(mocks.replace).not.toHaveBeenCalled();
});

it("saves a reviewed AI recipe with the person's edits to Kitchen, free", async () => {
  start_editing({ mode: "created", kind: "cocktail", original: MADE, ai: true });
  await render(EditRecipeScreen);
  expect(text()).toContain("Editing is free and uses no AI credits.");
  await type_into("Recipe title", "Pineapple Mezcal Sour");
  await type_into("Ingredient 1", "reposado tequila");
  await press("Save to Kitchen");
  expect(mocks.save_personal).toHaveBeenCalledTimes(1);
  const saved = mocks.save_personal.mock.calls[0][0] as { recipe: Recipe; personal: object; ai: boolean; id: unknown };
  expect(saved.recipe.title).toBe("Pineapple Mezcal Sour");
  expect(saved.recipe.ingredients[0].item).toBe("reposado tequila");
  expect(saved.personal).toEqual({ origin: "created", edited: true });
  expect(saved.ai).toBe(true);
  expect(saved.id).toBeNull();
  expect(mocks.create_recipe).not.toHaveBeenCalled();
  expect(mocks.replace).toHaveBeenCalledWith("/recipe");
});

it("lists what's missing before saving and keeps the form", async () => {
  start_editing({ mode: "created", kind: "meal", original: { ...tikka, title: "My curry" } });
  await render(EditRecipeScreen);
  await type_into("Recipe title", "");
  await press("Save to Kitchen");
  expect(text()).toContain("Give the recipe a title.");
  expect(mocks.save_personal).not.toHaveBeenCalled();
});

it("makes a personal copy with another protein, leaving Relish's recipe as it is", async () => {
  start_editing({ mode: "copy", kind: "meal", original: tikka, bundled_id: "chicken-tikka-masala" });
  await render(EditRecipeScreen);
  expect(text()).toContain("Relish's recipe stays as it is");
  const chicken = tikka.ingredients.findIndex((i) => /chicken thighs/.test(i.item));
  await type_into(`Ingredient ${chicken + 1}`, "paneer, cubed");
  await press("Save my copy");
  const saved = mocks.save_personal.mock.calls[0][0] as { recipe: Recipe; personal: object; bundled_id: string };
  expect(saved.recipe.title).toBe("My Chicken Tikka Masala");
  expect(saved.personal).toEqual({ origin: "copy", source_title: "Chicken Tikka Masala", edited: true });
  expect(saved.bundled_id).toBe("chicken-tikka-masala");
  expect(tikka.ingredients[chicken].item).toMatch(/chicken thighs/);
});

it("won't save a copy under a Relish recipe's own name", async () => {
  start_editing({ mode: "copy", kind: "meal", original: tikka });
  await render(EditRecipeScreen);
  await type_into("Recipe title", "Chicken Tikka Masala");
  await press("Save my copy");
  expect(text()).toContain("That's the name of a Relish recipe.");
  expect(mocks.save_personal).not.toHaveBeenCalled();
});

it("sends a suggestion to Relish separately from saving the copy", async () => {
  mocks.send_feedback.mockResolvedValue("fb1");
  start_editing({ mode: "copy", kind: "meal", original: tikka });
  await render(EditRecipeScreen);
  await type_into(`Ingredient 1`, "2 lb paneer");
  await press("Send suggestion to Relish");
  expect(text()).toContain("Say what you'd change in Relish's recipe.");
  await type_into("Your suggestion for Relish's recipe", "Offer a paneer option.");
  await press("Send suggestion to Relish");
  expect(mocks.send_feedback).toHaveBeenCalledTimes(1);
  const sent = mocks.send_feedback.mock.calls[0][0] as { report: string; title: string; description: string };
  expect(sent.report).toBe("suggestion");
  expect(sent.title).toBe("Recipe suggestion: Chicken Tikka Masala");
  expect(sent.description).toContain("Note: Offer a paneer option.");
  expect(sent.description).toContain("Ingredients added or changed to:");
  expect(text()).toContain("The Relish team will review your suggestion.");
  expect(mocks.save_personal).not.toHaveBeenCalled();
});

it("edits one of the person's own recipes in place", async () => {
  start_editing({
    mode: "edit",
    kind: "meal",
    original: { ...tikka, title: "My Chicken Tikka Masala" },
    saved_id: "s9",
    personal: { origin: "copy", source_title: "Chicken Tikka Masala", edited: true },
  });
  await render(EditRecipeScreen);
  await press("Save changes");
  const saved = mocks.save_personal.mock.calls[0][0] as { id: string; personal: object };
  expect(saved.id).toBe("s9");
  expect(saved.personal).toEqual({ origin: "copy", source_title: "Chicken Tikka Masala", edited: true });
});
