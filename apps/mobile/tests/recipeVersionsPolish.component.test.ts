// The recipe page's version cards, Diet versions sheet and Fits / Contains tags (expert polish, B2, B4, B5), and the
// lock rules they share with the version opening (A1).
import { createRequire } from "node:module";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { DietAllergens, version_rows, version_status } from "../src/recipes/DietAllergens";
import { MakeItRow } from "../src/recipes/MakeItRow";
import { DESCRIPTIONS, make_it_chips, type MakeItChip } from "../src/recipes/makeIt";
import { plan_from_allowance, version_locked, version_needs_premium } from "../src/recipes/premiumVersions";
import type { Recipe } from "../src/recipes/types";

type Node = {
  type: unknown;
  props: Record<string, unknown>;
  children: (Node | string)[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (n: Node) => boolean) => Node[];
  findByProps: (p: Record<string, unknown>) => Node;
};
const { act, create } = createRequire(import.meta.url)("react-test-renderer");
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const COLORS = {
  text: "TEXT",
  muted: "MUTED",
  surface: "SURFACE",
  border: "BORDER",
  accent: "ACCENT",
  accentText: "ACCENT_TEXT",
  fits_bg: "FITS_BG",
  fits_text: "FITS_TEXT",
};
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Modal: "Modal",
  Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
  ActivityIndicator: "Spinner",
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 },
  AccessibilityInfo: { announceForAccessibility: vi.fn(), sendAccessibilityEvent: vi.fn() },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("@expo/vector-icons/MaterialCommunityIcons", () => ({ default: "Icon" }));
vi.mock("../src/ui/haptics", () => ({ tick_haptic: vi.fn() }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: COLORS, type: { heading: {}, body: {}, muted: { color: "MUTED" }, label: {} } }),
  useThemedStyles: (f: (c: object) => object) => f(COLORS),
}));

const flat = (style: unknown): Record<string, unknown> =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : typeof style === "object" && style
      ? (style as Record<string, unknown>)
      : {};
const style_of = (node: Node) => flat(typeof node.props.style === "function" ? node.props.style({ pressed: false }) : node.props.style);
const base = {
  kind: "meal" as const,
  diets: ["vegetarian", "vegan", "gluten-free"] as const,
  additions: [] as const,
  lighter: { detail: "153 cal (was 174)" },
  diet: null,
  addition: null,
  lighter_showing: false,
};
const recipe = { title: "Soup", steps: [], ingredients: [], allergens: ["milk", "eggs"] } as unknown as Recipe;
async function render(element: ReturnType<typeof createElement>) {
  let tree!: { root: Node; toJSON: () => unknown; unmount: () => void };
  await act(async () => {
    tree = create(element);
  });
  return tree;
}

describe("the lock rule (A1)", () => {
  it("reads the plan from the allowance: Premium, free, or loading", () => {
    expect(plan_from_allowance(null)).toBe("premium");
    expect(plan_from_allowance(0)).toBe("free");
    expect(plan_from_allowance(3)).toBe("free");
    expect(plan_from_allowance(undefined)).toBe("loading");
  });
  it("locks a version only for a free account that can't open it, never while loading or while it's on screen", () => {
    const premium_version = { premium: true, selected: false };
    expect(version_locked(premium_version, "premium")).toBe(false);
    expect(version_locked(premium_version, "loading")).toBe(false);
    expect(version_locked(premium_version, "free")).toBe(true);
    expect(version_locked({ premium: true, selected: true }, "free")).toBe(false);
    expect(version_locked({ premium: false, selected: false }, "free")).toBe(false);
  });
  it("uses the same rule as the version opening, with the free bundled samples", () => {
    expect(version_needs_premium("butter-chicken", "lighter")).toBe(true);
    expect(version_needs_premium("moscow-mule", "lighter")).toBe(false);
    expect(version_needs_premium("dan-dan-noodles", "vegan")).toBe(false);
    expect(version_needs_premium(undefined, "vegetarian")).toBe(true);
    expect(version_needs_premium(undefined, "gluten-free")).toBe(false);
    expect(version_needs_premium(undefined, "non-vegan")).toBe(true);
    expect(version_needs_premium(undefined, null)).toBe(false);
  });
  it("shows the sheet's statuses for Premium, free and loading", () => {
    const chips = make_it_chips(base);
    const vegan = chips.find((c) => c.key === "vegan");
    expect(version_status("vegan", vegan, [], "premium")).toBe("Version available");
    expect(version_status("vegan", vegan, [], "loading")).toBe("Version available");
    expect(version_status("vegan", vegan, [], "free")).toBe("Premium");
    expect(version_status("vegan", { ...vegan!, selected: true }, [], "free")).toBe("Viewing");
    expect(version_status("dairy-free", undefined, ["dairy-free"], "free")).toBe("Already fits");
    expect(version_status("nut-free", undefined, [], "free")).toBe("Not available");
  });
});

describe("Non-alcoholic rows (A2)", () => {
  it("lists Non-alcoholic only for drinks", () => {
    expect(version_rows("meal", [])).not.toContain("non-alcoholic");
    expect(version_rows("cocktail", [])).toContain("non-alcoholic");
  });
});

describe("Fits and Contains tags (B2)", () => {
  it("draws Fits as soft green tags with a check icon and Contains as neutral tags with an alert icon, each said in words", async () => {
    const tree = await render(
      createElement(DietAllergens, {
        recipe,
        kind: "meal",
        fits: ["gluten-free"],
        versions: [],
        plan: "premium",
        busy: false,
        mine: false,
        on_choose: vi.fn(),
      }),
    );
    const fits = tree.root.findByProps({ testID: "fits-gluten-free" });
    expect(fits.props.accessibilityLabel).toBe("Fits Gluten-free");
    expect(style_of(fits).backgroundColor).toBe("FITS_BG");
    expect(fits.findAll((n) => n.type === "Icon" && n.props.name === "checkmark")).toHaveLength(1);
    expect(JSON.stringify(tree.toJSON())).not.toContain("✓");
    const milk = tree.root.findByProps({ testID: "contains-milk" });
    expect(milk.props.accessibilityLabel).toBe("Contains milk");
    expect(style_of(milk).backgroundColor).toBe("SURFACE");
    expect(milk.findAll((n) => n.type === "Icon" && n.props.name === "alert-circle-outline")).toHaveLength(1);
    expect(JSON.stringify(milk.findAll((n) => n.type === "Text").map((n) => n.props.children))).toBe('["milk"]');
    const shown = JSON.stringify(tree.toJSON());
    expect(shown.indexOf('"Fits"')).toBeLessThan(shown.indexOf("FITS_BG"));
    expect(shown.indexOf('"Contains"')).toBeLessThan(shown.indexOf('"milk"'));
    tree.unmount();
  });
  it("says No major allergens listed as plain muted text", async () => {
    const tree = await render(
      createElement(DietAllergens, {
        recipe: { ...recipe, allergens: [] },
        kind: "meal",
        fits: [],
        versions: [],
        plan: "premium",
        busy: false,
        mine: false,
        on_choose: vi.fn(),
      }),
    );
    const none = tree.root.findAll((n) => n.type === "Text" && n.props.children === "No major allergens listed")[0];
    expect(flat(none.props.style).color).toBe("MUTED");
    tree.unmount();
  });
});

describe("even Make it cards (B4)", () => {
  const cards = (tree: { root: Node }) => tree.root.findAll((n) => n.type === "Pressable" && String(n.props.testID).startsWith("make-it-"));
  it("gives two cards the same width and height, icon on top, title, and one short detail line", async () => {
    const chips: MakeItChip[] = [...make_it_chips({ ...base, kind: "cocktail", diets: ["non-alcoholic"] })].map((c) =>
      c.key === "non-alcoholic" ? { ...c, detail: "42 cal · no alcohol" } : c,
    );
    const tree = await render(createElement(MakeItRow, { chips, plan: "premium", busy: false, on_choose: vi.fn() }));
    const both = cards(tree);
    expect(both).toHaveLength(2);
    const row = tree.root.findAll(
      (n) => n.type === "View" && flat(n.props.style).flexDirection === "row" && n.findAll((c) => c === both[0]).length > 0,
    )[0];
    expect(flat(row.props.style).alignItems).toBe("stretch");
    for (const card of both) {
      expect(style_of(card)).toMatchObject({ flex: 1, flexBasis: 0, backgroundColor: "SURFACE" });
      const kids = card.children.filter((c): c is Node => typeof c !== "string");
      // Icon row first, then the title, then the detail.
      expect(kids[0].findAll((n) => n.type === "Icon" || n.type === "View").length).toBeGreaterThan(0);
      expect(kids[1].type).toBe("Text");
      expect(kids[2].type).toBe("Text");
      expect(String(kids[2].props.children).length).toBeLessThanOrEqual(20);
    }
    expect(style_of(both[0]).minHeight).toBe(style_of(both[1]).minHeight);
    tree.unmount();
  });
  it("lets one card span the full width, and fills a selected card with the accent", async () => {
    const chips = make_it_chips({ ...base, lighter_showing: true });
    const tree = await render(createElement(MakeItRow, { chips, plan: "free", busy: false, on_choose: vi.fn() }));
    const [one] = cards(tree);
    expect(cards(tree)).toHaveLength(1);
    expect(style_of(one)).toMatchObject({ flex: 1, backgroundColor: "ACCENT" });
    expect(one.props.accessibilityState).toMatchObject({ selected: true });
    // On screen, so no lock even for a free account.
    expect(one.findAll((n) => n.props.name === "lock-closed-outline")).toHaveLength(0);
    tree.unmount();
  });
});

describe("the Diet versions sheet (B5)", () => {
  it("gives every diet its own icon and one-line description, and marks the version on screen as Viewing", async () => {
    const versions = make_it_chips({ ...base, diet: "vegan", lighter: null });
    const tree = await render(
      createElement(DietAllergens, {
        recipe,
        kind: "meal",
        fits: [],
        versions,
        plan: "free",
        busy: false,
        mine: false,
        on_choose: vi.fn(),
      }),
    );
    await act(async () => {
      (
        tree.root.findAll((n) => n.props.title === "Diet versions" && typeof n.props.onPress === "function")[0].props.onPress as () => void
      )();
    });
    const rows = tree.root.findAll((n) => n.type === "Pressable" && String(n.props.testID).startsWith("diet-version-"));
    expect(rows.map((r) => r.props.testID)).toEqual([
      "diet-version-vegetarian",
      "diet-version-vegan",
      "diet-version-gluten-free",
      "diet-version-dairy-free",
      "diet-version-nut-free",
      "diet-version-low-carb",
    ]);
    const icons = new Set<unknown>();
    for (const row of rows) {
      const key = String(row.props.testID).replace("diet-version-", "") as keyof typeof DESCRIPTIONS;
      const icon = row.findAll((n) => n.type === "Icon")[0];
      icons.add(icon.props.name);
      expect(JSON.stringify(row.findAll((n) => n.type === "Text").map((n) => n.props.children))).toContain(DESCRIPTIONS[key]);
    }
    expect(icons.size).toBe(rows.length);
    expect(DESCRIPTIONS.vegetarian).toBe("No meat or fish");
    expect(DESCRIPTIONS.vegan).toBe("No animal products");
    expect(DESCRIPTIONS["gluten-free"]).toBe("No gluten");
    expect(DESCRIPTIONS["dairy-free"]).toBe("No dairy");
    const vegan = tree.root.findByProps({ testID: "diet-version-vegan" });
    expect(vegan.props.accessibilityLabel).toBe("Vegan. No animal products. Viewing");
    expect(vegan.props.accessibilityState).toMatchObject({ selected: true });
    expect(vegan.findAll((n) => n.props.name === "checkmark")).toHaveLength(1);
    // The Premium path stays for a free account on the version it can't open.
    expect(tree.root.findByProps({ testID: "diet-version-vegetarian" }).props.accessibilityLabel).toMatch(/Premium$/);
    tree.unmount();
  });
});
