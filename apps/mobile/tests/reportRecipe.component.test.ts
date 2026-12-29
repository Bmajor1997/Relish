// "Report this recipe" opens the report form as its own screen (not a pop-up some Android phones never drew), hands it
// the recipe as the person saw it, checks for a reason, sends once, and shows the thank-you back on the recipe.
import { createRequire } from "node:module";
import { createElement, type ComponentType, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppProvider } from "../src/AppContext";
import ReportScreen from "../src/app/report";
import { ReportRecipe } from "../src/recipes/ReportRecipe";
import { report_subject, report_was_sent } from "../src/recipes/reportDraft";

type Instance = {
  findByProps: (p: Record<string, unknown>) => Instance;
  type: unknown;
  props: Record<string, unknown>;
  findAllByType: (t: unknown) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const { send, push, back, can_go_back } = vi.hoisted(() => ({ send: vi.fn(), push: vi.fn(), back: vi.fn(), can_go_back: () => true }));
vi.mock("../src/AppContext", async () => {
  const { createContext: create_context, useContext } = await import("react");
  const Context = create_context<unknown>(null);
  return { AppProvider: Context.Provider, useApp: () => useContext(Context) };
});
const TestProvider = AppProvider as unknown as ComponentType<{ value: unknown; children?: ReactNode }>;
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "1.2.3" } } }));
vi.mock("@expo/vector-icons", () => ({ Ionicons: "Icon" }));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    router: { push, back, canGoBack: can_go_back, replace: vi.fn() },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
vi.mock("react-native", () => ({
  findNodeHandle: vi.fn().mockReturnValue(null),
  AccessibilityInfo: { announceForAccessibility: vi.fn() },
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  TextInput: "TextInput",
  KeyboardAvoidingView: "KeyboardAvoidingView",
  Modal: "Modal",
  Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
  Platform: { OS: "android" },
}));
vi.mock("../src/settings/SettingsUI", () => ({
  SettingsScreen: ({ children }: { children: ReactNode }) => createElement("SettingsScreen", null, children),
}));
vi.mock("../src/ui/theme", () => ({
  Button: "Button",
  Notice: ({ children }: { children: ReactNode }) => createElement("Notice", null, children),
  useTheme: () => ({ type: {}, colors: new Proxy({}, { get: () => "#000" }) }),
}));

let tree: Rendered | undefined;
beforeEach(() => {
  send.mockReset();
  push.mockReset();
  back.mockReset();
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
});
const render = async (node: ReactElement) => {
  await act(async () => {
    tree = create(createElement(TestProvider, { value: { api: { send_feedback: send } } }, node));
  });
};
const tap = async (props: Record<string, unknown>) => {
  await act(async () => {
    await (tree!.root.findByProps(props).props.onPress as () => Promise<void>)();
  });
};
const recipe = { title: "Gimlet", servings: 1, ingredients: [{ amount: "2", unit: "oz", item: "gin" }], steps: [], allergens: [] };

it("opens the report as its own screen, never a pop-up, with the recipe as it was on screen", async () => {
  await render(createElement(ReportRecipe, { kind: "cocktail", dish: "gimlet", recipe: recipe as never, servings: 3 }));
  await tap({ accessibilityLabel: "Report this recipe" });
  expect(push).toHaveBeenCalledWith("/report");
  expect(tree!.root.findAllByType("Modal")).toHaveLength(0);
  expect(report_subject()).toMatchObject({ kind: "cocktail", dish: "gimlet", servings: 3 });
});

it("checks for a reason, sends once with the serving size seen, goes back, and thanks the person on the recipe", async () => {
  send.mockResolvedValue("id-1");
  await render(createElement(ReportScreen));
  // The recipe's own title, not the lowercase dish key the app groups reports by (found on the emulator, 2026-11-30:
  // "Chicken tikka masala" for "Chicken Tikka Masala").
  expect(report_subject()?.recipe?.title).toBe("Gimlet");
  expect(tree!.root.findAllByType("Text").map((t) => t.props.children)).toContain("Gimlet");
  // No reason yet is explained, and nothing is sent.
  await tap({ label: "Send report" });
  expect(JSON.stringify(tree!.toJSON())).toContain("Choose why you're reporting this.");
  expect(send).not.toHaveBeenCalled();
  const reason = tree!.root.findAllByType("Pressable").find((p) => p.props.accessibilityRole === "radio")!;
  await act(async () => (reason.props.onPress as () => void)());
  await tap({ label: "Send report" });
  expect(send).toHaveBeenCalledTimes(1);
  expect(String(send.mock.calls[0][0].description)).toContain("6 oz gin");
  expect(back).toHaveBeenCalledTimes(1);
  expect(report_was_sent({ kind: "cocktail", dish: "gimlet" })).toBe(true);
  await act(async () => tree?.unmount());
  await render(createElement(ReportRecipe, { kind: "cocktail", dish: "gimlet" }));
  expect(JSON.stringify(tree!.toJSON())).toContain("Thanks for telling us.");
});

it("keeps the answers when sending fails, and Cancel goes back without sending", async () => {
  await render(createElement(ReportRecipe, { kind: "meal", dish: "Lasagna" }));
  await tap({ accessibilityLabel: "Report this recipe" });
  await act(async () => tree?.unmount());
  send.mockRejectedValue(new Error("offline"));
  await render(createElement(ReportScreen));
  const reason = tree!.root.findAllByType("Pressable").find((p) => p.props.accessibilityRole === "radio")!;
  await act(async () => (reason.props.onPress as () => void)());
  await tap({ label: "Send report" });
  expect(JSON.stringify(tree!.toJSON())).toContain("Your report couldn't be sent. Please try again.");
  expect(back).not.toHaveBeenCalled();
  expect(report_was_sent({ kind: "meal", dish: "Lasagna" })).toBe(false);
  await tap({ label: "Cancel" });
  expect(back).toHaveBeenCalledTimes(1);
});

it("doesn't go back from another screen when a report finishes after the person already left", async () => {
  await render(createElement(ReportRecipe, { kind: "meal", dish: "Gumbo" }));
  await tap({ accessibilityLabel: "Report this recipe" });
  await act(async () => tree?.unmount());
  let finish: (id: string) => void = () => {};
  send.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  await render(createElement(ReportScreen));
  const reason = tree!.root.findAllByType("Pressable").find((p) => p.props.accessibilityRole === "radio")!;
  await act(async () => (reason.props.onPress as () => void)());
  let sending: Promise<void> | undefined;
  await act(async () => {
    sending = (tree!.root.findByProps({ label: "Send report" }).props.onPress as () => Promise<void>)();
  });
  // They leave the report screen while it is still sending.
  await act(async () => tree?.unmount());
  tree = undefined;
  await act(async () => {
    finish("id-2");
    await sending;
  });
  expect(back).not.toHaveBeenCalled();
  expect(report_was_sent({ kind: "meal", dish: "Gumbo" })).toBe(true);
});

it("reports only the selected pantry result and still allows another result", async () => {
  const first = { kind: "meal" as const, dish: "Pantry identification", result: "Bread, rice" };
  await render(createElement(ReportRecipe, first));
  await tap({ accessibilityLabel: "Report pantry identification" });
  await act(async () => tree?.unmount());
  send.mockResolvedValue("pantry-id");
  await render(createElement(ReportScreen));
  const reason = tree!.root.findAllByType("Pressable").find((p) => p.props.accessibilityRole === "radio")!;
  await act(async () => (reason.props.onPress as () => void)());
  await tap({ label: "Send report" });
  expect(send.mock.calls[0][0].description).toContain("Reported result: Bread, rice");
  expect(report_was_sent(first)).toBe(true);
  expect(report_was_sent({ ...first, result: "Apples" })).toBe(false);
});

it("names the recipe, its drink or meal kind and the numbers when a nutrition estimate is reported", async () => {
  const recipe = {
    title: "Gimlet",
    servings: 1,
    ingredients: [{ amount: "2", unit: "oz", item: "gin" }],
    steps: ["Shake."],
    allergens: [],
  } as unknown as import("../src/recipes/types").Recipe;
  await render(
    createElement(ReportRecipe, { kind: "cocktail", dish: "Nutrition estimate", recipe, servings: 1, result: '{"calories":190}' }),
  );
  await tap({ accessibilityLabel: "Report nutrition estimate" });
  await act(async () => tree?.unmount());
  send.mockResolvedValue("nutrition-id");
  await render(createElement(ReportScreen));
  const reason = tree!.root.findAllByType("Pressable").find((p) => p.props.accessibilityRole === "radio")!;
  await act(async () => (reason.props.onPress as () => void)());
  await tap({ label: "Send report" });
  const { title, description } = send.mock.calls.at(-1)![0];
  expect(title).toBe("AI content report: Nutrition estimate for Gimlet");
  expect(description).toContain("(drink)");
  expect(description).toContain("2 oz gin");
  expect(description).toContain('Reported result: {"calories":190}');
});

it("says which dish a photo was matched to when the recipe has another title", async () => {
  const recipe = { title: "Thai Pork Larb Salad", servings: 2, ingredients: [], steps: [], allergens: [] };
  await render(
    createElement(ReportRecipe, {
      kind: "meal",
      dish: "larb",
      recipe: recipe as unknown as import("../src/recipes/types").Recipe,
      servings: 2,
    }),
  );
  await tap({ accessibilityLabel: "Report this recipe" });
  await act(async () => tree?.unmount());
  send.mockResolvedValue("larb-id");
  await render(createElement(ReportScreen));
  const reason = tree!.root.findAllByType("Pressable").find((p) => p.props.accessibilityRole === "radio")!;
  await act(async () => (reason.props.onPress as () => void)());
  await tap({ label: "Send report" });
  const { title, description } = send.mock.calls.at(-1)![0];
  expect(title).toBe("AI content report: Thai Pork Larb Salad");
  expect(description).toContain("Matched dish: larb");
});
