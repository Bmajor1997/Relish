// The recipe page's "Make it" chips: every version a recipe has, in one order, with what each does for screen readers.
import { describe, expect, it, vi } from "vitest";
import { bundled_lighter } from "../src/health/lighterVersion";
import { bundled_version } from "../src/recipes/bundled";
import { make_it_chips } from "../src/recipes/makeIt";

vi.mock("expo-asset", () => ({}));

const none = { additions: [], lighter: null, diet: null, addition: null, lighter_showing: false } as const;

describe("make_it_chips", () => {
  it("gives a meal with a Lighter version and diets Lighter first, with its comparison as a second line", () => {
    const chips = make_it_chips({
      ...none,
      kind: "meal",
      diets: ["gluten-free", "vegan", "vegetarian", "dairy-free"],
      lighter: { detail: "390 cal (was 464)" },
    });
    expect(chips.map((c) => c.label)).toEqual(["Lighter", "Vegetarian", "Vegan", "Dairy-free", "Gluten-free"]);
    expect(chips[0]).toMatchObject({ icon: "leaf-outline", detail: "390 cal (was 464)", premium: true, banner: "Lighter version" });
    expect(chips[0].hint).toBe("Shows a lighter version of this recipe");
    expect(chips.find((c) => c.key === "vegan")).toMatchObject({ premium: true, hint: "Shows a vegan version of this recipe" });
    expect(chips.find((c) => c.key === "gluten-free")).toMatchObject({ premium: false, banner: "Gluten-free version" });
    expect(chips.every((c) => !c.selected)).toBe(true);
  });
  it("gives a drink with an alcohol-free version an Alcohol-free chip with the no-drinks icon", () => {
    const chips = make_it_chips({ ...none, kind: "cocktail", diets: ["non-alcoholic"] });
    expect(chips).toEqual([
      {
        key: "non-alcoholic",
        label: "Alcohol-free",
        hint: "Shows an alcohol-free version of this drink",
        icon: "no-drinks",
        premium: false,
        selected: false,
        banner: "Alcohol-free version",
      },
    ]);
  });
  it("gives a recipe with no versions no chips (so no row)", () => {
    expect(make_it_chips({ ...none, kind: "meal", diets: [] })).toEqual([]);
  });
  it("unlocks the bundled free samples with an actual recipe behind each option", () => {
    for (const id of ["dan-dan-noodles", "tuna-and-cucumber-maki"]) {
      const diets = ["vegetarian", "vegan"] as const;
      for (const diet of diets) expect(bundled_version(id, diet)?.already, `${id} ${diet}`).toBe(false);
      const chips = make_it_chips({ ...none, kind: "meal", diets, bundled_id: id });
      expect(chips).toHaveLength(2);
      expect(chips.every((chip) => !chip.premium)).toBe(true);
    }
    for (const [id, kind] of [
      ["chicken-enchiladas", "meal"],
      ["moscow-mule", "cocktail"],
    ] as const) {
      expect(bundled_lighter(id)?.recipe, id).toBeDefined();
      const chips = make_it_chips({ ...none, kind, diets: [], bundled_id: id, lighter: { detail: "" } });
      expect(chips[0]).toMatchObject({ key: "lighter", premium: false });
    }
  });

  it("marks the version on screen as selected", () => {
    const shown = (o: Partial<Parameters<typeof make_it_chips>[0]>) =>
      make_it_chips({ ...none, kind: "meal", diets: ["vegan"], lighter: { detail: "" }, ...o })
        .filter((c) => c.selected)
        .map((c) => c.key);
    expect(shown({ diet: "vegan" })).toEqual(["vegan"]);
    expect(shown({ lighter_showing: true })).toEqual(["lighter"]);
    expect(make_it_chips({ ...none, kind: "meal", diets: [], additions: ["non-vegetarian"], addition: "non-vegetarian" })[0]).toMatchObject(
      {
        label: "Add meat or seafood",
        selected: true,
        premium: true,
        banner: "Version with meat or seafood",
      },
    );
  });
});
