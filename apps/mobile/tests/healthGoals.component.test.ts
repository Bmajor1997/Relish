// "What would you like more of?" in the first-launch tour: a skippable step after the diet question, where any number
// of goals can be chosen and "None of these" (the default) clears them.
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  findByProps: (props: Record<string, unknown>) => Instance;
  findAllByProps: (props: Record<string, unknown>) => Instance[];
  findAllByType: (type: unknown) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, __DEV__: false });

const mocks = vi.hoisted(() => ({ update: vi.fn(), goals: [] as string[] }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Image: "Image",
  Modal: "Modal",
  Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
  Platform: { OS: "android" },
  StyleSheet: { create: (value: unknown) => value, absoluteFill: {}, hairlineWidth: 1 },
  useWindowDimensions: () => ({ width: 360, height: 640 }),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 16 }) }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("expo-camera", () => ({ useCameraPermissions: () => [null, vi.fn()] }));
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
vi.mock("../src/ui/StartScreen", () => ({
  StartScreen: ({ children }: { children: ReactNode }) => createElement("Start", null, children),
}));
vi.mock("../src/ui/theme", () => {
  const palette = new Proxy({}, { get: () => "#000000" });
  return {
    Button: "Button",
    fonts: {},
    useTheme: () => ({ type: {}, colors: palette }),
    useThemedStyles: (make: (p: unknown) => unknown) => make(palette),
  };
});
vi.mock("../src/onboarding/OnboardingProvider", () => ({
  useOnboarding: () => ({
    loaded: true,
    values: { done: false, interest: "both", diets: [], entry: "create", goals: mocks.goals, show_calories: true },
    update: mocks.update,
  }),
}));
vi.mock("../src/paywall/Paywall", () => ({ Paywall: () => null }));

let tree: Rendered | undefined;
const shown = () => JSON.stringify(tree!.toJSON());
const tap = async (label: string) => {
  await act(async () => (tree!.root.findByProps({ accessibilityLabel: label }).props.onPress as () => void)());
};
const next = async () => {
  await act(async () => (tree!.root.findAllByType("Button").find((b) => b.props.label === "Next")!.props.onPress as () => void)());
};
beforeEach(() => {
  mocks.update.mockReset();
  mocks.goals = [];
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
});

describe("the goals question in the tour", () => {
  it("comes after the diet question, can be answered with several goals, and can be skipped", async () => {
    const { OnboardingTour } = await import("../src/onboarding/OnboardingTour");
    await act(async () => {
      tree = create(createElement(OnboardingTour));
    });
    await tap("Get started");
    await next(); // See it work
    await next(); // What are you here for?
    expect(shown()).toContain("How do you eat?");
    await next();
    expect(shown()).toContain("What would you like more of?");
    expect(tree!.root.findByProps({ accessibilityRole: "progressbar" }).props.accessibilityLabel).toBe("Step 4 of 6");
    const box = (label: string) => tree!.root.findByProps({ accessibilityLabel: label, accessibilityRole: "checkbox" });
    expect(box("None of these").props.accessibilityState).toEqual({ checked: true });
    for (const label of ["More vegetables", "More protein", "Less sugar", "Fewer drinks", "Quicker home cooking"])
      expect(box(label).props.accessibilityState).toEqual({ checked: false });
    await tap("More vegetables");
    expect(mocks.update).toHaveBeenLastCalledWith({ goals: ["more-vegetables"] });
    mocks.goals = ["more-vegetables"];
    await act(async () => {
      tree = create(createElement(OnboardingTour));
    });
    // A second goal adds to the first; "None of these" clears them.
    await tap("Get started");
    for (let i = 0; i < 3; i++) await next();
    await tap("Less sugar");
    expect(mocks.update).toHaveBeenLastCalledWith({ goals: ["more-vegetables", "less-sugar"] });
    await tap("None of these");
    expect(mocks.update).toHaveBeenLastCalledWith({ goals: [] });
    // Skip still finishes the tour from this step.
    await tap("Skip the intro");
    expect(mocks.update).toHaveBeenLastCalledWith({ done: true, entry: "create" });
  });
});
