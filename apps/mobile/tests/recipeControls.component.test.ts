// The recipe screen's share icon (top right), its "Share recipe" button and "Report this recipe", tapped on the whole
// screen as it really is (the sheet, its scroll view, the bottom bar and the real report form), not one by one.
// Nothing is really shared or sent: the share sheet, the alert and the report API are mocks.
import { createRequire } from "node:module";
import { createElement, useEffect, useState, type ComponentType, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import RecipeScreen from "../src/app/recipe";
import { AppProvider, type CurrentRecipe } from "../src/AppContext";
import { create_recipe_requests } from "../src/recipes/recipeRequests";
import type { Recipe } from "../src/recipes/types";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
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
  share: vi.fn(),
  share_async: vi.fn(),
  alert: vi.fn(),
  send_feedback: vi.fn(),
  platform: { OS: "android" },
}));
vi.mock("../src/AppContext", async () => {
  const { createContext: create_context, useContext } = await import("react");
  const Context = create_context<unknown>(null);
  return { AppProvider: Context.Provider, useApp: () => useContext(Context) };
});
const TestProvider = AppProvider as unknown as ComponentType<{ value: unknown; children?: ReactNode }>;
vi.mock("expo-router", () => ({
  useFocusEffect: (fn: () => () => void) => useEffect(fn, [fn]),
  router: { push: vi.fn(), back: vi.fn() },
}));
vi.mock("expo-sharing", () => ({ shareAsync: mocks.share_async }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("@expo/vector-icons", () => ({ Ionicons: "Icon" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Image: "Image",
  TextInput: "TextInput",
  Modal: "Modal",
  ActivityIndicator: "Spinner",
  Alert: { alert: mocks.alert },
  Share: { share: mocks.share },
  Keyboard: { addListener: () => ({ remove: () => undefined }) },
  Platform: mocks.platform,
  StyleSheet: { create: (value: unknown) => value, absoluteFill: {}, hairlineWidth: 1 },
  useWindowDimensions: () => ({ width: 400, height: 800 }),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 16 }) }));
vi.mock("../src/camera/CameraProvider", () => ({ useCamera: () => ({ photosLeft: null }) }));
vi.mock("../src/onboarding/OnboardingProvider", () => ({ useOnboarding: () => ({ values: { diets: [] } }) }));
vi.mock("../src/settings/PreferencesProvider", () => ({ usePreferences: () => ({ busy: false, error: null, values: {} }) }));
vi.mock("../src/recipes/collectionPhotos", () => ({ COLLECTION: [] }));
vi.mock("../src/recipes/bundled", () => ({ bundled_recipe: () => null, bundled_version: () => null }));
vi.mock("../src/recipes/useDishImage", () => ({ useDishImage: () => ({ uri: null, pending: false }) }));
vi.mock("../src/recipes/RateRecipe", () => ({ RateRecipe: () => null }));
vi.mock("../src/tips/TipsProvider", () => ({ useTips: () => ({ is_due: () => false, mark_seen: vi.fn() }) }));
vi.mock("../src/review/useStoreReviewPrompt", () => ({ useStoreReviewPrompt: () => vi.fn() }));

const recipe: Recipe = {
  title: "Chickpea salad",
  description: "A salad",
  servings: 2,
  prep_minutes: 10,
  cook_minutes: 0,
  ingredients: [
    { amount: "1", unit: "can", item: "chickpeas" },
    { amount: "50", unit: "g", item: "feta" },
  ],
  steps: ["Toss."],
  allergens: ["milk"],
  cocktail: null,
  note: "",
};

let tree: Rendered | undefined;
function Harness({ photo }: { photo: string | null }) {
  const [current, set_current] = useState<CurrentRecipe>({
    status: "ready",
    recipe,
    kind: "meal",
    guesses: [{ name: recipe.title, confidence: "high", image: { status: "unavailable", url: null } }],
    selected: 0,
    image: { status: "unavailable", url: null },
    picked: true,
    localPhoto: photo,
    savedId: null,
  });
  const [recipe_requests] = useState(create_recipe_requests);
  const value = {
    recipe_requests,
    current,
    set_current: (next: CurrentRecipe | null) => set_current(next!),
    api: { send_feedback: mocks.send_feedback, allowance: async () => ({ premium: true }) },
    saved: { list: async () => [] },
    ratings: { get: async () => null },
  };
  return createElement(TestProvider, { value }, createElement(RecipeScreen));
}

async function open_screen(photo: string | null = null) {
  await act(async () => {
    tree = create(createElement(Harness, { photo }));
  });
}
/** Every pressable control on screen with this accessibility label, as a person (or a screen reader) finds it. */
const controls = (label: string) =>
  tree!.root.findAllByProps({ accessibilityLabel: label }).filter((node) => typeof node.type === "string" && "onPress" in node.props);
async function tap(node: Instance) {
  await act(async () => {
    await (node.props.onPress as () => unknown)();
  });
}
const tap_label = (label: string) => tap(controls(label)[0]);
const modals = () => tree!.root.findAllByType("Modal");
const text = () => JSON.stringify(tree!.toJSON());

beforeEach(() => {
  vi.resetAllMocks();
  mocks.platform.OS = "android";
  mocks.share.mockResolvedValue({ action: "sharedAction" });
  mocks.send_feedback.mockResolvedValue("id-1");
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  vi.restoreAllMocks();
});

it("has the share icon at the top right and a Share recipe button, and both open the share sheet", async () => {
  await open_screen();
  const share = controls("Share recipe");
  // The round icon in the top bar, and the button near the end of the recipe.
  expect(share).toHaveLength(2);
  for (const control of share) {
    mocks.share.mockClear();
    await tap(control);
    expect(mocks.share).toHaveBeenCalledTimes(1);
    expect(mocks.share.mock.calls[0][0].message).toContain("Chickpea salad");
  }
});

it("shares the serving size on screen", async () => {
  await open_screen();
  await tap_label("More servings");
  await tap(controls("Share recipe")[0]);
  expect(mocks.share.mock.calls[0][0].message).toContain("Serves 3");
});

it("on Android with a photo, asks recipe or photo, and each choice opens its share flow", async () => {
  await open_screen("file:///photo.jpg");
  await tap(controls("Share recipe")[0]);
  expect(mocks.alert).toHaveBeenCalledTimes(1);
  const [title, , buttons] = mocks.alert.mock.calls[0] as [string, string, { text: string; onPress?: () => void }[]];
  expect(title).toBe("Share");
  buttons.find((b) => b.text === "The recipe")!.onPress!();
  expect(mocks.share).toHaveBeenCalledTimes(1);
  mocks.share_async.mockResolvedValue(undefined);
  buttons.find((b) => b.text === "Your photo")!.onPress!();
  expect(mocks.share_async).toHaveBeenCalledWith("file:///photo.jpg", expect.objectContaining({ mimeType: "image/jpeg" }));
});

it("on iPhone with a photo, shares the recipe and the photo together", async () => {
  mocks.platform.OS = "ios";
  await open_screen("file:///photo.jpg");
  await tap(controls("Share recipe")[0]);
  expect(mocks.share).toHaveBeenCalledWith(expect.objectContaining({ url: "file:///photo.jpg" }));
});

it("says so when sharing can't start, whether it fails at once or later, and the screen keeps working", async () => {
  await open_screen();
  mocks.share.mockRejectedValueOnce(new Error("no activity"));
  await tap(controls("Share recipe")[0]);
  expect(mocks.alert).toHaveBeenCalledWith("Couldn't share this recipe", expect.any(String));
  expect(console.warn).toHaveBeenCalled();

  mocks.alert.mockClear();
  mocks.share.mockImplementationOnce(() => {
    throw new Error("ShareModule should be registered on Android.");
  });
  await tap(controls("Share recipe")[1]);
  expect(mocks.alert).toHaveBeenCalledWith("Couldn't share this recipe", expect.any(String));

  // Still usable: servings change and the report form opens.
  await tap_label("More servings");
  expect(text()).toContain("Serves: 3");
  await tap_label("Report this recipe");
  expect(modals()).toHaveLength(1);
});

it("opens the report form from the recipe screen, and Cancel or the backdrop returns to the recipe", async () => {
  await open_screen();
  expect(modals()).toHaveLength(0);
  await tap_label("Report this recipe");
  expect(modals()).toHaveLength(1);
  expect(modals()[0].props.visible).toBe(true);
  await tap_label("Cancel");
  expect(modals()).toHaveLength(0);
  expect(text()).toContain("Chickpea salad");

  await tap_label("Report this recipe");
  await tap_label("Close report");
  expect(modals()).toHaveLength(0);
  // Android's back button closes it the same way.
  await tap_label("Report this recipe");
  await act(async () => (modals()[0].props.onRequestClose as () => void)());
  expect(modals()).toHaveLength(0);
});

it("sends the serving size the person chose with the report", async () => {
  await open_screen();
  await tap_label("More servings");
  await tap_label("More servings");
  await tap_label("Report this recipe");
  await tap_label("Wrong ingredients, steps or allergens");
  await tap(tree!.root.findAllByProps({ label: "Send report" })[0]);
  expect(mocks.send_feedback).toHaveBeenCalledTimes(1);
  const sent = mocks.send_feedback.mock.calls[0][0] as { description: string; report: string };
  expect(sent.report).toBe("inaccurate");
  expect(sent.description).toContain("Servings shown: 4 (recipe written for 2; amounts below are scaled)");
  expect(sent.description).toContain("- 2 can chickpeas");
  expect(sent.description).toContain("- 100 g feta");
  expect(text()).toContain("Thanks for telling us");
});

it("keeps the report form and its answers when sending fails, and the recipe screen keeps working", async () => {
  await open_screen();
  mocks.send_feedback.mockRejectedValueOnce(new Error("offline"));
  await tap_label("Report this recipe");
  await tap_label("Unsafe to follow");
  await tap(tree!.root.findAllByProps({ label: "Send report" })[0]);
  expect(text()).toContain("Your report couldn't be sent");
  expect(modals()).toHaveLength(1);
  await tap(tree!.root.findAllByProps({ label: "Send report" })[0]);
  expect(mocks.send_feedback).toHaveBeenCalledTimes(2);
  expect(text()).toContain("Thanks for telling us");
  await tap_label("More servings");
  expect(text()).toContain("Serves: 3");
});
