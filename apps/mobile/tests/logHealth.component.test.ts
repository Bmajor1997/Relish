// The log's healthier parts: protein, fiber, fruit and veg and water under the daily tracker, "+ 1 glass" with Undo,
// the Monday-to-Sunday look-back in plain facts, calorie goals kept between 1,200 and 6,000, the disclaimer in the ⓘ
// sheet, and "Show calories" off leaving no calories anywhere in the log.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { motion_mock } from "./motionControl";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  findAllByProps: (p: Record<string, unknown>) => Instance[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  back: vi.fn(),
  navigate: vi.fn(),
  params: {} as Record<string, string>,
  app: {} as Record<string, unknown>,
  premium: true,
  scheme: "dark" as "light" | "dark",
}));
vi.mock("expo-router", () => ({
  router: { push: mocks.push, back: mocks.back, navigate: mocks.navigate },
  useLocalSearchParams: () => mocks.params,
  useFocusEffect: (fn: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react") as typeof import("react");
    useEffect(() => fn(), [fn]);
  },
}));
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method names
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => undefined, localUri: "file:///cover.jpg" }) } }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native", () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method name
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
  Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
  Platform: { OS: "android" },
  View: "View",
  AccessibilityInfo: { announceForAccessibility: vi.fn() },
  Text: "Text",
  TextInput: "TextInput",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Modal: "Modal",
  ActivityIndicator: "Spinner",
  StyleSheet: { create: (v: unknown) => v },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/theme", async () => {
  const { createElement: h } = await import("react");
  const { DARK_COLORS, LIGHT_COLORS } = await import("../src/ui/palette");
  const palette = () => (mocks.scheme === "dark" ? DARK_COLORS : LIGHT_COLORS);
  return {
    useTheme: () => ({ colors: palette(), type: {} }),
    useThemedStyles: (f: (c: object) => unknown) => f(palette()),
    Button: ({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) =>
      h("Pressable", { accessibilityLabel: label, onPress, disabled, testID: `button:${label}` }, h("Text", null, label)),
    Chip: ({
      label,
      onPress,
      onLongPress,
      selected,
      accessibility_label,
    }: {
      label: string;
      onPress: () => void;
      onLongPress?: () => void;
      selected?: boolean;
      accessibility_label?: string;
    }) =>
      h(
        "Pressable",
        {
          accessibilityLabel: accessibility_label ?? label,
          onPress,
          onLongPress,
          accessibilityState: { selected: Boolean(selected) },
          testID: `chip:${label}`,
        },
        h("Text", null, label),
      ),
    Notice: ({ children }: { children: string }) => h("Text", null, children),
  };
});
vi.mock("../src/AppContext", () => ({ useApp: () => mocks.app }));
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: mocks.premium, require_premium: async () => true }) }));

const recipes = (await import("../src/recipes/collection.json")).default as unknown as Record<string, unknown>;
const { parse_recipe } = await import("../src/recipes/parse");
const { create_portion_log, local_at, weekly_goal_storage_name } = await import("../src/log/portionLog");
type LogEntry = import("../src/log/portionLog").LogEntry;
const { LogView } = await import("../src/log/LogView");
const { OnboardingContext } = await import("../src/onboarding/onboardingContext");
const { DEFAULT_ONBOARDING } = await import("../src/onboarding/onboarding");
const { NUTRITION_DISCLAIMER } = await import("../src/health/copy");
const { LOW_GOAL_MESSAGE } = await import("../src/health/logFacts");
const { ManualLogForm } = await import("../src/log/ManualLogForm");
const { AddToLog } = await import("../src/log/AddToLog");
const { default: LogEntryScreen } = await import("../src/app/log-entry");
const CHANA = parse_recipe(recipes["chana-masala"]);
function memory_storage() {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
}
const press = async (tree: Rendered, label: string) => {
  const found = tree.root
    .findAllByProps({ accessibilityLabel: ["Drink", "Food"].includes(label) ? `${label}, tab, ${label === "Food" ? 1 : 2} of 2` : label })
    .filter((i) => typeof i.props.onPress === "function");
  expect(found.length, label).toBeGreaterThan(0);
  await act(async () => (found[0].props.onPress as () => void)());
};
const type_into = async (tree: Rendered, label: string, value: string) => {
  const input = tree.root.findAllByProps({ accessibilityLabel: label }).find((node) => typeof node.props.onChangeText === "function")!;
  await act(async () => (input.props.onChangeText as (text: string) => void)(value));
};
const render = async (node: ReactElement) => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(node);
  });
  return tree;
};

const with_settings = (show_calories: boolean, water_glass_fl_oz: 8 | 12 | 16 = 8) =>
  createElement(
    OnboardingContext.Provider,
    { value: { loaded: true, values: { ...DEFAULT_ONBOARDING, done: true, show_calories, water_glass_fl_oz }, update: () => {} } },
    createElement(LogView),
  );
const text = (tree: Rendered) => JSON.stringify(tree.toJSON());
const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));

beforeEach(() => {
  mocks.push.mockReset();
  mocks.params = {};
});

async function a_logged_day() {
  const log = create_portion_log(memory_storage(), "u1");
  mocks.app = { log, set_current: vi.fn() };
  const now = local_at(new Date());
  await log.add({ kind: "meal", recipe: CHANA, version: "Regular", amount: 1, at: now, bundled_id: "chana-masala" });
  await log.add_manual({
    kind: "meal",
    name: "Chicken salad",
    at: now,
    calories: 400,
    estimated: true,
    extras: { protein_g: 30, fiber_g: 4, fruit_veg_servings: 2 },
  });
  return log;
}

it("shows today's macros, then the rest and water under Show all nutrition, and + 1 glass with Undo", async () => {
  const log = await a_logged_day();
  const tree = await render(with_settings(true));
  await settle();
  const macros = String(tree.root.findAllByProps({ testID: "log-macros" })[0].props.accessibilityLabel);
  expect(macros).toMatch(/^Today: Protein \d+ grams, Carbs .+, Fat .+$/);
  expect(Number(/Protein (\d+) grams/.exec(macros)![1])).toBeGreaterThan(30);
  expect(tree.root.findAllByProps({ testID: "log-extras" })).toHaveLength(0);
  await press(tree, "Show all nutrition");
  const row = tree.root.findAllByProps({ testID: "log-extras" })[0];
  const label = String(row.findAllByProps({ accessible: true })[0].props.accessibilityLabel);
  expect(label).toMatch(/^Today: Sugar .+, Fiber \d+ grams, Saturated fat .+, Sodium .+, Fruit and veg [\d.]+ servings?, Water 0 glasses$/);
  const glass = tree.root.findAllByProps({ accessibilityLabel: "Add a glass of water" })[0];
  expect(glass.props.accessibilityRole).toBe("button");
  expect(glass.props.accessibilityHint).toBe("Adds 8 fl oz to today. You can undo it.");
  await press(tree, "Add a glass of water");
  await press(tree, "Add a glass of water");
  const today = local_at(new Date()).slice(0, 10);
  expect(await log.water([today])).toEqual({ [today]: 2 });
  expect(text(tree)).toContain("Water 2 glasses");
  expect(text(tree)).toContain("Added a glass of water");
  await press(tree, "Undo adding a glass of water");
  expect(await log.water([today])).toEqual({ [today]: 1 });
  expect(text(tree)).toContain("Water 1 glass");
  // The weekly summary lives on Home on Sundays now: no weekly panel, card or link in the Log.
  expect(tree.root.findAllByProps({ accessibilityLabel: "This week" })).toHaveLength(0);
  expect(tree.root.findAll((i) => i.props.accessibilityRole === "header" && i.props.children === "Weekly summary")).toHaveLength(0);
  const facts = JSON.stringify((tree.toJSON() as object) ?? {});
  expect(facts).not.toMatch(/You logged something on|week-look-back|week-chart|See your weekly summary/);
  expect(facts).not.toMatch(/streak|score|grade|great job|well done|bad|cheat/i);
});

it("keeps water logged before a glass-size change at its own size", async () => {
  await a_logged_day();
  const small = await render(with_settings(true, 8));
  await settle();
  await press(small, "Show all nutrition");
  await press(small, "Add a glass of water");
  await press(small, "Add a glass of water");
  expect(text(small)).toContain("2 glasses (16 fl oz)");
  await act(async () => small.unmount());
  const large = await render(with_settings(true, 16));
  await settle();
  await press(large, "Show all nutrition");
  expect(text(large)).toContain("2 glasses (16 fl oz)");
  await press(large, "Add a glass of water");
  expect(text(large)).toContain("3 glasses (32 fl oz)");
  await press(large, "Undo adding a glass of water");
  expect(text(large)).toContain("2 glasses (16 fl oz)");
});

it("puts today in one card, calories first, then Add food or drink and the entries, with no weekly panel", async () => {
  await a_logged_day();
  const tree = await render(with_settings(true, 12));
  await settle();
  await press(tree, "Show all nutrition");
  const card = tree.root.findAllByProps({ testID: "log-today" })[0];
  const card_text = JSON.stringify(
    card
      .findAll(() => true)
      .map((i) => i.props.children)
      .filter((c) => typeof c === "string"),
  );
  expect(card_text).not.toContain("Calories");
  expect(card.findAllByProps({ testID: "log-extras" })).toHaveLength(1);
  expect(card.findAllByProps({ testID: "log-macros" })).toHaveLength(1);
  expect(
    card.findAll((i) => i.props.accessibilityRole === "progressbar" || i.props.accessibilityLabel === "Add a glass of water").length,
  ).toBeGreaterThan(0);
  expect(tree.root.findAllByProps({ accessibilityLabel: "Add a glass of water" })[0].props.accessibilityHint).toBe(
    "Adds 12 fl oz to today. You can undo it.",
  );
  const all = text(tree);
  const order = ['"Today"', "Add food or drink", "Chicken salad"].map((t) => all.indexOf(t));
  expect(order.every((i) => i >= 0)).toBe(true);
  expect(all).not.toContain("Weekly summary");
  expect([...order].sort((a, b) => a - b)).toEqual(order);
});

it("with calories off, the Today card leads with Protein, Carbs and Fat, and Show all nutrition still works", async () => {
  await a_logged_day();
  const tree = await render(with_settings(false));
  await settle();
  const card = tree.root.findAllByProps({ testID: "log-today" })[0];
  const lead = card.findAll((i) => typeof i.props.testID === "string" && /^(log-macros|calorie-bar)$/.test(i.props.testID as string));
  expect(lead.map((i) => i.props.testID)).toEqual(["log-macros"]);
  expect(String(lead[0].props.accessibilityLabel)).toMatch(/^Today: Protein \d+ grams, Carbs/);
  await press(tree, "Show all nutrition");
  expect(tree.root.findAllByProps({ testID: "log-extras" })).toHaveLength(1);
  await press(tree, "Hide nutrition");
  expect(tree.root.findAllByProps({ testID: "log-extras" })).toHaveLength(0);
  expect(
    JSON.stringify(
      card
        .findAll(() => true)
        .map((i) => i.props.children)
        .filter((c) => typeof c === "string"),
    ),
  ).not.toMatch(/calorie/i);
});

it("keeps calorie goals between 1,200 and 6,000 without changing the last goal", async () => {
  const log = await a_logged_day();
  await log.set_goal(2000);
  const tree = await render(with_settings(true));
  await settle();
  await press(tree, "Edit goal");
  await type_into(tree, "Daily calorie goal", "1000");
  await press(tree, "Save goal");
  expect(text(tree)).toContain(LOW_GOAL_MESSAGE);
  expect(await log.get_goal()).toBe(2000);
  await type_into(tree, "Daily calorie goal", "7000");
  await press(tree, "Save goal");
  expect(text(tree)).toContain("Choose a goal of 6,000 calories or less.");
  expect(await log.get_goal()).toBe(2000);
  await type_into(tree, "Daily calorie goal", "1800");
  await press(tree, "Save goal");
  expect(await log.get_goal()).toBe(1800);
  expect(() => log.set_goal(900)).toThrow("Choose a goal from 1,200 to 6,000 calories.");
  expect(await log.get_goal()).toBe(1800);
});

it("puts the disclaimer in the ⓘ sheet", async () => {
  await a_logged_day();
  const tree = await render(with_settings(true));
  await settle();
  expect(text(tree)).not.toContain(NUTRITION_DISCLAIMER);
  await press(tree, "About this section");
  expect(text(tree)).toContain(NUTRITION_DISCLAIMER);
});

it("with Show calories off, the log says nothing about calories and still shows protein, fiber, fruit and veg and water", async () => {
  const log = await a_logged_day();
  await log.set_goal(2000);
  const tree = await render(with_settings(false));
  await settle();
  await press(tree, "Show all nutrition");
  const all = text(tree);
  expect(all).not.toMatch(/calorie/i);
  expect(all).toContain("Protein");
  expect(all).toContain("Carbs");
  expect(all).toContain("Fiber");
  expect(all).toContain("Fruit and veg");
  expect(all).toContain("Water");
  expect(tree.root.findAllByProps({ accessibilityRole: "progressbar" })).toHaveLength(0);
});

it("carries the estimate's extras into a typed entry, scaled to the portion", async () => {
  const { estimate_extras, parse_estimate } = await import("../src/log/estimate");
  const answer = parse_estimate({
    items: [
      {
        name: "a",
        quantity: 1,
        unit: "bowl",
        grams_or_ml: 300,
        calories: 300,
        protein_g: 20,
        fiber_g: 6,
        fruit_veg_servings: 2,
        confidence: "medium",
      },
      { name: "b", quantity: 1, unit: "slice", grams_or_ml: 30, calories: 80, protein_g: 3, fiber_g: null, confidence: "medium" },
    ],
    total_calories: 380,
    understood_as: "a, b",
  });
  const extras = estimate_extras(answer, 0.5);
  expect(extras).toMatchObject({ protein_g: 11.5, fiber_g: null, fruit_veg_servings: null, carbs_g: null, fat_g: null });
  expect(() => parse_estimate({ ...answer, items: [{ ...answer.items[0], protein_g: -1 }], total_calories: 300 })).toThrow();
  expect(() => parse_estimate({ ...answer, items: [{ ...answer.items[0], fiber_g: 1e6 }], total_calories: 300 })).toThrow();
});

const calories_off = (node: ReactElement) =>
  createElement(
    OnboardingContext.Provider,
    { value: { loaded: true, values: { ...DEFAULT_ONBOARDING, done: true, show_calories: false }, update: () => {} } },
    node,
  );

it("with Show calories off, the Add food or drink form shows protein, fiber and fruit and veg instead of calories", async () => {
  const log = create_portion_log(memory_storage(), "u1");
  const calorie_estimate = vi.fn(async () => ({
    items: [
      {
        name: "turkey sandwich",
        quantity: 1,
        unit: "sandwich",
        grams_or_ml: 250,
        calories: 420,
        protein_g: 28,
        fiber_g: 5,
        fruit_veg_servings: 1,
        confidence: "medium",
      },
    ],
    total_calories: 420,
    understood_as: "1 sandwich turkey sandwich",
  }));
  mocks.app = { log, set_current: vi.fn(), api: { calorie_estimate }, user: { uid: "u1" } };
  const tree = await render(with_settings(false));
  await settle();
  await press(tree, "Add food or drink");
  await type_into(tree, "What did you have?", "turkey sandwich");
  await act(async () => new Promise((r) => setTimeout(r, 700)));
  await settle();
  expect(calorie_estimate).toHaveBeenCalled();
  const shown = text(tree);
  expect(shown).toContain("About 28 g protein · 5 g fiber · 1 serving of fruit and veg");
  expect(shown).not.toMatch(/calorie/i);
  expect(tree.root.findAllByProps({ accessibilityLabel: "Edit calories" })).toHaveLength(0);
});

it("with Show calories off, Add to log and an entry's own page leave calories out", async () => {
  const log = create_portion_log(memory_storage(), "u1");
  mocks.app = { log, set_current: vi.fn() };
  const add = await render(calories_off(createElement(AddToLog, { kind: "meal", recipe: CHANA, diet: null, bundled_id: "chana-masala" })));
  await press(add, "Add to log");
  expect(text(add)).not.toMatch(/calorie/i);
  expect(text(add)).toMatch(/About \d+ g protein/);
  add.unmount();
  await a_logged_day();
  const entries = await (mocks.app.log as typeof log).list();
  for (const entry of entries) {
    mocks.params = { id: entry.id };
    const page = await render(calories_off(createElement(LogEntryScreen)));
    await settle();
    expect(text(page)).toContain(entry.manual ? entry.name : entry.recipe.title);
    expect(text(page)).not.toMatch(/calorie/i);
    page.unmount();
  }
});

it("visibly marks unknown and partial daily nutrients instead of showing complete zero totals", async () => {
  const log = create_portion_log(memory_storage(), "unknown-details");
  mocks.app = { log, set_current: vi.fn() };
  const at = local_at(new Date());
  await log.add_manual({ kind: "meal", name: "Older entry", calories: 100, at });
  const screen = await render(with_settings(true));
  await settle();
  await press(screen, "Show all nutrition");
  expect(screen.root.findAllByProps({ testID: "log-extras" })[0]).toBeDefined();
  // Nothing logged knows it: "—" (read as "not known"), never "0 g".
  expect(text(screen)).toContain("—");
  expect(text(screen)).not.toMatch(/"0 g"/);
  expect(String(screen.root.findAllByProps({ testID: "log-macros" })[0].props.accessibilityLabel)).toContain("Protein not known");
  await act(async () => {
    await log.add_manual({
      kind: "meal",
      name: "Known entry",
      calories: 200,
      at,
      extras: { protein_g: 20, fiber_g: 5, fruit_veg_servings: 1 },
    });
  });
  await settle();
  expect(text(screen)).toContain("At least 20 g (partial)");
  expect(text(screen)).toContain("At least 5 g (partial)");
  await act(async () => screen.unmount());
});

it("omits nutrient and calorie minimums from unqualified weekly averages", async () => {
  const log = create_portion_log(memory_storage(), "minimums");
  mocks.app = { log, set_current: vi.fn() };
  const { log_entry_for } = await import("../src/log/logEntry");
  await log.add(
    log_entry_for("meal", parse_recipe(recipes["beef-wellington"]), {
      diet: null,
      amount: 1,
      at: local_at(new Date()),
    }),
  );
  const screen = await render(with_settings(true));
  await settle();
  expect(text(screen)).not.toMatch(/Calories: about|Protein: about|Fiber: about/);
  expect(text(screen)).toContain("—");
  await act(async () => screen.unmount());
});

it("splits the calorie ring into colored arcs by source, with a legend of amounts and shares and one sentence for screen readers", async () => {
  const log = create_portion_log(memory_storage(), "bar");
  mocks.app = { log, set_current: vi.fn() };
  const at = local_at(new Date());
  await log.set_goal(2000);
  await log.add_manual({
    kind: "meal",
    name: "Burrito bowl",
    at,
    calories: 477,
    estimated: true,
    extras: { protein_g: 34, carbs_g: 81, fat_g: 1, fiber_g: 9, fruit_veg_servings: 1, sugar_g: 6 },
  });
  // Wine: 4 g of carbs (16 calories); the rest is alcohol, which goes in Other.
  await log.add_manual({
    kind: "cocktail",
    name: "Glass of wine",
    at,
    calories: 120,
    extras: { protein_g: 0, carbs_g: 4, fat_g: 0, fiber_g: 0, fruit_veg_servings: 0 },
  });
  motion_mock.reduced = true;
  onTestFinished(() => {
    motion_mock.reduced = false;
  });
  const tree = await render(with_settings(true));
  await settle();
  const bar = tree.root.findAllByProps({ testID: "calorie-bar" })[0];
  expect(bar.props.accessibilityRole).toBe("progressbar");
  // A short name as the label and the sentence as the value, so a screen reader says the sentence once, not twice.
  expect(bar.props.accessibilityLabel).toBe("Daily calorie goal");
  expect((bar.props.accessibilityValue as { text: string }).text).toBe(
    "597 of 2,000 calories. Protein 34 grams, carbs 85 grams, fat 1 gram, other 112 calories from other or unknown sources.",
  );
  // (Reduce motion is on here, so the ring is drawn in full at once; macroRing.component.test.ts checks the sweep.)
  // A ring of colored arcs, one per source, drawn longest first so each boundary is the next arc's rounded end.
  const arcs = bar.findAll((i) => typeof i.props.testID === "string" && (i.props.testID as string).startsWith("ring-"));
  expect(arcs.map((i) => i.props.testID)).toEqual(["ring-other", "ring-fat", "ring-carbs", "ring-protein"]);
  // The longest arc ends at today's share of the goal (with its round caps inside that length), and no divider lines.
  const { arc_dash } = await import("../src/log/MacroRing");
  const dash = (i: Instance) => (i.props.animatedProps as { strokeDasharray: number[] }).strokeDasharray;
  expect(dash(arcs[0])[0]).toBeCloseTo(arc_dash(597 / 2000).length, 3);
  expect(arcs.every((i) => i.props.strokeLinecap === "round" && i.props.borderRightWidth === undefined)).toBe(true);
  // The center says how much of the goal today is.
  expect(text(tree)).toContain("30%");
  // The legend shows each color's name and number; the bar's sentence already says them, so screen readers skip it.
  const legend = tree.root.findAllByProps({ testID: "log-macros" })[0];
  expect(legend.props.importantForAccessibility).toBe("no-hide-descendants");
  expect(text(tree)).toContain("34 g");
  expect(text(tree)).toContain("112 cal");
  // Each color's share of the calories eaten sits under its amount: 136 of 597 calories is protein.
  expect(tree.root.findAllByProps({ testID: "share-protein" })[0].props.children).toBe("23%");
  // Sugar is never its own arc.
  expect(arcs.some((i) => i.props.testID === "ring-sugar")).toBe(false);
  // Dots only for the macros in the ring, on every one of them (D4)…
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  const dotted = (node: { findAll: (f: (i: { props: Record<string, unknown> }) => boolean) => unknown[] }) =>
    node.findAll((i) => (i.props.style as { borderRadius?: number }[] | undefined)?.[0]?.borderRadius === 5).length;
  for (const key of ["protein", "carbs", "fat"]) expect(dotted(tree.root.findAllByProps({ testID: `macro-${key}` })[0]), key).toBe(1);
  await press(tree, "Show all nutrition");
  expect(tree.root.findAllByProps({ testID: "nutrient-sugar_g" })).toHaveLength(1);
  // Daily nutrient markers do not invent additional calorie arcs.
  expect(dotted(tree.root.findAllByProps({ testID: "log-extras" })[0])).toBe(6);
  // Under the total: what's left of the goal (the total itself is the line above), and "of goal" in normal small text.
  expect(text(tree)).toContain("About 1,403 to go");
  expect(text(tree)).not.toContain("left of");
  expect(text(tree)).toContain('"of goal"');
  expect(text(tree)).not.toContain("OF GOAL");
});

it("edits one daily goal from the Today card, with no Daily | Weekly choice (D1)", async () => {
  const log = await a_logged_day();
  await log.set_goal(2000);
  const tree = await render(with_settings(true));
  await settle();
  await press(tree, "Edit goal");
  expect(tree.root.findAll((i) => i.props.accessibilityRole === "tab")).toHaveLength(0);
  expect(tree.root.findAllByProps({ accessibilityLabel: "Weekly calorie goal" })).toHaveLength(0);
  const daily = tree.root.findAll(
    (i) => i.props.accessibilityLabel === "Daily calorie goal" && typeof i.props.onChangeText === "function",
  )[0];
  expect(daily.props.value).toBe("2000");
  expect(daily.props.selectTextOnFocus).toBe(true);
  await type_into(tree, "Daily calorie goal", "900");
  await press(tree, "Save goal");
  expect(text(tree)).toContain(LOW_GOAL_MESSAGE);
  expect(await log.get_goals()).toEqual({ daily: 2000 });
  await type_into(tree, "Daily calorie goal", "1800");
  await press(tree, "Save goal");
  expect(await log.get_goals()).toEqual({ daily: 1800 });
  expect(tree.root.findAllByProps({ testID: "calorie-bar" })).toHaveLength(1);
  expect(text(tree)).not.toMatch(/This week: /);
});

it("says what's to go, or how far over, beside the ring (D3)", async () => {
  const log = create_portion_log(memory_storage(), "over");
  mocks.app = { log, set_current: vi.fn() };
  await log.set_goal(1200);
  await log.add_manual({ kind: "meal", name: "Feast", at: local_at(new Date()), calories: 1350 });
  const tree = await render(with_settings(true));
  await settle();
  const remainder = tree.root.findAllByProps({ testID: "calorie-remainder" })[0];
  expect(remainder.props.children).toBe("150 over");
  await act(async () => tree.unmount());
});

it("draws Home's Sunday summary chart Sunday to Saturday, with the goal line and protein when calories are hidden", async () => {
  const { WeekChart } = await import("../src/log/LogExtras");
  const { previous_week, week_summary } = await import("../src/health/weekSummary");
  const days = previous_week(new Date(2026, 11, 13, 9));
  const entries = [
    {
      id: "a",
      kind: "meal",
      manual: true,
      name: "Chicken salad",
      at: "2026-12-09T12:30",
      calories: 600,
      extras: { protein_g: 40, fiber_g: 4, fruit_veg_servings: 2 },
    },
  ] as LogEntry[];
  const draw = async (show_calories: boolean) => {
    const { chart } = week_summary(entries, {}, days, { goal: 2000, show_calories });
    return render(createElement(WeekChart, { ...chart }));
  };
  const tree = await draw(true);
  const chart = tree.root.findAllByProps({ testID: "week-chart" })[0];
  const labels = chart.findAll((i) => i.props.accessible === true).map((i) => String(i.props.accessibilityLabel));
  expect(labels).toHaveLength(7);
  expect(labels[0]).toBe("Sunday, nothing logged");
  expect(labels[3]).toBe("Wednesday, 600 calories, under goal");
  expect(labels[6]).toBe("Saturday, nothing logged");
  // Last week is all in the past: no "today" bar and no "not yet".
  expect(chart.findAllByProps({ testID: "week-bar-today" })).toHaveLength(0);
  expect(labels.join(" ")).not.toMatch(/today|not yet/);
  expect(chart.findAllByProps({ testID: "week-chart-goal" })).toHaveLength(1);
  expect(tree.root.findAllByProps({ testID: "week-on-target" })[0].props.children).toBe("On target 1 of 1 day");
  await act(async () => tree.unmount());
  const off = await draw(false);
  expect(text(off)).not.toMatch(/calorie/i);
  expect(off.root.findAllByProps({ testID: "week-chart-goal" })).toHaveLength(0);
  expect(off.root.findAllByProps({ testID: "week-on-target" })).toHaveLength(0);
  const protein = off.root
    .findAllByProps({ testID: "week-chart" })[0]
    .findAll((i) => i.props.accessible === true)
    .map((i) => String(i.props.accessibilityLabel));
  expect(protein[3]).toBe("Wednesday, 40 g protein");
  await act(async () => off.unmount());
});

it("Add food or drink shows the chosen portion as selected, starting with the estimate's own amount", async () => {
  const log = create_portion_log(memory_storage(), "u1");
  const calorie_estimate = vi.fn(async () => ({
    items: [
      { name: "Gatorade", quantity: 1, unit: "bottle", grams_or_ml: 591, calories: 140, protein_g: 0, fiber_g: 0, confidence: "high" },
    ],
    total_calories: 140,
    understood_as: "1 bottle Gatorade",
  }));
  mocks.app = { log, set_current: vi.fn(), api: { calorie_estimate }, user: { uid: "u1" } };
  const tree = await render(with_settings(true));
  await settle();
  await press(tree, "Add food or drink");
  await type_into(tree, "What did you have?", "Gatorade");
  await act(async () => new Promise((r) => setTimeout(r, 700)));
  await settle();
  const selected = () =>
    tree.root
      .findAll(
        (i) =>
          String(i.props.testID ?? "").startsWith("chip:") &&
          (i.props.accessibilityState as { selected?: boolean } | undefined)?.selected === true,
      )
      .map((i) => i.props.accessibilityLabel);
  expect(selected()).toEqual(["1 bottle"]);
  await press(tree, "2 bottles");
  expect(selected()).toEqual(["2 bottles"]);
  expect(text(tree)).toContain("About 280 calories");
  await press(tree, "½ bottle");
  expect(selected()).toEqual(["½ bottle"]);
});

it("keeps an empty Today card quiet and puts the entry count only beside the Today list heading", async () => {
  const log = create_portion_log(memory_storage(), "quiet-today");
  mocks.app = { log, set_current: vi.fn() };
  await log.set_goal(2000);
  const screen = await render(with_settings(true));
  await settle();
  expect(screen.root.findAllByProps({ testID: "log-macros" })).toHaveLength(0);
  expect(text(screen)).toContain("2,000 to go");
  const card = screen.root.findAllByProps({ testID: "log-today" })[0];
  expect(card.findAllByProps({ children: "Calories" })).toHaveLength(0);
  await act(async () => {
    await log.add_manual({ kind: "meal", name: "Soup", at: local_at(new Date()), calories: 200, estimated: true });
  });
  await settle();
  expect(text(screen)).toContain("Today · 1 entry");
  expect(text(screen)).not.toContain("1 entry today");
  expect(text(screen)).toMatch(/Estimated · /);
  expect(text(screen)).not.toContain("Manual entry");
  expect(screen.root.findAllByProps({ testID: "log-macros" }).length).toBeGreaterThan(0);
  await act(async () => screen.unmount());
});

it("shows estimate privacy once, then keeps the same notice behind the field's info button", async () => {
  const log = create_portion_log(memory_storage(), "privacy");
  mocks.app = { log, api: {}, user: { uid: "privacy" } };
  const values = { ...DEFAULT_ONBOARDING, estimate_privacy_seen: false };
  const update = (patch: Partial<typeof values>) => Object.assign(values, patch);
  const form = () =>
    createElement(
      OnboardingContext.Provider,
      { value: { loaded: true, values, update } },
      createElement(ManualLogForm, { log, on_saved: () => {}, on_cancel: () => {} }),
    );
  let screen = await render(form());
  expect(text(screen)).toContain("Automatic estimates send this description");
  await press(screen, "Dismiss the estimate privacy note");
  expect(text(screen)).not.toContain("Automatic estimates send this description");
  await act(async () => screen.unmount());
  screen = await render(form());
  expect(text(screen)).not.toContain("Automatic estimates send this description");
  await press(screen, "About automatic estimates");
  expect(text(screen)).toContain("Automatic estimates send this description");
  await act(async () => screen.unmount());
});

it("shows a multi-item estimate breakdown and total once, without its repetitive understood-as paragraph", async () => {
  const log = create_portion_log(memory_storage(), "breakdown");
  const item = { quantity: 1, unit: "portion", grams_or_ml: 100, confidence: "medium" as const };
  const calorie_estimate = vi.fn(async () => ({
    items: [
      { ...item, name: "Turkey sandwich", kind: "food", calories: 300 },
      { ...item, name: "Beer", kind: "drink", calories: 97 },
    ],
    total_calories: 397,
    understood_as: "REPEATED PARAGRAPH THAT SHOULD NOT APPEAR",
  }));
  mocks.app = { log, api: { calorie_estimate }, user: { uid: "breakdown" } };
  const screen = await render(calories_off(createElement(ManualLogForm, { log, on_saved: () => {}, on_cancel: () => {} })));
  await type_into(screen, "What did you have?", "turkey sandwich and a beer");
  await act(async () => {
    await new Promise((r) => setTimeout(r, 650));
  });
  expect(text(screen)).not.toContain("REPEATED PARAGRAPH");
  expect(text(screen)).toContain("Turkey sandwich");
  expect(text(screen)).toContain("Beer");
  expect(text(screen)).not.toMatch(/397|300 calories|97 calories/);
  await act(async () => screen.unmount());
});

it("shows a day with unknown calories or protein as a minimum, never a full total (Codex review)", async () => {
  const { WeekChart } = await import("../src/log/LogExtras");
  const { previous_week, week_summary } = await import("../src/health/weekSummary");
  const days = previous_week(new Date(2026, 11, 13, 9));
  const entries = [
    {
      id: "s",
      kind: "meal",
      manual: true,
      name: "Soup",
      at: "2026-12-10T12:00",
      calories: 400,
      extras: { protein_g: 20, fiber_g: null, fruit_veg_servings: null },
    },
    { id: "m", kind: "meal", manual: true, name: "Mystery", at: "2026-12-10T13:00" },
  ] as LogEntry[];
  for (const calories of [true, false]) {
    const summary = week_summary(entries, {}, days, { goal: 2000, show_calories: calories });
    const tree = await render(createElement(WeekChart, { ...summary.chart }));
    const thursday = tree.root
      .findAllByProps({ testID: "week-chart" })[0]
      .findAll((i) => i.props.accessible === true)
      .map((i) => String(i.props.accessibilityLabel))[4];
    expect(thursday).toBe(
      calories
        ? "Thursday, at least 400 calories, some entries have no calories"
        : "Thursday, at least 20 g protein, some entries have no protein",
    );
    expect(summary.rows[4].text).toContain(calories ? "at least 400 calories" : "at least 20 g protein");
    expect(tree.root.findAllByProps({ testID: "week-on-target" })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: "week-partial-note" })).toHaveLength(1);
    await act(async () => tree.unmount());
  }
});

it("moves a saved weekly-only goal onto the daily goal (weekly ÷ 7) and prefills it (D1)", async () => {
  const storage = memory_storage();
  await storage.setItem(weekly_goal_storage_name("weekly-only"), JSON.stringify({ weekly: 14000, track: "weekly" }));
  const log = create_portion_log(storage, "weekly-only");
  mocks.app = { log, set_current: vi.fn() };
  const screen = await render(with_settings(true));
  await settle();
  expect(text(screen)).toContain("2,000 to go");
  await press(screen, "Edit goal");
  const input = screen.root.findAll(
    (i) => i.props.accessibilityLabel === "Daily calorie goal" && typeof i.props.onChangeText === "function",
  )[0];
  expect(input.props.value).toBe("2000");
  expect(input.props.selectTextOnFocus).toBe(true);
  expect(await storage.getItem(weekly_goal_storage_name("weekly-only"))).toBeNull();
  await act(async () => screen.unmount());
});

it("lets long Log field labels wrap while keeping the privacy action in reserved space", async () => {
  const { LogInput } = await import("../src/log/LogControls");
  for (const label of ["What did you have?", "Calories for what you had"]) {
    const action = createElement("Pressable", {
      accessibilityLabel: "Privacy",
      accessibilityRole: "button",
      style: { minWidth: 44, minHeight: 44 },
    });
    const screen = await render(createElement(LogInput, { label, value: "", on_change: () => {}, label_action: action }));
    const text_label = screen.root.findAll((i) => i.type === "Text" && i.props.children === label)[0];
    expect(text_label.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ flex: 1, flexShrink: 1 })]));
    const action_wrap = screen.root.findAll((i) => (i.props.style as { flexShrink?: number })?.flexShrink === 0)[0];
    expect(action_wrap.findAllByProps({ accessibilityLabel: "Privacy" })).toHaveLength(1);
    expect(text_label.props.numberOfLines).toBeUndefined();
    await act(async () => screen.unmount());
  }
});

// Expert polish, Part D.
const { quick_picks, relog } = await import("../src/log/quickRelog");
const days_ago = (n: number, hour = 8) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return local_at(d);
};
async function a_usual_month() {
  const log = create_portion_log(memory_storage(), "u1");
  mocks.app = { log, set_current: vi.fn() };
  const coffee = {
    kind: "cocktail" as const,
    name: "Coffee",
    calories: 5,
    estimated: true,
    extras: { protein_g: 0, fiber_g: 0, fruit_veg_servings: 0, carbs_g: 1 },
  };
  for (const n of [1, 2, 3, 4]) await log.add_manual({ ...coffee, at: days_ago(n) });
  for (const n of [1, 2, 3]) await log.add_manual({ kind: "cocktail", name: "Water", at: days_ago(n, 9), calories: 0 });
  for (const n of [2, 5])
    await log.add({ kind: "meal", recipe: CHANA, version: "Vegan", amount: 1, at: days_ago(n, 19), bundled_id: "chana-masala" });
  for (const n of [3, 6]) await log.add_manual({ kind: "meal", name: "oatmeal ", at: days_ago(n, 7), calories: 300 });
  await log.add_manual({ kind: "meal", name: "Pizza", at: days_ago(1, 20), calories: 800 });
  // Too long ago to count.
  for (const n of [40, 41, 42]) await log.add_manual({ kind: "meal", name: "Toast", at: days_ago(n), calories: 200 });
  return log;
}

describe("quick re-log (D3)", () => {
  it("picks the 3 most frequent entries of the last 30 days, by name and by recipe, used at least twice", async () => {
    const log = await a_usual_month();
    const picks = quick_picks(await log.list(), new Date());
    expect(picks.map((p) => p.label)).toEqual(["Coffee", "Water", CHANA.title]);
    expect(picks).toHaveLength(3);
    expect(picks.map((p) => p.uses)).toEqual([4, 3, 2]);
    // A tie (Chana Masala's Vegan version and oatmeal, twice each) goes to the one logged most recently.
    expect(picks[2].label).toBe(CHANA.title);
    expect(picks.map((p) => p.label)).not.toContain("Pizza");
    expect(picks.map((p) => p.label)).not.toContain("Toast");
    expect(quick_picks(await log.list(), new Date(), 10).map((p) => p.label)).toContain("oatmeal");
  });
  it("logs a copy now with its stored calories and extras", async () => {
    const log = await a_usual_month();
    const [coffee] = quick_picks(await log.list(), new Date());
    const added = await relog(log, coffee.entry);
    expect(added).toMatchObject({ manual: true, name: "Coffee", calories: 5, estimated: true, extras: { carbs_g: 1 } });
    expect(added.at.slice(0, 10)).toBe(local_at(new Date()).slice(0, 10));
    const recipe = quick_picks(await log.list(), new Date()).find((p) => !p.entry.manual)!;
    expect(await relog(log, recipe.entry)).toMatchObject({ version: "Vegan", amount: 1, bundled_id: "chana-masala" });
  });
  it("shows the chips under Nothing logged yet, logs one tap at once with Undo, and hides when there's nothing to suggest", async () => {
    const log = await a_usual_month();
    const tree = await render(with_settings(true));
    await settle();
    const empty = tree.root.findAllByProps({ testID: "log-empty" })[0];
    expect(empty.findAllByProps({ testID: "log-again" })).toHaveLength(1);
    await press(tree, "Log Coffee again");
    await settle();
    expect(text(tree)).toContain("Logged Coffee");
    const today = local_at(new Date()).slice(0, 10);
    expect((await log.list()).filter((e) => e.at.startsWith(today)).map((e) => (e.manual ? e.name : ""))).toEqual(["Coffee"]);
    // Today has an entry now: the row moves under the Today card, and the empty state goes.
    expect(tree.root.findAllByProps({ testID: "log-empty" })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: "log-again" })).toHaveLength(1);
    await press(tree, "Undo adding Coffee");
    await settle();
    expect((await log.list()).filter((e) => e.at.startsWith(today))).toHaveLength(0);
    await act(async () => tree.unmount());
    mocks.app = { log: create_portion_log(memory_storage(), "u1"), set_current: vi.fn() };
    const fresh = await render(with_settings(true));
    await settle();
    expect(fresh.root.findAllByProps({ testID: "log-again" })).toHaveLength(0);
  });
  it("opens a held chip in Add food or drink, filled in, to change it first", async () => {
    await a_usual_month();
    const tree = await render(with_settings(true));
    await settle();
    const chip = tree.root.findAllByProps({ accessibilityLabel: "Log Coffee again" }).filter((i) => i.props.onLongPress)[0];
    await act(async () => (chip.props.onLongPress as () => void)());
    await settle();
    expect(text(tree)).toContain("Add food or drink");
    const input = tree.root
      .findAllByProps({ accessibilityLabel: "What did you have?" })
      .find((i) => typeof i.props.onChangeText === "function")!;
    expect(input.props.value).toBe("Coffee");
    expect(text(tree)).toContain("About 5 calories");
  });
});

describe("the Today card (D1, D2)", () => {
  it("holds Today and the ⓘ button on one header row, with no separate row for the ⓘ", async () => {
    await a_logged_day();
    const tree = await render(with_settings(true));
    await settle();
    const header = tree.root.findAllByProps({ testID: "log-today-header" })[0];
    const buttons = (root: Instance) =>
      root.findAll((i) => i.props.accessibilityLabel === "About this section" && typeof i.props.onPress === "function");
    expect(buttons(header)).toHaveLength(1);
    expect(buttons(tree.root)).toHaveLength(1);
    expect(JSON.stringify(header.findAll((i) => i.props.accessibilityRole === "header").map((i) => i.props.children))).toContain("Today");
  });
  it("shows Edit goal as a quiet text button, and Show all nutrition as a disclosure row at the bottom", async () => {
    const log = await a_logged_day();
    await log.set_goals({ daily: 2000 });
    const tree = await render(with_settings(true));
    await settle();
    for (const label of ["Edit goal"]) {
      const button = tree.root.findAllByProps({ accessibilityLabel: label }).filter((i) => i.props.onPress)[0];
      const style = Object.assign(
        {},
        ...[(button.props.style as (s: { pressed: boolean }) => unknown)({ pressed: false })].flat(3).filter(Boolean),
      );
      expect(style.borderWidth ?? 0, label).toBe(0);
      expect(style.minHeight).toBeGreaterThanOrEqual(44);
    }
    const card = tree.root.findAllByProps({ testID: "log-today" })[0];
    const toggle = () => tree.root.findAllByProps({ testID: "log-nutrition-toggle" }).filter((i) => i.props.onPress)[0];
    expect(card.findAll((i) => i === toggle())).toHaveLength(1);
    expect(toggle().props.accessibilityState).toEqual({ expanded: false });
    const chevron = () => tree.root.findAllByProps({ testID: "log-nutrition-chevron" })[0];
    expect(chevron().props.style).toEqual({ transform: [{ rotate: "0deg" }] });
    await press(tree, "Show all nutrition");
    expect(toggle().props.accessibilityLabel).toBe("Hide nutrition");
    expect(toggle().props.accessibilityState).toEqual({ expanded: true });
    expect(chevron().props.style).toEqual({ transform: [{ rotate: "180deg" }] });
  });
});

describe("the Log entry page (D4)", () => {
  it("says Estimated, Entered or the recipe version under the title, as the list does, never Manual entry", async () => {
    const log = await a_logged_day();
    const entered = await log.add_manual({ kind: "meal", name: "Apple", at: local_at(new Date()), calories: 95 });
    const entries = await log.list();
    const estimated = entries.find((e) => e.manual && e.estimated)!;
    const portion = entries.find((e) => !e.manual)!;
    for (const [entry, line] of [
      [estimated, "Estimated"],
      [entered, "Entered"],
      [portion, "Meal · Regular version"],
    ] as const) {
      mocks.params = { id: entry.id };
      const page = await render(createElement(LogEntryScreen));
      await settle();
      expect(text(page)).toContain(`"${line}"`);
      expect(text(page)).not.toContain("Manual entry");
      await act(async () => page.unmount());
    }
  });
});

const { portion_choices } = await import("../src/log/estimate");
describe("Add food or drink (E1-E4)", () => {
  const one = (name: string, unit: string, quantity = 1) => ({
    items: [{ name, kind: "food" as const, quantity, unit, grams_or_ml: 0, calories: 700, confidence: "high" as const }],
    total_calories: 700,
    understood_as: "",
  });
  const form = async (estimate: ReturnType<typeof one> | null) => {
    const log = create_portion_log(memory_storage(), "add");
    const calorie_estimate = vi.fn(async () => {
      if (!estimate) throw new Error("offline");
      return estimate;
    });
    mocks.app = { log, api: { calorie_estimate }, user: { uid: "add" } };
    const values = { ...DEFAULT_ONBOARDING, estimate_privacy_seen: true, show_calories: true };
    return render(
      createElement(
        OnboardingContext.Provider,
        { value: { loaded: true, values, update: () => {} } },
        createElement(ManualLogForm, { log, on_saved: () => {}, on_cancel: () => {} }),
      ),
    );
  };
  const wait_for_estimate = () => act(async () => new Promise((r) => setTimeout(r, 650)));
  it("puts a compact Food / Drink control on the label's line, chosen on its own and still changeable (E1)", async () => {
    const screen = await form(one("burger", "burger"));
    const tabs = screen.root.findAllByProps({ testID: "segmented-tabs" })[0];
    expect(tabs.props.accessibilityLabel).toBe("Food or drink");
    // It sits in the same row as the field's label.
    let row: Instance | null = tabs as Instance & { parent: Instance | null };
    while (row && !row.findAll((i) => i.props.children === "What did you have?").length)
      row = (row as unknown as { parent: Instance | null }).parent;
    expect(row).not.toBeNull();
    expect(Object.assign({}, ...[tabs.props.style].flat())).toMatchObject({ alignSelf: "flex-end" });
    await type_into(screen, "What did you have?", "a glass of wine");
    const selected = () =>
      screen.root.findAll(
        (i) => i.props.accessibilityRole === "tab" && (i.props.accessibilityState as { selected?: boolean })?.selected === true,
      )[0].props.accessibilityLabel;
    expect(selected()).toBe("Drink, tab, 2 of 2");
    await press(screen, "Food");
    expect(selected()).toBe("Food, tab, 1 of 2");
    await act(async () => screen.unmount());
  });
  it("puts the pencil beside the total and has no separate Edit calories link (E2)", async () => {
    const screen = await form(one("burger", "burger"));
    await type_into(screen, "What did you have?", "a burger");
    await wait_for_estimate();
    const edits = screen.root.findAll((i) => i.props.accessibilityLabel === "Edit calories" && typeof i.props.onPress === "function");
    expect(edits).toHaveLength(1);
    expect(edits[0].findAll((i) => i.props.name === "create-outline")).toHaveLength(1);
    const total_row = (edits[0] as unknown as { parent: Instance }).parent;
    expect(JSON.stringify(total_row.findAll((i) => i.type === "Text").map((i) => i.props.children))).toContain("About 700 calories");
    await press(screen, "Edit calories");
    expect(
      screen.root.findAll((i) => i.props.accessibilityLabel === "Calories for what you had" && typeof i.props.onChangeText === "function"),
    ).toHaveLength(1);
    await act(async () => screen.unmount());
  });
  it("names portions by the item's unit, or Half / As described / Double for several items, and keeps the choice selected (E3)", async () => {
    expect(portion_choices(one("burger", "burger")).map((p) => p.label)).toEqual(["½ burger", "1 burger", "2 burgers"]);
    expect(portion_choices(one("Gatorade", "bottle")).map((p) => p.label)).toEqual(["½ bottle", "1 bottle", "2 bottles"]);
    expect(portion_choices(one("orange juice", "glass")).map((p) => p.label)).toEqual(["½ glass", "1 glass", "2 glasses"]);
    const several = { ...one("toast", "slice"), items: [...one("toast", "slice").items, ...one("eggs", "egg", 2).items] };
    expect(portion_choices(several)).toEqual([
      { multiplier: 0.5, label: "Half" },
      { multiplier: 1, label: "As described" },
      { multiplier: 2, label: "Double" },
    ]);
    const screen = await form(one("burger", "burger"));
    await type_into(screen, "What did you have?", "a burger");
    await wait_for_estimate();
    const chip = (label: string) => screen.root.findAllByProps({ testID: `chip:${label}` })[0];
    expect(chip("1 burger").props.accessibilityState).toEqual({ selected: true });
    await press(screen, "2 burgers");
    expect(chip("2 burgers").props.accessibilityState).toEqual({ selected: true });
    expect(chip("1 burger").props.accessibilityState).toEqual({ selected: false });
    expect(text(screen)).toContain("About 1,400 calories");
    await act(async () => screen.unmount());
  });
  it("dismisses the privacy note with Got it (E4)", async () => {
    const log = create_portion_log(memory_storage(), "got-it");
    mocks.app = { log, api: {}, user: { uid: "got-it" } };
    const values = { ...DEFAULT_ONBOARDING, estimate_privacy_seen: false };
    const screen = await render(
      createElement(
        OnboardingContext.Provider,
        { value: { loaded: true, values, update: () => {} } },
        createElement(ManualLogForm, { log, on_saved: () => {}, on_cancel: () => {} }),
      ),
    );
    const button = screen.root.findAll(
      (i) => i.props.accessibilityLabel === "Dismiss the estimate privacy note" && typeof i.props.onPress === "function",
    )[0];
    expect(button.props.accessibilityRole).toBe("button");
    expect(JSON.stringify(button.findAll((i) => i.type === "Text").map((i) => i.props.children))).toContain("Got it");
    await press(screen, "Dismiss the estimate privacy note");
    expect(text(screen)).not.toContain("Automatic estimates send this description");
    await act(async () => screen.unmount());
  });
});

it("keeps all six nutrient markers visible on an empty day without filling the ring, in both themes", async () => {
  const { contrast_ratio } = await import("../src/ui/contrast");
  const { DARK_COLORS, LIGHT_COLORS } = await import("../src/ui/palette");
  for (const scheme of ["light", "dark"] as const) {
    mocks.scheme = scheme;
    const log = create_portion_log(memory_storage(), `empty-${scheme}`);
    await log.set_goal(2000);
    mocks.app = { log, set_current: vi.fn() };
    const tree = await render(with_settings(true));
    await settle();
    await press(tree, "Show all nutrition");
    for (const key of ["sugar_g", "fiber_g", "saturated_fat_g", "sodium_mg", "fruit_veg_servings", "water"]) {
      const dot = tree.root.findAllByProps({ testID: `nutrient-dot-${key}` })[0];
      const color = (dot.props.style as { backgroundColor?: string }[])[1].backgroundColor!;
      expect(color).toMatch(/^#[0-9A-F]{6}$/i);
      expect(dot.props.accessible).toBe(false);
      const palette = scheme === "light" ? LIGHT_COLORS : DARK_COLORS;
      expect(contrast_ratio(color, palette.surface)).toBeGreaterThanOrEqual(3);
    }
    expect(tree.root.findAll((i) => String(i.props.testID).startsWith("ring-"))).toHaveLength(0);
    expect(text(tree)).toContain("Sugar not known");
    expect(text(tree)).toContain("Water 0 glasses");
    expect(text(tree)).not.toContain("Weekly summary");
    await act(async () => tree.unmount());
  }
  mocks.scheme = "dark";
});

it("keeps yesterday's entries under Yesterday, out of today's totals, and still open from the history", async () => {
  const log = create_portion_log(memory_storage(), "historical");
  await log.set_goal(2000);
  const now = new Date();
  const earlier = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
  await log.add_manual({ kind: "meal", name: "Yesterday soup", at: local_at(earlier), calories: 300 });
  await log.add_manual({ kind: "meal", name: "Today salad", at: local_at(now), calories: 500 });
  mocks.app = { log, set_current: vi.fn() };
  const tree = await render(with_settings(true));
  await settle();
  expect(text(tree)).toContain("Yesterday soup");
  expect(text(tree)).toContain("Today salad");
  const yesterday = tree.root.findAll(
    (i) => String(i.props.accessibilityLabel).startsWith("Yesterday soup.") && typeof i.props.onPress === "function",
  )[0];
  await act(async () => (yesterday.props.onPress as () => void)());
  expect(mocks.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: "/log-entry" }));
  // Today counts today's 500 only (2,000 − 500), and yesterday's soup sits under its own day.
  expect(text(tree)).toContain("1,500 to go");
  expect(text(tree)).not.toContain("1,200 to go");
  expect(text(tree)).toContain("Today · 1 entry");
  expect(text(tree)).toContain("Yesterday");
  expect(tree.root.findAllByProps({ testID: "week-look-back" })).toHaveLength(0);
  expect(
    tree.root.findAll((i) => String(i.props.accessibilityLabel).includes("This week") && typeof i.props.onPress === "function"),
  ).toHaveLength(0);
});

describe("automatic nutrition from the food and serving (2026-12-14 eggs)", () => {
  const egg = (quantity: number, unit = "large egg", name = "large egg") => ({
    items: [
      {
        name,
        kind: "food" as const,
        quantity,
        unit,
        grams_or_ml: 50 * quantity,
        calories: 72 * quantity,
        protein_g: 6.3 * quantity,
        carbs_g: 0.4 * quantity,
        fat_g: 4.8 * quantity,
        sugar_g: 0.2 * quantity,
        saturated_fat_g: 1.6 * quantity,
        sodium_mg: 71 * quantity,
        fiber_g: 0,
        fruit_veg_servings: 0,
        alcohol_g: 0,
        confidence: "high" as const,
      },
    ],
    total_calories: 72 * quantity,
    understood_as: "",
  });
  const form = async (answer: (text: string) => unknown) => {
    const log = create_portion_log(memory_storage(), "eggs");
    const calorie_estimate = vi.fn(async (text: string) => answer(text));
    mocks.app = { log, api: { calorie_estimate }, user: { uid: "eggs" } };
    const values = { ...DEFAULT_ONBOARDING, estimate_privacy_seen: true, show_calories: true };
    const saved: LogEntry[] = [];
    const screen = await render(
      createElement(
        OnboardingContext.Provider,
        { value: { loaded: true, values, update: () => {} } },
        createElement(ManualLogForm, { log, on_saved: (e: LogEntry) => saved.push(e), on_cancel: () => {} }),
      ),
    );
    return { screen, log, calorie_estimate, saved };
  };
  const wait = () => act(async () => new Promise((r) => setTimeout(r, 650)));

  it("shows one large egg in plain words with calories, protein, carbs and fat, without typing calories, and saves them", async () => {
    const { screen, log, saved } = await form(() => egg(1));
    await type_into(screen, "What did you have?", "1 serving of eggs");
    await wait();
    const shown = text(screen);
    expect(shown).toContain("1 large egg · ");
    expect(shown).toContain("About 72 calories");
    expect(shown).toContain("Protein 6 g · Carbs <1 g · Fat 5 g");
    expect(shown).toContain("Sodium 71 mg");
    expect(shown).toContain("Estimated nutrition");
    await press(screen, "2 large eggs");
    expect(text(screen)).toContain("2 large eggs · ");
    expect(text(screen)).toContain("About 144 calories");
    expect(text(screen)).toContain("Protein 13 g · Carbs <1 g · Fat 10 g");
    await press(screen, "Save entry");
    await settle();
    const [entry] = await log.list();
    expect(saved).toHaveLength(1);
    expect(entry).toMatchObject({ manual: true, calories: 144, estimated: true });
    // Scaled once: two eggs are exactly twice one.
    expect(entry.manual && entry.extras).toMatchObject({ protein_g: 12.6, carbs_g: 0.8, fat_g: 9.6, sodium_mg: 142 });
    await act(async () => screen.unmount());
  });

  it("keeps the estimate's protein, carbs and fat when the calories are typed (the old 'Entered' eggs had none)", async () => {
    const { screen, log, calorie_estimate } = await form(() => egg(1));
    await type_into(screen, "What did you have?", "eggs");
    await wait();
    await press(screen, "Edit calories");
    await type_into(screen, "Calories for what you had", "70");
    await wait();
    expect(calorie_estimate).toHaveBeenCalled();
    expect(text(screen)).toContain("70 calories · Your total");
    expect(text(screen)).toContain("Protein 6 g · Carbs <1 g · Fat 5 g");
    await press(screen, "Save entry");
    await settle();
    const [entry] = await log.list();
    expect(entry).toMatchObject({ calories: 70 });
    expect(entry.manual && entry.estimated).toBeFalsy();
    expect(entry.manual && entry.extras?.protein_g).toBe(6.3);
    await act(async () => screen.unmount());
  });

  it("saves typed calories before the estimate arrives, then adds nutrition without changing the calories", async () => {
    let release: (value: unknown) => void = () => {};
    const later = new Promise((r) => (release = r));
    const { screen, log } = await form(() => later);
    await type_into(screen, "What did you have?", "eggs");
    await press(screen, "Edit calories");
    await type_into(screen, "Calories for what you had", "70");
    await press(screen, "Save entry");
    await settle();
    let [entry] = await log.list();
    expect(entry).toMatchObject({ calories: 70, pending: { keep_calories: true } });
    await act(async () => {
      release(egg(1));
      await later;
    });
    await settle();
    await settle();
    [entry] = await log.list();
    expect(entry).toMatchObject({ calories: 70 });
    expect(entry.manual && entry.pending).toBeUndefined();
    expect(entry.manual && entry.extras?.fat_g).toBe(4.8);
    await act(async () => screen.unmount());
  });

  it("an older calories-only entry can fill in its nutrition, keeping its calories; a rename asks again", async () => {
    const log = create_portion_log(memory_storage(), "older");
    const old = await log.add_manual({ kind: "meal", name: "Eggs", at: "2026-12-13T15:13", calories: 70 });
    const asked = await log.refresh_nutrition(old.id);
    expect(asked?.pending).toMatchObject({ text: "Eggs", keep_calories: true, multiplier: 1 });
    await log.fill_estimate(old.id, asked!.pending!.token, 72, { protein_g: 6.3, fiber_g: 0, fruit_veg_servings: 0, fat_g: 4.8 });
    let [entry] = await log.list();
    expect(entry).toMatchObject({ calories: 70, at: "2026-12-13T15:13", extras: { protein_g: 6.3, fat_g: 4.8 } });
    await log.update(old.id, { name: "2 fried eggs" });
    [entry] = await log.list();
    expect(entry.manual && entry.extras).toBeUndefined();
    expect(entry).toMatchObject({ calories: 70, pending: { text: "2 fried eggs", keep_calories: true } });
  });
});
