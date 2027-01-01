import { create_recipe_requests } from "../src/recipes/recipeRequests";
// The recipe screen driven through its real buttons: free and Premium diet versions on a new account, written
// versions used without AI, asking before an AI recipe for a typed name, and Recently viewed.
import { createRequire } from "node:module";
import { createElement, useCallback, useEffect, useState, type ComponentType, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Alert, Share } from "react-native";
import RecipeScreen from "../src/app/recipe";
import { AppProvider, type CurrentRecipe } from "../src/AppContext";
import type { Recipe } from "../src/recipes/types";
import { OnboardingContext } from "../src/onboarding/onboardingContext";
import { DEFAULT_ONBOARDING } from "../src/onboarding/onboarding";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
  findByProps: (props: Record<string, unknown>) => Instance;
  findAllByProps: (props: Record<string, unknown>) => Instance[];
  findAllByType: (type: unknown) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  log: null as unknown,
  kitchen: null as null | { shopping: unknown; plan: unknown },
  change_current: null as null | ((next: CurrentRecipe | null) => void),
  blur: () => {},
  focus: () => {},
  collection: [] as { id: string; name: string; kind: "cocktail" | "meal"; aliases: string[]; source: number }[],
  latest: null as CurrentRecipe | null,
  photo: vi.fn(async (): Promise<string | null> => null),
  recipe: vi.fn(),
  addition: vi.fn(),
  find_bundled_dish: vi.fn(),
  bundled_recipe: vi.fn(),
  bundled_version: vi.fn(),
  allowance: vi.fn(),
  push: vi.fn(),
  back: vi.fn(),
  add_recent: vi.fn(),
  refresh_allowance: vi.fn(),
  cover_path: null as string | null,
  cover_uri: null as string | null,
  restore_cover: vi.fn(async (_id: string, _url: string) => true),
  saved_list: [] as { id: string; kind: string; recipe: Recipe; photo_uri: string | null }[],
  camera: { photosLeft: 3 as number | null | undefined },
  width: 400,
  font_scale: 1,
}));
vi.mock("../src/AppContext", async () => {
  const { createContext: create_context, useContext } = await import("react");
  const Context = create_context<unknown>(null);
  return { AppProvider: Context.Provider, useApp: () => useContext(Context) };
});
const TestProvider = AppProvider as unknown as ComponentType<{ value: unknown; children?: ReactNode }>;
vi.mock("expo-router", () => ({
  useFocusEffect: (fn: () => () => void) =>
    useEffect(() => {
      mocks.focus = fn;
      const cleanup = fn();
      mocks.blur = cleanup;
      return cleanup;
    }, [fn]),
  router: { push: mocks.push, back: mocks.back },
}));
vi.mock("expo-sharing", () => ({ shareAsync: vi.fn() }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("@expo/vector-icons/MaterialCommunityIcons", () => ({ default: "Icon" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Image: "Image",
  TextInput: "TextInput",
  ActivityIndicator: "Spinner",
  Modal: "Modal",
  Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
  // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method names
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
  // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method names
  AccessibilityInfo: { isScreenReaderEnabled: async () => false, sendAccessibilityEvent: vi.fn() },
  Alert: { alert: vi.fn() },
  Share: { share: vi.fn() },
  Platform: { OS: "android" },
  StyleSheet: { create: (value: unknown) => value, absoluteFill: {}, hairlineWidth: 1 },
  useWindowDimensions: () => ({ width: mocks.width, height: 800, fontScale: mocks.font_scale }),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/camera/CameraProvider", () => ({
  useCamera: () => ({ photosLeft: mocks.camera.photosLeft, refresh_allowance: mocks.refresh_allowance, open_camera: vi.fn() }),
}));
vi.mock("../src/onboarding/OnboardingProvider", () => ({ useOnboarding: () => ({ values: { diets: [] } }) }));
vi.mock("../src/settings/PreferencesProvider", () => ({ usePreferences: () => ({ busy: false, error: null, values: {} }) }));
vi.mock("../src/recipes/collectionPhotos", () => ({ COLLECTION: mocks.collection, RETIRED_IDS: {} }));
vi.mock("../src/recipes/bundled", () => ({
  bundled_recipe: (dish: unknown) => mocks.bundled_recipe(dish),
  bundled_version: (id: string, diet: string | null) => mocks.bundled_version(id, diet),
  find_bundled_dish: (kind: string, name: string) => mocks.find_bundled_dish(kind, name),
  bundled_photo_uri: () => mocks.photo(),
}));
vi.mock("../src/recipes/useDishImage", () => ({ useDishImage: () => ({ uri: mocks.cover_uri, path: mocks.cover_path, pending: false }) }));
// Stands in for "Rate this recipe", so tests can check that Related comes after it.
vi.mock("../src/recipes/RateRecipe", async () => {
  const { createElement: h } = await import("react");
  return { RateRecipe: () => h("Text", null, "Rate this recipe") };
});
vi.mock("../src/recipes/ReportRecipe", () => ({ ReportRecipe: () => null }));
vi.mock("../src/tips/TipsProvider", () => ({ useTips: () => ({ is_due: () => false, mark_seen: vi.fn() }) }));
vi.mock("../src/review/useStoreReviewPrompt", () => ({ useStoreReviewPrompt: () => vi.fn() }));

// The bundled Gimlet as it ships (data/recipes/src/cocktails-01.txt), with its written non-alcoholic version.
const GIMLET: Recipe = {
  title: "Gimlet",
  description: "Gin, fresh lime juice and simple syrup, shaken crisp.",
  servings: 1,
  prep_minutes: 3,
  cook_minutes: 0,
  ingredients: [
    { amount: "2", unit: "oz", item: "gin" },
    { amount: "3/4", unit: "oz", item: "fresh lime juice" },
    { amount: "3/4", unit: "oz", item: "simple syrup" },
  ],
  steps: ["Shake everything with ice.", "Strain into a chilled coupe."],
  allergens: [],
  cocktail: {
    glass: "coupe",
    garnish: "lime wheel",
    alcoholic: true,
    non_alcoholic_version: "Shake lime juice, syrup and a few cucumber slices and top with tonic water.",
  },
  note: "",
};
const PASTA: Recipe = {
  title: "Chicken pasta bake",
  description: "Baked pasta.",
  servings: 4,
  prep_minutes: 15,
  cook_minutes: 30,
  ingredients: [
    { amount: "1", unit: "lb", item: "chicken breast" },
    { amount: "12", unit: "oz", item: "penne pasta" },
    { amount: "1", unit: "cup", item: "mozzarella" },
  ],
  steps: ["Bake."],
  allergens: ["milk", "wheat"],
  cocktail: null,
  note: "",
};
const ready = (recipe: Recipe, kind: "meal" | "cocktail", extra: Partial<CurrentRecipe> = {}): CurrentRecipe =>
  ({
    status: "ready",
    recipe,
    kind,
    guesses: [{ name: recipe.title, confidence: "high", image: { status: "unavailable", url: null } }],
    selected: 0,
    image: { status: "unavailable", url: null },
    localPhoto: null,
    savedId: null,
    ...extra,
  }) as CurrentRecipe;

// Saved for the screen: an in-memory list the tests set up and read back.
const fake_saved = {
  list: async () => mocks.saved_list,
  save: async (kind: string, recipe: Recipe, _photo?: string | null, options: { unchecked?: boolean } = {}) => {
    const entry = { id: `s${mocks.saved_list.length + 1}`, kind, recipe, photo_uri: null, unchecked: options.unchecked };
    mocks.saved_list = [entry, ...mocks.saved_list.filter((s) => s.recipe.title !== recipe.title)];
    return entry;
  },
  save_own: async (kind: string, recipe: Recipe, options: { limit?: number } = {}) => {
    if (options.limit !== undefined && mocks.saved_list.filter((s) => (s as { mine?: boolean }).mine).length >= options.limit) {
      const { OwnRecipeLimitError } = await import("../src/saved/savedRecipes");
      throw new OwnRecipeLimitError(options.limit);
    }
    const entry = { id: `own${mocks.saved_list.length + 1}`, kind, recipe, photo_uri: null, mine: true };
    mocks.saved_list = [entry, ...mocks.saved_list];
    return entry;
  },
  remove: async (id: string) => void (mocks.saved_list = mocks.saved_list.filter((s) => s.id !== id)),
  restore_cover: (id: string, image_url: string) => mocks.restore_cover(id, image_url),
};

let tree: Rendered | undefined;
let start: CurrentRecipe;
// The person's "Show calories" setting for the next screen opened (Settings, on by default).
let show_calories = true;
function Harness() {
  const [current, set_current] = useState<CurrentRecipe | null>(start);
  const [recipe_requests] = useState(create_recipe_requests);
  const change_current = useCallback(
    (next: CurrentRecipe | null) => {
      recipe_requests.invalidate();
      set_current(next);
    },
    [recipe_requests],
  );
  useEffect(() => {
    mocks.change_current = change_current;
  }, [change_current]);
  const value = {
    recipe_requests,
    current,
    set_current: change_current,
    api: { recipe: mocks.recipe, recipe_addition: mocks.addition, allowance: mocks.allowance, image_uri: () => null },
    saved: fake_saved,
    ratings: { get: async () => null },
    recent: { add: mocks.add_recent },
    ...(mocks.log ? { log: mocks.log, user: { uid: "u1" } } : {}),
    ...(mocks.kitchen ?? {}),
  };
  useEffect(() => {
    mocks.latest = current;
  }, [current]);
  const settings = { loaded: true, values: { ...DEFAULT_ONBOARDING, done: true, show_calories }, update: () => {} };
  return createElement(
    OnboardingContext.Provider,
    { value: settings },
    createElement(TestProvider, { value }, createElement(RecipeScreen)),
  );
}
const text = () => JSON.stringify(tree!.toJSON());
// A Related card: Home's photo card, which screen readers hear as "Grand Margarita. Drink. 5 min."
const related_card = (name: string) =>
  tree!.root.findAll((i) => i.type === "Pressable" && String(i.props.accessibilityLabel ?? "").startsWith(`${name}. `))[0];
async function open(current: CurrentRecipe) {
  start = current;
  await act(async () => {
    tree = create(createElement(Harness));
  });
}
// The version chips live in the "Make it" row (testID make-it-<version>), and "Show the regular recipe" in the banner
// under the title, in place of the old "Recipe versions" chips and "Back to original recipe" button.
const MAKE_IT: Record<string, string> = {
  vegetarian: "diet-version-vegetarian",
  vegan: "diet-version-vegan",
  "non-alcoholic": "make-it-non-alcoholic",
  "low-carb": "diet-version-low-carb",
  "dairy-free": "diet-version-dairy-free",
  "gluten-free": "diet-version-gluten-free",
  "nut-free": "diet-version-nut-free",
  "Add meat or seafood": "diet-version-non-vegetarian",
  "Add dairy or eggs": "diet-version-non-vegan",
};
function control(label: string) {
  if (MAKE_IT[label]) return tree!.root.findByProps({ testID: MAKE_IT[label] });
  if (label === "Back to original recipe")
    return tree!.root.findAll((i) => i.props.accessibilityLabel === "Show the regular recipe" && typeof i.props.onPress === "function")[0];
  return tree!.root.findByProps({ label });
}
async function open_versions() {
  if (!tree!.root.findAll((i) => i.props.accessibilityLabel === "Close sheet").length)
    await act(async () => {
      (
        tree!.root.findAll((i) => i.props.title === "Diet versions" && typeof i.props.onPress === "function")[0].props.onPress as () => void
      )();
    });
}
async function press(label: string) {
  if (MAKE_IT[label]?.startsWith("diet-version-")) await open_versions();
  await act(async () => {
    await (control(label).props.onPress as () => Promise<void>)();
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.kitchen = null;
  show_calories = true;
  mocks.collection.length = 0;
  mocks.photo.mockResolvedValue(null);
  mocks.width = 400;
  mocks.font_scale = 1;
  mocks.camera.photosLeft = 3;
  mocks.saved_list = [];
  mocks.cover_path = null;
  mocks.cover_uri = null;
  mocks.restore_cover.mockClear();
  mocks.add_recent.mockResolvedValue(undefined);
  mocks.bundled_version.mockReturnValue(null);
  mocks.find_bundled_dish.mockReturnValue(null);
  mocks.bundled_recipe.mockReturnValue(null);
  mocks.allowance.mockResolvedValue({ premium: false, free_photos_left: 3, free_photos_total: 3 });
  mocks.recipe.mockImplementation(async (name: string) => ({
    recipe: { ...PASTA, title: `${name} (from the server)` },
    image: { status: "unavailable", url: null },
  }));
});

describe("Related recipes", () => {
  it("does not open a late result after leaving, or start a second photo load on a double tap", async () => {
    mocks.collection.push(
      { id: "margarita", name: "Classic Margarita", kind: "cocktail", aliases: [], source: 1 },
      { id: "grand-margarita", name: "Grand Margarita", kind: "cocktail", aliases: [], source: 2 },
    );
    let finish!: (uri: string | null) => void;
    mocks.photo.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    mocks.bundled_recipe.mockReturnValue({ ...GIMLET, title: "Grand Margarita" });
    await open(ready({ ...GIMLET, title: "Classic Margarita" }, "cocktail", { picked: true, bundledId: "margarita" }));
    const button = related_card("Grand Margarita");
    await act(async () => {
      (button.props.onPress as () => void)();
      (button.props.onPress as () => void)();
    });
    expect(mocks.photo).toHaveBeenCalledTimes(1);
    await act(async () => {
      mocks.blur();
      finish(null);
    });
    expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.latest).toMatchObject({ bundledId: "margarita" });
  });

  it("puts Related after the ingredients, steps and rating, opens a full recipe and restores the source on return", async () => {
    mocks.collection.push(
      { id: "margarita", name: "Classic Margarita", kind: "cocktail", aliases: [], source: 1 },
      { id: "grand-margarita", name: "Grand Margarita", kind: "cocktail", aliases: [], source: 2 },
    );
    const original = { ...GIMLET, title: "Classic Margarita" };
    const grand = { ...GIMLET, title: "Grand Margarita", ingredients: [{ amount: "1", unit: "oz", item: "Grand Marnier" }] };
    mocks.bundled_recipe.mockReturnValue(grand);
    await open(ready(original, "cocktail", { picked: true, bundledId: "margarita", servings: 3 }));
    await press("More servings");
    const shown = text();
    expect(shown.indexOf('"Ingredients"')).toBeLessThan(shown.indexOf('"Related"'));
    expect(shown.indexOf('"Steps"')).toBeLessThan(shown.indexOf('"Related"'));
    expect(shown.indexOf('"Rate this recipe"')).toBeGreaterThan(-1);
    expect(shown.indexOf('"Rate this recipe"')).toBeLessThan(shown.indexOf('"Related"'));
    // A row to swipe through, left and right.
    // (The "Make it" row near the top is the page's other horizontal row.)
    const make_it = tree!.root.findAll((i) => i.props.testID === "make-it")[0];
    const row = tree!.root
      .findAll((i) => i.type === "ScrollView" && i.props.horizontal === true)
      .filter((r) => !make_it?.findAll((i) => i === r).length);
    expect(row).toHaveLength(1);
    expect(row[0].findAll((i) => i === related_card("Grand Margarita"))).toHaveLength(1);
    expect(related_card("Grand Margarita").props.accessibilityLabel).toMatch(/^Grand Margarita\. Drink\. /);
    expect(shown).not.toContain("Related variations");
    await act(async () => {
      await (related_card("Grand Margarita").props.onPress as () => void)();
    });
    expect(mocks.push).toHaveBeenCalledWith("/recipe");
    expect(mocks.latest).toMatchObject({ status: "ready", bundledId: "grand-margarita", recipe: grand, savedId: null });
    expect(mocks.recipe).not.toHaveBeenCalled();
    expect(text()).toContain("Classic Margarita");
    expect(tree!.root.findAllByProps({ accessibilityLabel: "Serves 4" }).length).toBeGreaterThan(0);
    await act(async () => {
      mocks.blur();
    });
    await act(async () => {
      mocks.focus();
    });
    expect(mocks.latest).toMatchObject({ recipe: original, bundledId: "margarita", servings: 3 });
    expect(tree!.root.findAllByProps({ accessibilityLabel: "Serves 4" }).length).toBeGreaterThan(0);
  });

  it("omits the section and jump link for a recipe with nothing related", async () => {
    await open(ready(GIMLET, "cocktail", { picked: true, bundledId: "gimlet" }));
    expect(text()).not.toContain('"Related"');
    expect(text()).not.toContain("Related,");
  });
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
});

describe("diet versions on a new free account with no photos", () => {
  it("opens low-carb and non-alcoholic without the Premium screen", async () => {
    // No written non-alcoholic version here, so both come from the server, which allows them for free (server.test.js).
    const plain = { ...GIMLET, cocktail: { ...GIMLET.cocktail!, non_alcoholic_version: null } };
    for (const diet of ["low-carb", "non-alcoholic"]) {
      mocks.recipe.mockClear();
      await open(ready(plain, "cocktail", { picked: true, bundledId: "gimlet" }));
      await press(diet);
      expect(mocks.push).not.toHaveBeenCalled();
      expect(mocks.recipe).toHaveBeenCalledWith("Gimlet", "cocktail", diet, { signal: expect.any(AbortSignal) });
      expect(text()).toContain("Gimlet (from the server)");
      await act(async () => tree?.unmount());
    }
  });

  it("keeps vegetarian and vegan versions Premium, before anything is asked of the server", async () => {
    for (const diet of ["vegetarian", "vegan"]) {
      mocks.push.mockClear();
      await open(ready(PASTA, "meal", { picked: true }));
      await press(diet);
      expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "versions" } });
      await act(async () => tree?.unmount());
    }
    expect(mocks.recipe).not.toHaveBeenCalled();
  });
});

describe("a written non-alcoholic version", () => {
  it("is used with no AI request, keeps the drink's identity, and switches back without asking either", async () => {
    await open(ready(GIMLET, "cocktail", { picked: true, bundledId: "gimlet" }));
    await press("non-alcoholic");
    expect(mocks.recipe).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(text()).toContain("Gimlet (non-alcoholic)");
    expect(text()).toContain("a few cucumber slices and top with tonic water");
    expect(text()).not.toContain('"gin"');
    // Written only as a sentence, it offers just the way back, not "vegan" or "gluten-free" for a drink that may fit.
    for (const other of ["vegan", "vegetarian", "gluten-free", "low-carb"])
      expect(tree!.root.findAllByProps({ label: other })).toHaveLength(0);
    // Its amounts are in the method, which can't be scaled, so the servings can't be changed either.
    expect(tree!.root.findAllByProps({ label: "More servings" })).toHaveLength(0);
    // The chip again goes back to the regular drink.
    await press("non-alcoholic");
    expect(text()).toContain('"gin"');
    expect(text()).not.toContain("Gimlet (non-alcoholic)");
    expect(tree!.root.findAllByProps({ label: "More servings" })).toHaveLength(1);
    expect(mocks.recipe).not.toHaveBeenCalled();
  });

  it("works the same for a recipe made with AI that carries its own non-alcoholic version", async () => {
    const ai = {
      ...GIMLET,
      title: "Basil smash",
      cocktail: { ...GIMLET.cocktail!, non_alcoholic_version: "replace gin with alcohol-free gin alternative." },
    };
    await open(ready(ai, "cocktail", { ai: true }));
    await press("non-alcoholic");
    expect(mocks.recipe).not.toHaveBeenCalled();
    expect(text()).toContain("alcohol-free gin alternative");
    expect(text()).not.toContain('"gin"');
  });
});

describe("a dish that opened in the person's diet version", () => {
  it("switches back to the regular recipe every time, never to the diet version it opened in", async () => {
    mocks.camera.photosLeft = null; // a subscriber, so vegan opens on its own
    const vegan = { ...PASTA, title: "Vegan pasta bake", ingredients: [{ amount: "12", unit: "oz", item: "penne pasta" }] };
    mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
      diet === null ? { recipe: PASTA, already: false } : diet === "vegan" ? { recipe: vegan, already: false } : null,
    );
    await open(ready(vegan, "meal", { picked: true, bundledId: "pasta-bake", diet: "vegan" }));
    expect(text()).toContain("Vegan pasta bake");
    for (let round = 0; round < 2; round++) {
      await press("vegan"); // back to the regular recipe
      expect(text()).toContain("Chicken pasta bake");
      expect(text()).not.toContain("Vegan pasta bake");
      await press("vegan"); // and the vegan version again
      expect(text()).toContain("Vegan pasta bake");
    }
    expect(mocks.recipe).not.toHaveBeenCalled();
  });

  it("says the photo shows the regular recipe only while a diet version is showing", async () => {
    mocks.camera.photosLeft = null;
    mocks.cover_uri = "file:///pasta-bake.jpg";
    const vegan = { ...PASTA, title: "Vegan pasta bake", ingredients: [{ amount: "12", unit: "oz", item: "penne pasta" }] };
    mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
      diet === null ? { recipe: PASTA, already: false } : diet === "vegan" ? { recipe: vegan, already: false } : null,
    );
    await open(ready(vegan, "meal", { picked: true, bundledId: "pasta-bake", diet: "vegan" }));
    expect(text()).toContain("Photo shows the regular recipe");
    await press("vegan");
    expect(text()).not.toContain("Photo shows the regular recipe");
  });

  it("doesn't say the photo shows the regular recipe on a logged regular recipe, only on a logged version", async () => {
    mocks.camera.photosLeft = null;
    mocks.cover_uri = "file:///pasta-bake.jpg";
    await open(ready(PASTA, "meal", { picked: true, coverDishId: "pasta-bake", loggedVersion: "Regular" }));
    expect(text()).not.toContain("Photo shows the regular recipe");
    const vegan = { ...PASTA, title: "Vegan pasta bake" };
    await open(ready(vegan, "meal", { picked: true, coverDishId: "pasta-bake", loggedVersion: "Vegan" }));
    expect(text()).toContain("Photo shows the regular recipe");
  });
});

describe("correcting the dish after choosing a version", () => {
  it("starts the new dish fresh, so its version chip never brings back the last dish's recipe", async () => {
    const mule: Recipe = {
      ...GIMLET,
      title: "Moscow Mule",
      description: "Vodka, lime and ginger beer.",
      ingredients: [
        { amount: "2", unit: "oz", item: "vodka" },
        { amount: "1/2", unit: "oz", item: "fresh lime juice" },
        { amount: "4", unit: "oz", item: "ginger beer" },
      ],
      steps: ["Fill a copper mug with ice.", "Add the vodka and lime juice and top with ginger beer."],
      cocktail: { ...GIMLET.cocktail!, non_alcoholic_version: "Use extra lime and ginger beer and skip the vodka." },
    };
    mocks.find_bundled_dish.mockImplementation((_kind: string, name: string) =>
      /mule/i.test(name) ? { id: "moscow-mule", name: "Moscow Mule", kind: "cocktail", aliases: [], source: 1 } : null,
    );
    mocks.bundled_recipe.mockImplementation((dish: { id: string }) => (dish.id === "moscow-mule" ? mule : null));
    await open(ready(GIMLET, "cocktail", { bundledId: "gimlet" }));
    await press("non-alcoholic");
    expect(text()).toContain("Gimlet (non-alcoholic)");
    // "Not the right dish?": it was a Moscow Mule, which Recipeak has.
    await press("Not the right dish? Enter its name");
    await act(async () => {
      (tree!.root.findByProps({ accessibilityLabel: "Dish or cocktail name" }).props.onChangeText as (v: string) => void)("Moscow Mule");
    });
    await press("Cocktail");
    await press("Find recipe");
    expect(text()).toContain("Moscow Mule");
    expect(text()).not.toContain("Gimlet");
    await press("non-alcoholic");
    expect(text()).toContain("Moscow Mule (non-alcoholic)");
    expect(text()).not.toContain("Gimlet");
    expect(mocks.recipe).not.toHaveBeenCalled();
  });
});

describe("a recipe opened from Saved", () => {
  it("switches to its written version and back, however often, without losing the original", async () => {
    // As saved_as_current opens it: no matches, so the dish is known by its recipe.
    await open(ready(GIMLET, "cocktail", { guesses: [], savedId: "s1" }));
    for (let round = 0; round < 2; round++) {
      await press("non-alcoholic");
      expect(text()).toContain("Gimlet (non-alcoholic)");
      await press("non-alcoholic");
      expect(text()).toContain('"gin"');
      expect(text()).not.toContain("Gimlet (non-alcoholic)");
    }
    expect(mocks.recipe).not.toHaveBeenCalled();
  });
});

describe("a typed dish name Recipeak doesn't have", () => {
  async function type_name(name: string) {
    await press("Not the right dish? Enter its name");
    await act(async () => {
      (tree!.root.findByProps({ accessibilityLabel: "Dish or cocktail name" }).props.onChangeText as (v: string) => void)(name);
    });
    await press("Find recipe");
  }

  it("asks first, says what it uses, and Not now sends nothing and goes back to the recipe", async () => {
    await open(ready(PASTA, "meal"));
    await type_name("Ube cheesecake");
    expect(text()).toContain("We don't have this meal yet");
    expect(text()).toContain("Relish doesn't have a recipe for Ube cheesecake yet.");
    expect(text()).toContain("check it a second time, and make a photo");
    expect(text()).toContain("extra recipes that come with each photo");
    expect(mocks.recipe).not.toHaveBeenCalled();
    await press("Not now");
    expect(mocks.recipe).not.toHaveBeenCalled();
    expect(mocks.back).not.toHaveBeenCalled();
    expect(text()).toContain("Chicken pasta bake");
  });

  it("keeps the selected diet and its original when a typed correction is canceled", async () => {
    await open(ready(GIMLET, "cocktail", { bundledId: "gimlet" }));
    await press("non-alcoholic");
    await type_name("Unlisted cocktail");
    await press("Not now");
    expect(text()).toContain("Gimlet (non-alcoholic)");
    await press("non-alcoholic");
    expect(text()).toContain('"gin"');
    expect(text()).not.toContain("Gimlet (non-alcoholic)");
    expect(mocks.recipe).not.toHaveBeenCalled();
  });

  it("makes it once on yes, however many times the button is tapped", async () => {
    await open(ready(PASTA, "meal"));
    await type_name("Ube cheesecake");
    const make = tree!.root.findByProps({ label: "Make AI recipe and photo" }).props.onPress as () => Promise<void>;
    await act(async () => {
      await Promise.all([make(), make(), make()]);
    });
    expect(mocks.recipe).toHaveBeenCalledTimes(1);
    expect(mocks.recipe).toHaveBeenCalledWith("Ube cheesecake", "meal", undefined, { correction: false, signal: expect.any(AbortSignal) });
    expect(text()).toContain("Ube cheesecake (from the server)");
  });

  it("after an unreadable photo, says it uses a free photo and refreshes the count", async () => {
    await open({ status: "problem", message: "That photo couldn't be read.", source: "photo" });
    await type_name("Ube cheesecake");
    expect(text()).toContain("It uses 1 of your free recipe scans (3 left).");
    await press("Make AI recipe and photo");
    expect(mocks.recipe).toHaveBeenCalledWith("Ube cheesecake", "meal", undefined, { correction: true, signal: expect.any(AbortSignal) });
    expect(mocks.refresh_allowance).toHaveBeenCalled();
    expect(text()).not.toContain("not double-checked");
  });

  it("says when the second check didn't finish", async () => {
    mocks.camera.photosLeft = null; // a subscriber, who can open the vegan version
    await open(ready(PASTA, "meal"));
    await type_name("Ube cheesecake");
    mocks.recipe.mockResolvedValueOnce({
      recipe: { ...PASTA, title: "Ube cheesecake" },
      image: { status: "unavailable", url: null },
      checked: false,
    });
    await press("Make AI recipe and photo");
    expect(text()).toContain("Ube cheesecake");
    expect(text()).toContain("this recipe was not double-checked");
    // A checked diet version doesn't carry the warning, and going back to this recipe brings it back.
    mocks.recipe.mockResolvedValueOnce({
      recipe: { ...PASTA, title: "Vegan ube cheesecake" },
      image: { status: "unavailable", url: null },
      checked: true,
    });
    await press("vegan");
    expect(text()).toContain("Vegan ube cheesecake");
    expect(text()).not.toContain("not double-checked");
    await press("vegan");
    expect(text()).toContain("this recipe was not double-checked");
  });

  it("keeps the unchecked warning on the alcohol-free version, and when either is saved", async () => {
    await open(ready(GIMLET, "cocktail", { ai: true, uncheckedRecipe: GIMLET }));
    await act(async () => {
      await (tree!.root.findByProps({ accessibilityLabel: "Save recipe" }).props.onPress as () => Promise<void>)();
    });
    expect(mocks.saved_list[0]).toMatchObject({ unchecked: true });
    await press("non-alcoholic");
    expect(text()).toContain("Gimlet (non-alcoholic)");
    expect(text()).toContain("this recipe was not double-checked");
    // A checked cocktail's own alcohol-free version doesn't gain the warning.
    await open(ready({ ...GIMLET }, "cocktail", { ai: true }));
    await press("non-alcoholic");
    expect(text()).not.toContain("not double-checked");
  });

  it("keeps the unchecked warning on a version with meat added, and back on the original", async () => {
    const green = { ...PASTA, title: "Green salad", ingredients: [{ amount: "1", unit: "cup", item: "lettuce" }], allergens: [] };
    mocks.camera.photosLeft = null;
    mocks.addition.mockResolvedValue({ ...green, title: "Chicken salad" });
    await open(ready(green, "meal", { ai: true, uncheckedRecipe: green }));
    await press("Add meat or seafood");
    expect(text()).toContain("Chicken salad");
    expect(text()).toContain("this recipe was not double-checked");
    await press("Add meat or seafood");
    expect(text()).not.toContain("Chicken salad");
    expect(text()).toContain("this recipe was not double-checked");
    // A checked recipe's own version doesn't gain the warning.
    await open(ready({ ...green }, "meal", { ai: true }));
    await press("Add meat or seafood");
    expect(text()).toContain("Chicken salad");
    expect(text()).not.toContain("not double-checked");
  });
});

describe("typing another name on the question screen", () => {
  const guess = (name: string) => ({ name, confidence: "high" as const, image: { status: "unavailable" as const, url: null } });
  async function retype(name: string) {
    await press("Not the right dish? Enter its name");
    await act(async () => {
      (tree!.root.findByProps({ accessibilityLabel: "Dish or cocktail name" }).props.onChangeText as (v: string) => void)(name);
    });
    await press("Find recipe");
  }

  it("asks about the new name, even after the third match was chosen", async () => {
    await open({ status: "ai-offer", kind: "meal", guesses: [guess("Ube tart"), guess("Ube pie"), guess("Ube cheesecake")] });
    await press("Ube cheesecake");
    await retype("Taro cake");
    expect(text()).toContain("Relish doesn't have a recipe for Taro cake yet.");
  });

  it("still stands in for the unreadable photo, so yes uses a free photo", async () => {
    await open({ status: "problem", message: "That photo couldn't be read.", source: "photo" });
    await retype("Ube cheesecake");
    await retype("Ube tart");
    expect(text()).toContain("It uses 1 of your free recipe scans (3 left).");
    await press("Make AI recipe and photo");
    expect(mocks.recipe).toHaveBeenCalledWith("Ube tart", "meal", undefined, { correction: true, signal: expect.any(AbortSignal) });
  });
});

describe("buttons with the keyboard open", () => {
  // A ScrollView that closes the keyboard on any tap takes the first tap from a button (also one in the report sheet,
  // whose touches pass through this screen), so it had to be tapped twice. Every scroll view here lets taps through.
  it("lets the first tap reach a button on the recipe and on the question screen", async () => {
    await open(ready(PASTA, "meal"));
    const recipe_scrolls = tree!.root.findAllByType("ScrollView");
    expect(recipe_scrolls.length).toBeGreaterThan(0);
    for (const scroll of recipe_scrolls) expect(scroll.props.keyboardShouldPersistTaps).toBe("handled");
    await act(async () => tree?.unmount());
    await open({
      status: "ai-offer",
      kind: "meal",
      guesses: [{ name: "Ube cheesecake", confidence: "high", image: { status: "unavailable", url: null } }],
    });
    const offer_scrolls = tree!.root.findAllByType("ScrollView");
    expect(offer_scrolls.length).toBeGreaterThan(0);
    for (const scroll of offer_scrolls) expect(scroll.props.keyboardShouldPersistTaps).toBe("handled");
  });
});

describe("Recently viewed", () => {
  it("records a recipe made with AI whole, with its library photo, so it reopens without the AI", async () => {
    await open(ready(PASTA, "meal", { ai: true, image: { status: "ready", url: "/images/abc.jpg" }, picked: true }));
    expect(mocks.add_recent).toHaveBeenCalledWith({
      type: "generated",
      kind: "meal",
      name: "Chicken pasta bake",
      recipe: PASTA,
      image_url: "/images/abc.jpg",
    });
  });

  it("records the photo once it's ready, when the recipe opened while it was still being made", async () => {
    mocks.cover_path = "/images/late.jpg";
    await open(ready(PASTA, "meal", { ai: true, image: { status: "pending", url: null }, picked: true }));
    expect(mocks.add_recent).toHaveBeenLastCalledWith(expect.objectContaining({ type: "generated", image_url: "/images/late.jpg" }));
  });

  it("records a bundled dish by its id", async () => {
    // Also when it opened in the person's diet version.
    await open(ready(GIMLET, "cocktail", { bundledId: "gimlet", picked: true, diet: "vegan" }));
    expect(mocks.add_recent).toHaveBeenCalledWith({ type: "bundled", id: "gimlet" });
  });
});

describe("the Save button", () => {
  const saved_label = () => (text().includes('"Saved"') ? "Saved" : "Save");

  it("shows Saved for a recipe already in Saved, however it was opened, with its kept cover", async () => {
    mocks.saved_list = [{ id: "keep", kind: "meal", recipe: PASTA, photo_uri: "file:///docs/recipe-photos/keep.jpg" }];
    // Opened from Recently viewed or Explore: nothing says it's saved yet.
    await open(ready(PASTA, "meal", { picked: true, ai: true }));
    expect(saved_label()).toBe("Saved");
    expect(text()).toContain("file:///docs/recipe-photos/keep.jpg");
  });

  it("a saved recipe whose photo went missing gets its library photo back in Saved once found", async () => {
    mocks.saved_list = [{ id: "cachupa", kind: "meal", recipe: PASTA, photo_uri: null }];
    mocks.cover_path = "/images/gluten-free-cachupa.jpg";
    await open(ready(PASTA, "meal", { picked: true, ai: true, savedId: "cachupa" }));
    expect(mocks.restore_cover).toHaveBeenCalledWith("cachupa", "/images/gluten-free-cachupa.jpg");
  });

  it("a saved recipe with its own photo is left alone", async () => {
    mocks.cover_path = "/images/x.jpg";
    await open(ready(PASTA, "meal", { picked: true, ai: true, savedId: "keep", localPhoto: "file:///docs/recipe-photos/keep.jpg" }));
    expect(mocks.restore_cover).not.toHaveBeenCalled();
  });

  it("still shows Saved after switching to a version and back", async () => {
    mocks.saved_list = [{ id: "g", kind: "cocktail", recipe: GIMLET, photo_uri: null }];
    await open(ready(GIMLET, "cocktail", { picked: true, bundledId: "gimlet", savedId: "g" }));
    expect(saved_label()).toBe("Saved");
    await press("non-alcoholic");
    expect(saved_label()).toBe("Save");
    await press("non-alcoholic");
    expect(saved_label()).toBe("Saved");
    expect(mocks.saved_list).toHaveLength(1);
  });
});

describe("late AI responses", () => {
  it.each(["new photo", "clear", "blur", "close"])("does not restore an AI recipe after %s", async (action) => {
    let answer: (value: unknown) => void = () => {};
    mocks.recipe.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    await open({
      status: "ai-offer",
      kind: "meal",
      guesses: [{ name: "Old meal", confidence: "high", image: { status: "unavailable", url: null } }],
    });
    await press("Make AI recipe and photo");
    await act(async () => {
      if (action === "new photo") mocks.change_current!(ready(GIMLET, "cocktail"));
      else if (action === "clear") mocks.change_current!(null);
      else if (action === "blur") mocks.blur();
    });
    if (action === "close") await press("Close recipe");
    await act(async () => {
      answer({ recipe: { ...PASTA, title: "Stale answer" }, image: { status: "unavailable", url: null } });
    });
    expect(text()).not.toContain("Stale answer");
    if (action === "new photo") expect(text()).toContain("Gimlet");
  });
});

describe("saving while a version is loading", () => {
  it.each(["diet", "addition"])("does not cancel the requested %s version", async (kind) => {
    let answer: (value: unknown) => void = () => {};
    mocks.camera.photosLeft = null;
    const made = { ...PASTA, title: "Requested version" };
    const green = { ...PASTA, title: "Green salad", ingredients: [{ amount: "1", unit: "cup", item: "lettuce" }], allergens: [] };
    const request = kind === "diet" ? mocks.recipe : mocks.addition;
    request.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    await open(ready(kind === "diet" ? PASTA : green, "meal"));
    let loading: Promise<void> | undefined;
    await open_versions();
    await act(async () => {
      const label = kind === "diet" ? "dairy-free" : "Add meat or seafood";
      loading = (control(label).props.onPress as () => Promise<void>)();
    });
    const save = tree!.root.findByProps({ accessibilityLabel: "Save recipe" });
    expect(save.props.disabled).toBe(true);
    // Also call the handler directly: a tap already queued before the disabled render must be harmless.
    await act(async () => {
      await (save.props.onPress as () => Promise<void>)();
    });
    expect(mocks.saved_list).toEqual([]);
    await act(async () => {
      answer(kind === "diet" ? { recipe: made, image: { status: "unavailable", url: null } } : made);
      await loading;
    });
    expect(text()).toContain("Requested version");
  });
});

/** Share buttons a person can reach: the bar that is hidden until the photo scrolls away doesn't count. */
const share_buttons = () => {
  const inside = (bar: Instance) =>
    bar.findAll((i) => i.props.accessibilityLabel === "Share recipe" && typeof i.props.onPress === "function");
  const hidden = tree!.root.findAll((i) => i.props.accessibilityElementsHidden === true).flatMap(inside);
  return inside(tree!.root as Instance).filter((button) => typeof button.type === "string" && !hidden.includes(button));
};
// Share is one button, at the top of the photo: not in the action row (Log it · Plan) and not again under the recipe.
async function press_share() {
  const buttons = share_buttons();
  expect(buttons).toHaveLength(1);
  expect(tree!.root.findAll((i) => i.props.accessibilityLabel === "Share")).toHaveLength(0);
  await act(async () => {
    await (buttons[0].props.onPress as () => Promise<void>)();
  });
}

describe("sharing", () => {
  // The "recipe or your photo?" question is an Android pop-up some phones never drew, so Share looked like it did
  // nothing. A bundled recipe's cover is Relish's own picture, so it skips the question and shares the recipe at once.
  it("shares a bundled recipe straight away, without asking about a photo that isn't the person's", async () => {
    vi.mocked(Share.share).mockResolvedValue({ action: "sharedAction", activityType: undefined });
    await open(ready(GIMLET, "cocktail", { picked: true, bundledId: "gimlet", localPhoto: "file:///bundled/gimlet.jpg" }));
    await press_share();
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(Share.share).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(Share.share).mock.calls[0][0].message)).toContain("Gimlet");
  });

  it("still asks which to share for a recipe made from the person's own photo", async () => {
    await open(ready(PASTA, "meal", { picked: true, localPhoto: "file:///photos/mine.jpg" }));
    await press_share();
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(Share.share).not.toHaveBeenCalled();
  });
});

describe("the recipe bar on a narrow phone (Codex review of PR 119)", () => {
  it("shrinks the whole row at 320 points so Save stays on screen, and keeps every label for screen readers", async () => {
    mocks.width = 320;
    await open(ready(PASTA, "meal", { picked: true }));
    const label = tree!.root.findAllByProps({ accessibilityLabel: "Serves 4" }).find((n) => n.props.accessibilityLiveRegion)!;
    expect(label.props.children).toBe("×4");
    const fewer = tree!.root.findByProps({ accessibilityLabel: "Fewer servings" });
    const style = (fewer.props.style as (s: { pressed: boolean }) => object[])({ pressed: false }).flat() as { width?: number }[];
    expect(style.find((s) => s?.width)?.width).toBe(36);
    // Save keeps its word, under its icon, so every icon button has a visible word.
    const save = tree!.root.findAll((i) => i.props.accessibilityLabel === "Save recipe" && typeof i.props.onPress === "function")[0];
    expect(save.findAll((i) => i.type === "Text" && i.props.children === "Save")).toHaveLength(1);
    const save_style = Object.assign(
      {},
      ...((save.props.style as (s: { pressed: boolean }) => object[])({ pressed: false }).flat() as object[]),
    );
    expect(save_style).toMatchObject({ flexDirection: "column" });
    // A free account (3 photos left) sees them marked as Premium.
    expect(tree!.root.findAllByProps({ accessibilityLabel: "Plan, part of Premium" }).length).toBeGreaterThan(0);
    // Start cooking keeps its words in the bar.
    expect(tree!.root.findAll((i) => i.props.accessibilityLabel === "Start cooking" && typeof i.props.onPress === "function")).toHaveLength(
      1,
    );
  });

  it("keeps the full labels on a normal phone, with Save's word under its icon below 440 points", async () => {
    await open(ready(PASTA, "meal", { picked: true }));
    expect(text()).toContain("Serves ");
    expect(text()).toContain('"Save"');
    const fewer = tree!.root.findByProps({ accessibilityLabel: "Fewer servings" });
    const style = (fewer.props.style as (s: { pressed: boolean }) => object[])({ pressed: false }).flat() as { width?: number }[];
    // Drawn at 40 on a phone; hitSlop keeps the touch area above 44.
    expect(style.find((s) => s?.width)?.width).toBe(mocks.width < 440 ? 40 : 44);
    expect(fewer.props.hitSlop).toBeGreaterThanOrEqual(2);
  });
});

it("shows someone's own recipe with Edit instead of Save, its own labels and allergens, and no AI versions or report", async () => {
  const own = { ...PASTA, title: "Mom's pasta bake", allergens: ["milk", "wheat"] };
  mocks.saved_list = [{ id: "own1", kind: "meal", recipe: own, photo_uri: "file:///kept/own1.jpg", mine: true } as never];
  await open(ready(own, "meal", { guesses: [], savedId: "own1", localPhoto: "file:///kept/own1.jpg", mine: true }));
  const edit = tree!.root.findAll((i) => i.type === "Pressable" && i.props.accessibilityLabel === "Edit your recipe")[0];
  expect(edit).toBeTruthy();
  expect(tree!.root.findAll((i) => i.props.accessibilityLabel === "Saved. Tap to remove from Saved")).toHaveLength(0);
  await act(async () => (edit.props.onPress as () => void)());
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/my-recipe", params: { id: "own1" } });
  const shown = text();
  expect(shown).not.toContain("AI-generated image");
  expect(shown).not.toContain("Recipe versions");
  expect(shown).not.toContain("representative recipe");
  expect(shown).toContain("Contains milk");
  expect(shown).toContain("Contains wheat");
  await act(async () => {
    (
      tree!.root.findAll((i) => i.props.accessibilityLabel === "About allergens" && typeof i.props.onPress === "function")[0].props
        .onPress as () => void
    )();
  });
  expect(text()).toContain("Worked out from the ingredients you wrote.");
  expect(shown).toContain("Your own recipe, in My Recipes.");
  expect(mocks.add_recent).not.toHaveBeenCalled();
  expect(shown).not.toContain("Rate this recipe");
});

it("never marks a Relish recipe as Saved because the person's own recipe has the same name", async () => {
  mocks.saved_list = [{ id: "own1", kind: "meal", recipe: PASTA, photo_uri: null, mine: true } as never];
  await open(ready(PASTA, "meal"));
  expect(tree!.root.findAll((i) => i.type === "Pressable" && i.props.accessibilityLabel === "Save recipe").length).toBe(1);
});

it("saves a logged own recipe that left Saved back into My Recipes as the person's own", async () => {
  const own = { ...PASTA, title: "Mom's pasta bake" };
  await open(ready(own, "meal", { guesses: [], mine: true, picked: true, loggedVersion: "Regular", loggedRecipe: own }));
  const save = tree!.root.findAll((i) => i.type === "Pressable" && i.props.accessibilityLabel === "Save recipe")[0];
  await act(async () => (save.props.onPress as () => Promise<void>)());
  expect(mocks.saved_list).toEqual([expect.objectContaining({ mine: true, recipe: own })]);
  expect(tree!.root.findAll((i) => i.type === "Pressable" && i.props.accessibilityLabel === "Edit your recipe")).toHaveLength(1);
});

it("keeps the free plan's own-recipe limit when a logged own recipe is saved again", async () => {
  const own = { ...PASTA, title: "Mom's pasta bake" };
  const other = (title: string) => ({ id: title, kind: "meal", recipe: { ...PASTA, title }, photo_uri: null, mine: true }) as never;
  mocks.saved_list = [other("A"), other("B"), other("C")];
  await open(ready(own, "meal", { guesses: [], mine: true, picked: true, loggedVersion: "Regular", loggedRecipe: own }));
  const save = tree!.root.findAll((i) => i.type === "Pressable" && i.props.accessibilityLabel === "Save recipe")[0];
  await act(async () => (save.props.onPress as () => Promise<void>)());
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "own_recipes" } });
  expect(mocks.saved_list).toHaveLength(3);
});

it("shows a dash for times someone's own recipe leaves out, and no total", async () => {
  const own = { ...PASTA, title: "Quick toast", prep_minutes: 0, cook_minutes: 0 };
  mocks.saved_list = [{ id: "own1", kind: "meal", recipe: own, photo_uri: null, mine: true } as never];
  await open(ready(own, "meal", { guesses: [], savedId: "own1", mine: true }));
  const shown = text();
  expect(shown).not.toContain("No cooking");
  expect(shown).not.toContain("Under a minute");
  expect(shown).toContain("—");
});

it("engraves the recipe name on the default cover when opening a personal recipe without a photo", async () => {
  const own = { ...PASTA, title: "Test Hake Stew" };
  await open(ready(own, "meal", { guesses: [], savedId: "own1", mine: true }));
  const names = tree!.root.findAllByProps({ testID: "own-recipe-cover-name" });
  expect(names.map((item) => String(item.props.children).replace(/\n/g, " "))).toEqual(["Test Hake Stew"]);
});

it("shows the journal on a personal recipe's page when its own photo is gone from the phone", async () => {
  const own = { ...PASTA, title: "Test Hake Stew" };
  const uri = "file:///kept/gone.jpg";
  await open(ready(own, "meal", { guesses: [], savedId: "own1", mine: true, localPhoto: uri }));
  const engraved = () => tree!.root.findAllByProps({ testID: "own-recipe-cover-name" }).map((item) => String(item.props.children));
  const photo = () => tree!.root.findAll((i) => (i.props.source as { uri?: string } | undefined)?.uri === uri)[0];
  expect(photo()).toBeTruthy();
  expect(engraved()).toEqual([]);
  await act(async () => (photo().props.onError as () => void)());
  expect(engraved().map((name) => name.replace(/\n/g, " "))).toEqual(["Test Hake Stew"]);
  expect(photo()).toBeUndefined();
});

describe("the Lighter version", () => {
  const stroganoff = async () => {
    const { parse_recipe } = await import("../src/recipes/parse");
    const raw = (await import("../src/recipes/collection.json")).default as Record<string, unknown>;
    return parse_recipe(raw["beef-stroganoff"]);
  };
  const lighter_chip = () => tree!.root.findAll((i) => i.props.testID === "make-it-lighter")[0];
  const press_chip = async () =>
    act(async () => {
      await (lighter_chip()!.props.onPress as () => Promise<void>)();
    });
  const banner = () => tree!.root.findAll((i) => i.props.testID === "version-banner")[0];
  it("is a Lighter chip in the Make it row with what changes, opens for Premium with a banner, and goes back", async () => {
    const regular = await stroganoff();
    mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
      diet === null ? { recipe: regular, already: false } : null,
    );
    mocks.allowance.mockResolvedValue({ premium: true, free_photos_left: null, free_photos_total: 3 });
    mocks.camera.photosLeft = null;
    await open(ready(regular, "meal", { picked: true, bundledId: "beef-stroganoff" }));
    // The comparison is the chip's small second line, and part of what screen readers hear.
    expect(String(lighter_chip()!.props.accessibilityLabel)).toMatch(/^Lighter, \d+ cal \(was \d+\)$/);
    expect(lighter_chip()!.props.accessibilityHint).toBe("Shows a lighter version of this recipe");
    expect(lighter_chip()!.props.accessibilityState).toMatchObject({ selected: false });
    // No old "Want it lighter?" row any more.
    expect(tree!.root.findAll((i) => i.props.testID === "lighter-row")).toHaveLength(0);
    expect(text()).not.toContain("Want it lighter?");
    await press_chip();
    expect(mocks.latest).toMatchObject({ recipe: { title: "Lighter Beef Stroganoff" } });
    expect(mocks.push).not.toHaveBeenCalledWith(expect.objectContaining({ pathname: "/upgrade" }));
    expect(lighter_chip()!.props.accessibilityState).toMatchObject({ selected: true });
    expect(
      JSON.stringify(
        banner()!
          .findAll(() => true)
          .map((i) => i.props.children)
          .filter((c) => typeof c === "string"),
      ),
    ).toContain("Lighter version");
    await act(async () => {
      await (banner()!.findByProps({ accessibilityLabel: "Show the regular recipe" }).props.onPress as () => Promise<void>)();
    });
    expect(mocks.latest).toMatchObject({ recipe: regular });
    expect(lighter_chip()!.props.accessibilityState).toMatchObject({ selected: false });
    expect(banner()).toBeUndefined();
    expect(mocks.recipe).not.toHaveBeenCalled();
  });
  it("returns to the original when opened from Saved without guesses", async () => {
    const regular = await stroganoff();
    mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
      diet === null ? { recipe: regular, already: false } : null,
    );
    mocks.allowance.mockResolvedValue({ premium: true, free_photos_left: null, free_photos_total: 3 });
    mocks.camera.photosLeft = null;
    await open(ready(regular, "meal", { guesses: [], savedId: "saved-stroganoff", bundledId: "beef-stroganoff" }));
    await press_chip();
    expect(mocks.latest).toMatchObject({ recipe: { title: "Lighter Beef Stroganoff" } });
    expect(lighter_chip()!.props.accessibilityState).toMatchObject({ selected: true });
    await press_chip();
    expect(mocks.latest).toMatchObject({ recipe: regular });
    expect(mocks.recipe).not.toHaveBeenCalled();
  });
  it("sends a free account to Premium, like the other versions, and shows a lock", async () => {
    const regular = await stroganoff();
    mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
      diet === null ? { recipe: regular, already: false } : null,
    );
    await open(ready(regular, "meal", { picked: true, bundledId: "beef-stroganoff" }));
    expect(String(lighter_chip()!.props.accessibilityLabel)).toMatch(/, Premium$/);
    expect(lighter_chip()!.findAll((i) => i.props.name === "lock-closed-outline")).toHaveLength(1);
    await press_chip();
    expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "versions" } });
    expect(mocks.latest).toMatchObject({ recipe: regular });
    expect(text()).toContain("part of Premium");
  });
  it("isn't offered for a dish without one", async () => {
    await open(ready(PASTA, "meal", { picked: true, bundledId: "chicken-pasta-bake" }));
    expect(tree!.root.findAll((i) => i.props.testID === "make-it-lighter")).toHaveLength(0);
  });
});

describe("the glance line", () => {
  const bundled = async (id: string) => {
    const { parse_recipe } = await import("../src/recipes/parse");
    const raw = (await import("../src/recipes/collection.json")).default as Record<string, unknown>;
    return parse_recipe(raw[id]);
  };
  const glance = () => tree!.root.findAll((i) => i.props.testID === "recipe-glance")[0];
  const glance_text = () =>
    glance()!
      .findAll((i) => typeof i.props.children === "string")
      .map((i) => i.props.children as string)
      .join(" · ");
  it("sums up a meal under its times and goes to Nutrition", async () => {
    const salad = await bundled("greek-salad");
    await open(ready(salad, "meal", { picked: true, bundledId: "greek-salad" }));
    const line = glance()!;
    expect(line.props.accessibilityRole).toBe("button");
    expect(line.props.accessibilityHint).toBe("Goes to this recipe's nutrition");
    // Plain text in small pills, not link-colored like "Allergens" right under it.
    const { palette_for } = await import("../src/ui/palette");
    const pill_styles = JSON.stringify(line.findAll((i) => typeof i.props.children === "string").map((i) => i.props.style));
    for (const scheme of ["light", "dark"] as const) expect(pill_styles).not.toContain(palette_for(scheme).accentInk);
    const allergens = tree!.root.findAll(
      (i) => i.props.accessibilityLabel === "About allergens" && typeof i.props.onPress === "function",
    )[0];
    expect(allergens.props.accessibilityRole).toBe("button");
    expect(line.props.accessibilityRole).toBe("button");
    expect(glance_text()).toMatch(/Healthy choice · .* · \d+ cal/);
    expect(String(line.props.accessibilityLabel)).toMatch(/^Healthy choice, .*, \d+ calories$/);
    // The badges now sit with the Nutrition heading.
    const nutrition = tree!.root.findAll((i) => i.props.testID === "built-nutrition")[0];
    expect(nutrition.findAll((i) => i.props.testID === "recipe-badges")).toHaveLength(1);
    await act(async () => {
      await (line.props.onPress as () => Promise<void>)();
    });
  });
  it("says a drink's standard drinks, and leaves calories off when they're hidden", async () => {
    const drink = await bundled("moscow-mule");
    await open(ready(drink, "cocktail", { picked: true, bundledId: "moscow-mule" }));
    expect(glance_text()).toMatch(/standard drinks? · \d+ cal/);
    await act(async () => tree!.unmount());
    show_calories = false;
    await open(ready(drink, "cocktail", { picked: true, bundledId: "moscow-mule" }));
    expect(glance_text()).not.toMatch(/cal/);
  });
  it("isn't there for someone's own recipe", async () => {
    await open(ready(PASTA, "meal", { mine: true } as Partial<CurrentRecipe>));
    expect(glance()).toBeUndefined();
  });
});

describe("an alcohol-free card's drink", () => {
  it("opens with 'Alcohol-free version' at the top and the regular recipe one tap away", async () => {
    const { curated_version } = await import("../src/recipes/curatedVersions");
    const af = curated_version(GIMLET, "non-alcoholic")!;
    mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
      diet === null ? { recipe: GIMLET, already: false } : null,
    );
    await open(ready(af, "cocktail", { picked: true, bundledId: "gimlet", diet: "non-alcoholic" }));
    expect(tree!.root.findAll((i) => i.props.testID === "version-banner")).toHaveLength(1);
    expect(tree!.root.findByProps({ testID: "make-it-non-alcoholic" }).props.accessibilityState).toMatchObject({ selected: true });
    expect(text()).toContain("Alcohol-free version");
    // Its label says it, so there's no second notice saying the same.
    expect(text()).not.toContain("from your diet in Settings");
    await act(async () => {
      await (tree!.root.findByProps({ accessibilityLabel: "Show the regular recipe" }).props.onPress as () => Promise<void>)();
    });
    expect(text()).toContain('"gin"');
    expect(tree!.root.findAll((i) => i.props.testID === "version-banner")).toHaveLength(0);
    expect(mocks.recipe).not.toHaveBeenCalled();
  });
});

describe("Show calories off", () => {
  const bundled = async (id: string) => {
    const { parse_recipe } = await import("../src/recipes/parse");
    const raw = (await import("../src/recipes/collection.json")).default as Record<string, unknown>;
    return parse_recipe(raw[id]);
  };
  it("leaves calories off a meal's page (tiles, badges, comparison line) and keeps the other nutrition", async () => {
    const regular = await bundled("beef-stroganoff");
    mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
      diet === null ? { recipe: regular, already: false } : null,
    );
    await open(ready(regular, "meal", { picked: true, bundledId: "beef-stroganoff" }));
    expect(text()).toMatch(/calorie/i);
    await act(async () => tree!.unmount());
    show_calories = false;
    await open(ready(regular, "meal", { picked: true, bundledId: "beef-stroganoff" }));
    expect(text()).not.toMatch(/calorie/i);
    expect(text()).toContain("Protein");
    expect(tree!.root.findAll((i) => /calorie/i.test(String(i.props.accessibilityLabel ?? "")))).toHaveLength(0);
  });
  it("leaves calories off a drink's line and keeps its standard drinks", async () => {
    const drink = await bundled("moscow-mule");
    await open(ready(drink, "cocktail", { picked: true, bundledId: "moscow-mule" }));
    expect(String(tree!.root.findByProps({ testID: "drink-line" }).props.children)).toMatch(/calories/);
    await act(async () => tree!.unmount());
    show_calories = false;
    await open(ready(drink, "cocktail", { picked: true, bundledId: "moscow-mule" }));
    expect(text()).not.toMatch(/calorie/i);
    expect(String(tree!.root.findByProps({ testID: "drink-line" }).props.children)).toMatch(/standard drinks?/);
  });
});

describe("the Make it row", () => {
  const banner_text = () =>
    JSON.stringify(
      tree!.root
        .findAll((i) => i.props.testID === "version-banner")[0]
        ?.findAll(() => true)
        .map((i) => i.props.children)
        .filter((c) => typeof c === "string") ?? [],
    );
  it("sits right under Prep, Cook and Serves, above the health line and Allergens", async () => {
    mocks.camera.photosLeft = null;
    await open(ready(PASTA, "meal"));
    const shown = text();
    const at = (needle: string) => shown.indexOf(needle);
    expect(at('"Serves"')).toBeGreaterThan(-1);
    expect(at('"Diet & allergens"')).toBeGreaterThan(at('"Serves"'));
    expect(at('"Diet & allergens"')).toBeLessThan(at('"About allergens"'));
    expect(shown).not.toContain("Recipe versions");
  });
  it("opens each version a meal has, with its banner under the title, and comes back each time", async () => {
    mocks.camera.photosLeft = null;
    mocks.allowance.mockResolvedValue({ premium: true, free_photos_left: null, free_photos_total: 3 });
    mocks.recipe.mockImplementation(async (_name: string, _kind: string, diet?: string) => ({
      recipe: { ...PASTA, title: `${diet} pasta bake`, ingredients: [{ amount: "12", unit: "oz", item: "penne pasta" }] },
      image: { status: "unavailable", url: null },
    }));
    await open(ready(PASTA, "meal"));
    await open_versions();
    const keys = tree!.root
      .findAll(
        (i) => typeof i.props.testID === "string" && String(i.props.testID).startsWith("diet-version-") && i.props.disabled === false,
      )
      .map((c) => String(c.props.testID).replace("diet-version-", ""));
    expect(keys.length).toBeGreaterThan(1);
    expect(keys).toContain("vegetarian");
    expect(keys).toContain("vegan");
    expect(keys).not.toContain("non-alcoholic");
    for (const key of keys) {
      await open_versions();
      const chip = () => tree!.root.findByProps({ testID: `diet-version-${key}` });
      expect(chip().props.accessibilityRole).toBe("button");
      expect(String(chip().props.accessibilityHint)).toMatch(/^Shows /);
      await act(async () => {
        await (chip().props.onPress as () => Promise<void>)();
      });
      await open_versions();
      expect(chip().props.accessibilityState).toMatchObject({ selected: true });
      await act(async () => {
        (
          tree!.root.findAll((i) => i.props.accessibilityLabel === "Close sheet" && typeof i.props.onPress === "function")[0].props
            .onPress as () => void
        )();
      });
      const { make_it_chips } = await import("../src/recipes/makeIt");
      const expected = make_it_chips({
        kind: "meal",
        diets: [key as never],
        additions: [],
        lighter: null,
        diet: null,
        addition: null,
        lighter_showing: false,
      })[0];
      expect(banner_text()).toContain(expected.banner);
      expect(banner_text()).toContain("Show regular");
      await act(async () => {
        await (
          tree!.root.findAll((i) => i.props.accessibilityLabel === "Show the regular recipe" && typeof i.props.onPress === "function")[0]
            .props.onPress as () => Promise<void>
        )();
      });
      expect(text()).toContain("Chicken pasta bake");
      expect(tree!.root.findAll((i) => i.props.testID === "version-banner")).toHaveLength(0);
    }
  });
  it("has an Alcohol-free chip for a drink with an alcohol-free version, and no row when there are no versions", async () => {
    mocks.camera.photosLeft = null;
    mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
      diet === null ? { recipe: GIMLET, already: false } : null,
    );
    await open(ready(GIMLET, "cocktail", { picked: true, bundledId: "gimlet" }));
    const af = tree!.root.findByProps({ testID: "make-it-non-alcoholic" });
    expect(af.props.accessibilityLabel).toMatch(/^Alcohol-free/);
    expect(af.props.accessibilityHint).toBe("Shows an alcohol-free version of this drink");
    await act(async () => {
      await (af.props.onPress as () => Promise<void>)();
    });
    expect(banner_text()).toContain("Alcohol-free version");
    expect(mocks.recipe).not.toHaveBeenCalled();
    await act(async () => tree!.unmount());
    // Someone's own recipe has no versions: no row at all.
    await open(ready(PASTA, "meal", { mine: true } as Partial<CurrentRecipe>));
    expect(tree!.root.findAll((i) => i.props.testID === "make-it")).toHaveLength(0);
  });
});

describe("an alcohol-free version's nutrition", () => {
  const bundled = async (id: string) => {
    const { parse_recipe } = await import("../src/recipes/parse");
    const raw = (await import("../src/recipes/collection.json")).default as Record<string, unknown>;
    return parse_recipe(raw[id]);
  };
  it.each(["moscow-mule", "apple-brandy-black-tea-highball"])(
    "%s (non-alcoholic) shows its built numbers and calories, no standard-drinks note, and describes itself",
    async (id) => {
      const regular = await bundled(id);
      const { curated_version } = await import("../src/recipes/curatedVersions");
      const af = curated_version(regular, "non-alcoholic")!;
      mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
        diet === null ? { recipe: regular, already: false } : null,
      );
      await open(ready(af, "cocktail", { picked: true, bundledId: id, diet: "non-alcoholic" }));
      const shown = text();
      expect(shown).not.toContain("Estimate nutrition");
      expect(shown).not.toContain("US standard drinks");
      expect(tree!.root.findAll((i) => i.props.testID === "standard-drinks-note")).toHaveLength(0);
      const glance = tree!.root.findAll((i) => i.props.testID === "recipe-glance")[0];
      expect(String(glance.props.accessibilityLabel)).toMatch(/^Alcohol-free, (?:at least )?\d+ calories$/);
      expect(af.description).not.toMatch(/^(?:vodka|gin|rum|tequila|whiske?y|bourbon|brandy|apple brandy)\b/i);
      // The regular drink still explains standard drinks.
      await act(async () => tree!.unmount());
      await open(ready(regular, "cocktail", { picked: true, bundledId: id }));
      expect(text()).toContain("US standard drinks");
    },
  );
});

describe("Add to log from the recipe page", () => {
  afterEach(() => {
    mocks.log = null;
  });
  it("Undo on the bar takes the entry back out of the log", async () => {
    const { create_portion_log } = await import("../src/log/portionLog");
    const data = new Map<string, string>();
    const log = create_portion_log(
      {
        getItem: async (key) => data.get(key) ?? null,
        setItem: async (key, value) => void data.set(key, value),
        removeItem: async (key) => void data.delete(key),
      },
      "u1",
    );
    mocks.log = log;
    await open(ready(PASTA, "meal", { picked: true }));
    const press_button = async (label: string) =>
      act(async () => {
        const found = tree!.root.findAll((i) => i.props.accessibilityLabel === label && typeof i.props.onPress === "function");
        expect(found.length, label).toBeGreaterThan(0);
        await (found[0].props.onPress as () => Promise<void>)();
      });
    await press_button("Log it");
    await press_button("Log 1 serving");
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(await log.list()).toHaveLength(1);
    await press_button("Undo adding Chicken pasta bake");
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(await log.list()).toHaveLength(0);
    expect(tree!.root.findAll((i) => i.props.accessibilityLabel === "Undo adding Chicken pasta bake")).toHaveLength(0);
  });
});

it("hides the photo caption before it reaches the top controls, and keeps a single link in the version banner", async () => {
  mocks.cover_uri = "https://example.com/cover.jpg";
  await open(ready(GIMLET, "cocktail", { picked: true }));
  expect(text()).toContain("AI-generated image.");
  const scroller = tree!.root.findAll((i) => typeof i.props.onScroll === "function")[0];
  await act(async () => {
    (scroller.props.onScroll as (event: unknown) => void)({ nativeEvent: { contentOffset: { y: 1000 } } });
  });
  expect(text()).not.toContain("AI-generated image.");
  await press("non-alcoholic");
  const banner = tree!.root.findByProps({ testID: "version-banner" });
  expect(banner.findAll((i) => typeof i.props.onPress === "function")).toHaveLength(1);
  expect(tree!.root.findAll((i) => String(i.props.accessibilityLabel).startsWith("Related,"))).toHaveLength(0);
});

it("stacks the version strip at large text sizes and keeps Show regular within its width", async () => {
  mocks.width = 320;
  mocks.font_scale = 3;
  await open(ready(GIMLET, "cocktail", { picked: true }));
  await press("non-alcoholic");
  const banner = tree!.root.findByProps({ testID: "version-banner" });
  expect(banner.props.style).toEqual(
    expect.arrayContaining([expect.objectContaining({ flexDirection: "column", alignItems: "flex-start" })]),
  );
  const regular = banner.findByProps({ accessibilityLabel: "Show the regular recipe" });
  expect(regular.props.style).toMatchObject({ minHeight: 44, maxWidth: "100%", flexShrink: 1 });
  expect(text()).toContain("Alcohol-free version");
  await press("Back to original recipe");
  expect(tree!.root.findAll((i) => i.props.testID === "version-banner")).toHaveLength(0);
});

// Expert polish (emulator findings of 2026-12-12, build 6f938b7).
describe("Premium locks on versions (A1)", () => {
  const bundled = async (id: string) => {
    const { parse_recipe } = await import("../src/recipes/parse");
    const raw = (await import("../src/recipes/collection.json")).default as Record<string, unknown>;
    return parse_recipe(raw[id]);
  };
  const locks = () => tree!.root.findAll((i) => i.props.name === "lock-closed-outline");
  const row = (key: string) => tree!.root.findByProps({ testID: `diet-version-${key}` });
  const open_regular = async (id: string, kind: "meal" | "cocktail") => {
    const regular = await bundled(id);
    mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
      diet === null ? { recipe: regular, already: false } : null,
    );
    await open(ready(regular, kind, { picked: true, bundledId: id }));
  };
  it("shows a Premium member no locks: Version available in the sheet and on the Lighter card", async () => {
    mocks.camera.photosLeft = null;
    await open_regular("butter-chicken", "meal");
    expect(tree!.root.findByProps({ testID: "make-it-lighter" }).props.accessibilityLabel).not.toMatch(/Premium/);
    await open_versions();
    expect(row("vegetarian").props.accessibilityLabel).toMatch(/Version available$/);
    expect(row("vegan").props.accessibilityLabel).toMatch(/Version available$/);
    expect(locks()).toHaveLength(0);
    expect(text()).not.toContain('"Premium"');
  });
  it("shows no lock on the Lighter card while the Lighter version is open", async () => {
    mocks.camera.photosLeft = null;
    await open_regular("butter-chicken", "meal");
    await act(async () => {
      await (tree!.root.findByProps({ testID: "make-it-lighter" }).props.onPress as () => Promise<void>)();
    });
    expect(tree!.root.findByProps({ testID: "make-it-lighter" }).props.accessibilityState).toMatchObject({ selected: true });
    expect(locks()).toHaveLength(0);
  });
  it("shows a free account a lock only on the versions it can't open", async () => {
    mocks.camera.photosLeft = 2;
    await open_regular("butter-chicken", "meal");
    expect(tree!.root.findByProps({ testID: "make-it-lighter" }).props.accessibilityLabel).toMatch(/, Premium$/);
    await open_versions();
    expect(row("vegetarian").props.accessibilityLabel).toMatch(/Premium$/);
    expect(row("vegetarian").findAll((i) => i.props.name === "lock-closed-outline")).toHaveLength(1);
    // Gluten-free and the other diets are free within the allowance: no lock.
    expect(row("gluten-free").findAll((i) => i.props.name === "lock-closed-outline")).toHaveLength(0);
    await act(async () => tree!.unmount());
    // Moscow Mule's Lighter version is one of the free samples, so a free account sees no lock on it.
    await open_regular("moscow-mule", "cocktail");
    expect(tree!.root.findByProps({ testID: "make-it-lighter" }).props.accessibilityLabel).not.toMatch(/Premium/);
    expect(tree!.root.findByProps({ testID: "make-it-lighter" }).findAll((i) => i.props.name === "lock-closed-outline")).toHaveLength(0);
  });
  it("shows no locks while the plan is still loading, asks for it again, and still checks it before opening", async () => {
    mocks.camera.photosLeft = undefined;
    mocks.allowance.mockResolvedValue({ premium: true, free_photos_left: null, free_photos_total: 3 });
    await open_regular("butter-chicken", "meal");
    expect(mocks.refresh_allowance).toHaveBeenCalled();
    expect(locks()).toHaveLength(0);
    await open_versions();
    expect(locks()).toHaveLength(0);
    expect(row("vegetarian").props.accessibilityLabel).toMatch(/Version available$/);
    await act(async () => {
      await (tree!.root.findByProps({ testID: "make-it-lighter" }).props.onPress as () => Promise<void>)();
    });
    expect(mocks.allowance).toHaveBeenCalled();
    expect(mocks.latest).toMatchObject({ recipe: { title: expect.stringMatching(/Lighter/) } });
  });
});

describe("Non-alcoholic in the Diet versions sheet (A2)", () => {
  it("isn't listed for a meal, and is offered only for a drink with alcohol", async () => {
    mocks.camera.photosLeft = null;
    await open(ready(PASTA, "meal", { picked: true }));
    await open_versions();
    expect(tree!.root.findAll((i) => i.props.testID === "diet-version-non-alcoholic")).toHaveLength(0);
    expect(text()).not.toContain("Non-alcoholic");
    await act(async () => tree!.unmount());
    await open(ready(GIMLET, "cocktail", { picked: true }));
    await open_versions();
    expect(tree!.root.findByProps({ testID: "diet-version-non-alcoholic" }).props.accessibilityLabel).toMatch(/Version available$/);
    await act(async () => tree!.unmount());
    const soft = {
      ...GIMLET,
      title: "Lime soda",
      ingredients: GIMLET.ingredients.slice(1),
      cocktail: { ...GIMLET.cocktail!, alcoholic: false },
    };
    await open(ready(soft, "cocktail", { picked: true }));
    await open_versions();
    expect(tree!.root.findByProps({ testID: "diet-version-non-alcoholic" }).props.accessibilityLabel).toMatch(/Already fits$/);
  });
});

describe("the health line under the times (B1)", () => {
  const bundled = async (id: string) => {
    const { parse_recipe } = await import("../src/recipes/parse");
    const raw = (await import("../src/recipes/collection.json")).default as Record<string, unknown>;
    return parse_recipe(raw[id]);
  };
  const glance_text = () =>
    (tree!.root.findAll((i) => i.props.testID === "recipe-glance")[0]?.findAll((i) => typeof i.props.children === "string") ?? [])
      .map((i) => i.props.children as string)
      .join(" · ");
  const order_ok = () => {
    const shown = text();
    const glance = shown.indexOf('"testID":"recipe-glance"');
    expect(glance).toBeGreaterThan(shown.indexOf('"Serves"'));
    expect(glance).toBeLessThan(shown.indexOf('"Diet & allergens"'));
    const make_it = shown.indexOf('"testID":"make-it"');
    if (make_it > -1) expect(glance).toBeLessThan(make_it);
  };
  it("sits right under Prep, Cook and Serves, above Make it, on the regular and the Lighter version, with that version's calories", async () => {
    mocks.camera.photosLeft = null;
    const regular = await bundled("beef-stroganoff");
    mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
      diet === null ? { recipe: regular, already: false } : null,
    );
    await open(ready(regular, "meal", { picked: true, bundledId: "beef-stroganoff" }));
    order_ok();
    const before = glance_text().match(/(\d+) cal/)?.[1];
    expect(before).toBeDefined();
    await act(async () => {
      await (tree!.root.findByProps({ testID: "make-it-lighter" }).props.onPress as () => Promise<void>)();
    });
    order_ok();
    const after = glance_text().match(/(\d+) cal/)?.[1];
    expect(after).toBeDefined();
    expect(Number(after)).toBeLessThan(Number(before));
  });
  it("stays under the times on a vegan version and an alcohol-free version", async () => {
    mocks.camera.photosLeft = null;
    const { parse_recipe } = await import("../src/recipes/parse");
    const variants = (await import("../src/recipes/collectionVariants.json")).default as Record<string, Record<string, unknown>>;
    const regular = await bundled("adas-polo");
    mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
      diet === null
        ? { recipe: regular, already: false }
        : diet === "vegan"
          ? { recipe: parse_recipe(variants["adas-polo"].vegan), already: false }
          : null,
    );
    await open(ready(regular, "meal", { picked: true, bundledId: "adas-polo" }));
    await press("vegan");
    expect(mocks.latest).toMatchObject({ recipe: { title: expect.stringMatching(/vegan/i) } });
    order_ok();
    expect(glance_text()).not.toBe("");
    await act(async () => tree!.unmount());
    mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
      diet === null ? { recipe: GIMLET, already: false } : null,
    );
    await open(ready(GIMLET, "cocktail", { picked: true, bundledId: "gimlet" }));
    await press("non-alcoholic");
    order_ok();
    expect(glance_text()).not.toMatch(/standard drink/);
  });
  it("never keeps a calorie count from another version when the new one has no nutrition yet", async () => {
    mocks.camera.photosLeft = null;
    const regular = await bundled("beef-stroganoff");
    await open(ready(regular, "meal", { picked: true }));
    expect(glance_text()).toMatch(/\d+ cal/);
    mocks.recipe.mockResolvedValue({ recipe: { ...PASTA, title: "Gluten-free stroganoff" }, image: { status: "unavailable", url: null } });
    await press("gluten-free");
    expect(mocks.latest).toMatchObject({ recipe: { title: "Gluten-free stroganoff" } });
    expect(glance_text()).not.toMatch(/\d+ cal/);
  });
});

describe("the header that fades in (B3)", () => {
  const header = () => tree!.root.findByProps({ testID: "recipe-header" });
  const scroll_to = async (y: number) =>
    act(async () => {
      const scroll = tree!.root.findAll((i) => i.type === "ScrollView" && typeof i.props.onScroll === "function")[0];
      (scroll.props.onScroll as (e: unknown) => void)({ nativeEvent: { contentOffset: { y } } });
    });
  const close_buttons = () =>
    tree!.root.findAll((i) => i.props.accessibilityLabel === "Close recipe" && typeof i.props.onPress === "function");
  it("uses round buttons over the photo, then a solid bar with the title once the photo scrolls away, and back", async () => {
    const { motion_mock } = await import("./motionControl");
    motion_mock.timing.mockClear();
    await open(ready(PASTA, "meal", { picked: true }));
    expect(header().props.accessibilityElementsHidden).toBe(true);
    expect(header().props.pointerEvents).toBe("none");
    expect(close_buttons()).toHaveLength(2);
    await scroll_to(400);
    expect(header().props.accessibilityElementsHidden).toBe(false);
    expect(tree!.root.findByProps({ testID: "recipe-header-title" }).props.children).toBe("Chicken pasta bake");
    expect(tree!.root.findByProps({ testID: "recipe-header-title" }).props.numberOfLines).toBe(1);
    // Only the bar's own buttons remain, so nothing floats over the text.
    expect(close_buttons()).toHaveLength(1);
    // Share stays in reach at the top, once.
    expect(share_buttons()).toHaveLength(1);
    expect(motion_mock.timing).toHaveBeenCalled();
    await scroll_to(0);
    expect(header().props.accessibilityElementsHidden).toBe(true);
    expect(close_buttons()).toHaveLength(2);
  });
  it("switches without fading with Reduce motion on", async () => {
    const { motion_mock } = await import("./motionControl");
    motion_mock.reduced = true;
    motion_mock.timing.mockClear();
    try {
      await open(ready(PASTA, "meal", { picked: true }));
      await scroll_to(400);
      expect(header().props.accessibilityElementsHidden).toBe(false);
      expect(motion_mock.timing).not.toHaveBeenCalled();
    } finally {
      motion_mock.reduced = false;
    }
  });
});

// B1-B3 (2026-12-13): Start cooking is the bottom bar's one accent button, after Save; Log it · Plan · Shop · Share are
// one row of icon buttons with their words under the health line; "Add missing to list" sits by the Ingredients
// heading. Each uses the version on screen.
describe("the recipe page's actions", () => {
  const by_spoken = (label: string) =>
    tree!.root.findAll((i) => i.props.accessibilityLabel === label && typeof i.props.onPress === "function");
  const tap = async (label: string) =>
    act(async () => {
      const [found] = by_spoken(label);
      expect(found, label).toBeTruthy();
      await (found.props.onPress as () => Promise<void>)();
    });
  const flat = (style: unknown): Record<string, unknown> =>
    Array.isArray(style)
      ? Object.assign({}, ...style.map(flat))
      : typeof style === "function"
        ? flat((style as (s: { pressed: boolean }) => unknown)({ pressed: false }))
        : ((style as Record<string, unknown>) ?? {});

  it("gives the servings their own line with large text, so Start cooking isn't squeezed beside them", async () => {
    const direction = () => {
      const row = tree!.root.findAll((i) => i.type === "View" && i.props.testID === "recipe-bar")[0];
      return (Object.assign({}, ...[row.props.style].flat(3).filter(Boolean)) as { flexDirection?: string }).flexDirection;
    };
    await open(ready(PASTA, "meal", { picked: true }));
    expect(direction()).toBe("row");
    await act(async () => tree!.unmount());
    mocks.font_scale = 2;
    await open(ready(PASTA, "meal", { picked: true }));
    expect(direction()).toBe("column");
  });

  it("puts Start cooking in the bottom bar after the stepper and Save, as the page's only accent button", async () => {
    const { palette_for } = await import("../src/ui/palette");
    const accent = palette_for("dark").accent;
    await open(ready(PASTA, "meal", { picked: true }));
    const start_buttons = by_spoken("Start cooking");
    expect(start_buttons).toHaveLength(1);
    const order = tree!.root
      .findAll((i) => typeof i.props.onPress === "function" && typeof i.type === "string")
      .map((i) => String(i.props.accessibilityLabel));
    const [fewer, save, start_at] = ["Fewer servings", "Save recipe", "Start cooking"].map((l) => order.indexOf(l));
    expect(fewer).toBeGreaterThan(-1);
    expect(fewer).toBeLessThan(save);
    expect(save).toBeLessThan(start_at);
    // Accent fill only on Start cooking; Save is a neutral outlined button.
    expect(flat(start_buttons[0].props.style).backgroundColor).toBe(accent);
    expect(flat(by_spoken("Save recipe")[0].props.style).backgroundColor).not.toBe(accent);
    await tap("Start cooking");
    expect(mocks.push).toHaveBeenCalledWith({ pathname: "/cook", params: { servings: "4" } });
  });

  it("shows only Log it and Plan as equal icon buttons with their words, with one way to shop and one to share", async () => {
    await open(ready(PASTA, "meal", { picked: true }));
    const row = tree!.root.findByProps({ testID: "recipe-actions" });
    const buttons = row.findAll((i) => i.type === "Pressable" && typeof i.props.onPress === "function");
    expect(buttons.map((b) => b.props.accessibilityLabel)).toEqual(["Log it", "Plan, part of Premium"]);
    expect(by_spoken("Shop")).toHaveLength(0);
    expect(by_spoken("Add missing to list")).toHaveLength(1);
    expect(share_buttons()).toHaveLength(1);
    for (const button of buttons) {
      // An equal share of the row, a 44-point target, and its word visible under the icon.
      const style = flat(button.props.style);
      expect(Number(style.minHeight)).toBeGreaterThanOrEqual(44);
      const word = button.findAll((i) => i.type === "Text")[0].props.children as string;
      expect(String(button.props.accessibilityLabel).startsWith(word)).toBe(true);
    }
    expect(flat(by_spoken("Plan, part of Premium")[0].props.style).flex).toBe(1);
    // Neutral icons (never the accent).
    expect(
      row.findAll((i) => i.type === "Icon").every((icon) => icon.props.color === row.findAll((x) => x.type === "Icon")[0].props.color),
    ).toBe(true);
    expect(by_spoken("Add to log")).toHaveLength(0);
    expect(tree!.root.findAll((i) => i.props.label === "Add missing to shopping list")).toHaveLength(0);
    expect(tree!.root.findAll((i) => i.props.label === "Start cooking")).toHaveLength(0);
    // The row sits under the health line and above Make it.
    const shown = text();
    expect(shown.indexOf('"Log it"')).toBeLessThan(shown.indexOf('"Ingredients"'));
    // "Add missing to list" by the Ingredients heading.
    const link = by_spoken("Add missing to list")[0];
    expect(link.props.accessibilityRole).toBe("button");
  });

  it("logs, plans, shops and shares the version on screen", async () => {
    const { parse_recipe } = await import("../src/recipes/parse");
    const raw = (await import("../src/recipes/collection.json")).default as Record<string, unknown>;
    const regular = parse_recipe(raw["moscow-mule"]);
    const { curated_version } = await import("../src/recipes/curatedVersions");
    const af = curated_version(regular, "non-alcoholic")!;
    mocks.bundled_version.mockImplementation((_id: string, diet: string | null) =>
      diet === null ? { recipe: regular, already: false } : null,
    );
    const { create_shopping_list } = await import("../src/planner/shoppingList");
    const { create_portion_log } = await import("../src/log/portionLog");
    const memory = () => {
      const data = new Map<string, string>();
      return {
        getItem: async (key: string) => data.get(key) ?? null,
        setItem: async (key: string, value: string) => void data.set(key, value),
        removeItem: async (key: string) => void data.delete(key),
      };
    };
    const shopping = create_shopping_list(memory(), "u1");
    const plan = { add: vi.fn(async () => []) };
    mocks.kitchen = { shopping, plan };
    mocks.log = create_portion_log(memory(), "u1");
    mocks.camera.photosLeft = null as unknown as number;
    await open(ready(af, "cocktail", { picked: true, bundledId: "moscow-mule", diet: "non-alcoholic" }));
    // Log it: the existing Add to log sheet, for the alcohol-free version.
    await tap("Log it");
    expect(text()).toContain(`${af.title} · `);
    await tap("Close sheet");
    // The Ingredients link adds the version's ingredients, never the vodka.
    await tap("Add missing to list");
    const names = (await shopping.list()).map((i) => i.name).join(" ");
    expect(names).not.toContain("vodka");
    expect(names.length).toBeGreaterThan(0);
    expect(text()).toContain("to your shopping list");
    await tap("Add missing to list");
    expect(text()).toContain("already on your shopping list");
    // Plan: the add-to-plan chooser, then the version is what's planned.
    await tap("Plan");
    const choose = tree!.root.findAll((i) => String(i.props.label ?? "").startsWith("Add to plan:"))[0];
    await act(async () => (choose.props.onPress as () => void)());
    expect(plan.add).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ recipe: af }));
    // Share sends the version.
    const { Share } = await import("react-native");
    vi.mocked(Share.share).mockResolvedValue({ action: "sharedAction", activityType: undefined });
    await press_share();
    expect(String(vi.mocked(Share.share).mock.calls[0][0].message)).toContain(af.title);
    mocks.log = null;
  });
});
