// F1 (emulator, 2026-12-13): after planning a meal, adding the plan's ingredients and using the shopping list, no sheet
// would open any more, the keyboard stopped appearing and the back gesture stopped responding. On Android a sheet left
// open behind the app (unmounted with the keyboard up, overlapped by the next one, or left on a screen navigated away
// from) can hold focus while showing nothing. Every sheet now goes through SheetModal: one at a time, the keyboard
// hidden on every close, and every sheet closed when the screen changes. These open and close the real sheets in the
// order that broke, by every way of closing, and check each one opens.
import { createRequire } from "node:module";
import { createElement, useImperativeHandle, useState, type ReactElement, type ReactNode, type RefObject } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Candidate } from "../src/planner/pantryMatch";
import type { Recipe } from "../src/recipes/types";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  findAllByType: (t: unknown) => Instance[];
  findAllByProps: (p: Record<string, unknown>) => Instance[];
};
type Rendered = { root: Instance; unmount: () => void; update: (node: ReactElement) => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const dismiss = vi.hoisted(() => vi.fn());
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("@expo/vector-icons/MaterialCommunityIcons", () => ({ default: "Icon" }));
vi.mock("react-native", async () => {
  const { createElement: h } = await import("react");
  type ListProps = Record<string, unknown> & { data: Candidate[] };
  return {
    View: "View",
    Text: "Text",
    Pressable: "Pressable",
    TextInput: "TextInput",
    ScrollView: "ScrollView",
    ActivityIndicator: "Spinner",
    Modal: "Modal",
    Keyboard: { dismiss, addListener: () => ({ remove: () => undefined }) },
    KeyboardAvoidingView: "KeyboardAvoidingView",
    Platform: { OS: "android" },
    StyleSheet: { create: (v: unknown) => v, hairlineWidth: 1 },
    AccessibilityInfo: { announceForAccessibility: vi.fn(), sendAccessibilityEvent: vi.fn() },
    // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own name
    findNodeHandle: () => null,
    FlatList: (p: ListProps) => {
      const render_item = p["renderItem"] as (x: { item: Candidate }) => ReactNode;
      return h("List", null, ...p.data.map((item) => render_item({ item })));
    },
  };
});
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/haptics", () => ({ tick_haptic: vi.fn() }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: {}, type: {} }),
  useThemedStyles: (f: (c: object) => unknown) => f({}),
  Button: (props: { label: string }) => createElement("Button", props),
  Chip: (props: { label: string }) => createElement("Chip", props),
  Notice: ({ children }: { children: ReactNode }) => createElement("Notice", null, children),
}));
const recipe_named = (title: string) => ({
  title,
  description: "",
  servings: 4,
  prep_minutes: 5,
  cook_minutes: 10,
  ingredients: [],
  steps: [],
  allergens: ["milk"],
  cocktail: null,
  note: "",
});
vi.mock("../src/planner/candidates", () => ({
  library_candidates: () => [{ kind: "meal", recipe: recipe_named("Chana Masala"), bundled_id: "chana-masala" }],
  saved_candidates: () => [],
}));

const { RecipePicker } = await import("../src/planner/RecipePicker");
const { KitchenSheet } = await import("../src/ui/KitchenHeader");
const { LogSheet } = await import("../src/log/LogSheet");
const { DietAllergens } = await import("../src/recipes/DietAllergens");
const { make_it_chips } = await import("../src/recipes/makeIt");
const { close_all_sheets, open_sheet_count } = await import("../src/ui/sheetStack");
const { SheetModal } = await import("../src/ui/SheetModal");

/** createElement for a component whose children are a required prop. */
const el = (component: unknown, props: object, ...children: ReactNode[]) => createElement(component as string, props, ...children);

type Step = "plan" | "menu" | "add-food" | null;

/** The screens' own sheets side by side, as the app shows them: the Plan tab's "Add to Lunch", the list's ⋯ menu, the
 * Log's "Add food or drink", and the recipe page's Diet versions and About allergens (opened by DietAllergens itself). */
function App({ step, set_step }: { step: Step; set_step: (s: Step) => void }) {
  const close = () => set_step(null);
  return createElement(
    "Root",
    null,
    step === "plan" && createElement(RecipePicker, { title: "Add to Lunch, Today", items: [], on_pick: close, on_close: close }),
    step === "menu" &&
      el(
        KitchenSheet,
        { title: "Shopping list actions", on_close: close },
        createElement("Pressable", { accessibilityRole: "button", accessibilityLabel: "Share list", onPress: close }),
      ),
    step === "add-food" &&
      el(
        LogSheet,
        { title: "Add food or drink", close, busy: false, footer: null },
        createElement("TextInput", { accessibilityLabel: "Food or drink" }),
      ),
    createElement(DietAllergens, {
      recipe: recipe_named("Soup") as unknown as Recipe,
      kind: "meal" as const,
      fits: [],
      versions: make_it_chips({
        kind: "meal",
        diets: ["vegan"],
        additions: [],
        lighter: null,
        diet: null,
        addition: null,
        lighter_showing: false,
      }),
      plan: "premium" as const,
      busy: false,
      mine: false,
      on_choose: vi.fn(),
    }),
  );
}

const harness: RefObject<{ set_step: (s: Step) => void } | null> = { current: null };
function Harness() {
  const [step, set_step] = useState<Step>(null);
  useImperativeHandle(harness, () => ({ set_step }), []);
  return createElement(App, { step, set_step });
}

const modals = (tree: Rendered) => tree.root.findAllByType("Modal");
const sheet_titles = (tree: Rendered) =>
  modals(tree).map((m) =>
    m
      .findAllByProps({ accessibilityRole: "header" })
      .map((h) => (h.props as { children?: unknown }).children)
      .join(""),
  );
const press = async (tree: Rendered, label: string, which = 0) => {
  const hit = tree.root.findAllByProps({ accessibilityLabel: label }).filter((n) => typeof n.props["onPress"] === "function");
  await act(async () => (hit[which]!.props["onPress"] as () => void)());
};
/** Android's back gesture: the top sheet's onRequestClose. */
const back = async (tree: Rendered) => {
  const top = modals(tree).at(-1)!;
  await act(async () => (top.props["onRequestClose"] as () => void)());
};

describe("sheets open and close in the order that broke on the emulator", () => {
  beforeEach(() => {
    close_all_sheets();
    dismiss.mockClear();
  });

  it("opens each sheet in turn, by every way of closing, with only one ever open and the keyboard let go each time", async () => {
    let tree!: Rendered;
    await act(async () => {
      tree = create(createElement(Harness));
    });
    expect(modals(tree)).toHaveLength(0);

    for (const close_by of ["action", "close", "back"] as const) {
      // Plan's "Add to Lunch" sheet, then a meal chosen (the action), Cancel, or the back gesture.
      await act(async () => harness.current!.set_step("plan"));
      expect(sheet_titles(tree)).toEqual(["Add to Lunch, Today"]);
      expect(open_sheet_count()).toBe(1);
      if (close_by === "action") await press(tree, "Choose Chana Masala");
      else if (close_by === "close") await press(tree, "Close");
      else await back(tree);
      expect(modals(tree)).toHaveLength(0);
      expect(open_sheet_count()).toBe(0);
      expect(dismiss).toHaveBeenCalled();

      // The list's ⋯ menu, closed by an action in it, its close button, or back.
      dismiss.mockClear();
      await act(async () => harness.current!.set_step("menu"));
      expect(sheet_titles(tree)).toEqual(["Shopping list actions"]);
      if (close_by === "action") await press(tree, "Share list");
      else if (close_by === "close") await press(tree, "Close sheet");
      else await back(tree);
      expect(modals(tree)).toHaveLength(0);
      expect(dismiss).toHaveBeenCalled();

      // The Log's "Add food or drink", with a text box (the keyboard must be let go when it closes).
      dismiss.mockClear();
      await act(async () => harness.current!.set_step("add-food"));
      expect(sheet_titles(tree)).toEqual(["Add food or drink"]);
      if (close_by === "back") await back(tree);
      else await press(tree, "Close sheet");
      expect(modals(tree)).toHaveLength(0);
      expect(dismiss).toHaveBeenCalled();

      // The recipe page's Diet versions, then About allergens.
      await press(tree, "Diet versions");
      expect(sheet_titles(tree)).toEqual(["Diet versions"]);
      if (close_by === "back") await back(tree);
      else await press(tree, "Close sheet");
      expect(modals(tree)).toHaveLength(0);
      await press(tree, "About allergens");
      expect(sheet_titles(tree)).toEqual(["About allergens"]);
      if (close_by === "back") await back(tree);
      else await press(tree, "Close sheet");
      expect(modals(tree)).toHaveLength(0);
      expect(open_sheet_count()).toBe(0);
    }
    await act(async () => tree.unmount());
  });

  it("closes the open sheet when another opens, so two are never on screen at once", async () => {
    let tree!: Rendered;
    await act(async () => {
      tree = create(createElement(Harness));
    });
    await act(async () => harness.current!.set_step("menu"));
    await press(tree, "About allergens");
    expect(sheet_titles(tree)).toEqual(["About allergens"]);
    expect(open_sheet_count()).toBe(1);
    // And the list's ⋯ menu opens again at once afterwards.
    await press(tree, "Close sheet");
    await act(async () => harness.current!.set_step("menu"));
    expect(sheet_titles(tree)).toEqual(["Shopping list actions"]);
    await act(async () => tree.unmount());
    expect(open_sheet_count()).toBe(0);
  });

  it("closes every sheet when the screen changes, and the next sheet still opens", async () => {
    let tree!: Rendered;
    await act(async () => {
      tree = create(createElement(Harness));
    });
    await act(async () => harness.current!.set_step("plan"));
    expect(modals(tree)).toHaveLength(1);
    await act(async () => close_all_sheets());
    expect(modals(tree)).toHaveLength(0);
    expect(dismiss).toHaveBeenCalled();
    await press(tree, "Diet versions");
    expect(sheet_titles(tree)).toEqual(["Diet versions"]);
    await act(async () => tree.unmount());
  });

  it("never closes the sheet another was opened from, and lets go of the keyboard when a sheet unmounts", async () => {
    const outer_close = vi.fn();
    function Nested({ inner }: { inner: boolean }) {
      return el(
        SheetModal,
        { on_close: outer_close },
        createElement("Text", null, "Outer"),
        inner && el(SheetModal, { on_close: vi.fn() }, "Inner"),
      );
    }
    let tree!: Rendered;
    await act(async () => {
      tree = create(createElement(Nested, { inner: false }));
    });
    await act(async () => tree.update(createElement(Nested, { inner: true })));
    expect(outer_close).not.toHaveBeenCalled();
    expect(open_sheet_count()).toBe(2);
    dismiss.mockClear();
    await act(async () => tree.unmount());
    expect(dismiss).toHaveBeenCalled();
    expect(open_sheet_count()).toBe(0);
  });

  it("draws every sheet the same way over the status and navigation bars", async () => {
    let tree!: Rendered;
    await act(async () => {
      tree = create(createElement(Harness));
    });
    for (const step of ["plan", "menu", "add-food"] as const) {
      await act(async () => harness.current!.set_step(step));
      const [modal] = modals(tree);
      expect(modal!.props).toMatchObject({ visible: true, transparent: true, statusBarTranslucent: true, navigationBarTranslucent: true });
    }
    await act(async () => tree.unmount());
  });
});
