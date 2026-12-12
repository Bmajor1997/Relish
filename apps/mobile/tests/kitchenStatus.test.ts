// Home's "Your kitchen" statuses and the Kitchen tab's dot: every wording, singular and plural, and the shopping
// list store telling listeners about each change (which keeps the badge current without polling).
import { describe, expect, it } from "vitest";
import {
  kitchen_dot,
  kitchen_list_tab,
  kitchen_tab_label,
  list_status,
  pantry_status,
  plan_status,
  spoken_status,
  unticked_count,
} from "../src/home/kitchenStatus";
import type { Meal, PlannedRecipe } from "../src/planner/mealPlan";
import { create_shopping_list, type ShoppingItem } from "../src/planner/shoppingList";

const today = new Date(2026, 11, 7, 15, 0);
let n = 0;
const planned = (day: string, meal: Meal, title = `Dish ${++n}`): PlannedRecipe =>
  ({ id: `p${++n}`, day, meal, kind: meal === "drinks" ? "cocktail" : "meal", recipe: { title } }) as PlannedRecipe;
const item = (checked: boolean): ShoppingItem => ({ id: `i${++n}`, name: "rice", unit: "", quantity: null, extra: [], checked, from: [] });

describe("plan_status", () => {
  it("names tonight's planned dinner", () => {
    expect(plan_status([planned("2026-12-07", "lunch"), planned("2026-12-07", "dinner", "Mushroom risotto")], today)).toBe(
      "Tonight: Mushroom risotto",
    );
  });
  it("counts the week's meals when no dinner is planned tonight, singular and plural", () => {
    expect(plan_status([planned("2026-12-09", "dinner")], today)).toBe("1 meal this week");
    expect(plan_status([planned("2026-12-07", "lunch"), planned("2026-12-13", "dinner")], today)).toBe("2 meals this week");
  });
  it("leaves out yesterday and anything past the next seven days", () => {
    expect(plan_status([planned("2026-12-06", "dinner"), planned("2026-12-14", "dinner")], today)).toBe("Plan tonight's dinner");
  });
  it("suggests planning tonight's dinner when nothing is planned", () => {
    expect(plan_status([], today)).toBe("Plan tonight's dinner");
  });
});

describe("list_status", () => {
  it("counts the items still to buy, singular and plural", () => {
    expect(list_status([item(false), item(true)])).toBe("1 item to buy");
    expect(list_status([item(false), item(false), item(true)])).toBe("2 items to buy");
    expect(unticked_count([item(false), item(false), item(true)])).toBe(2);
  });
  it("says all ticked off when everything is ticked", () => {
    expect(list_status([item(true), item(true)])).toBe("All ticked off");
  });
  it("points to recipes when the list is empty", () => {
    expect(list_status([])).toBe("Empty · add from a recipe");
  });
});

describe("pantry_status", () => {
  it("counts items, singular and plural", () => {
    expect(pantry_status(1, 0)).toBe("1 item");
    expect(pantry_status(12, 0)).toBe("12 items");
  });
  it("adds the recipes ready to cook when there are some, singular and plural", () => {
    expect(pantry_status(12, 1)).toBe("12 items · 1 recipe ready");
    expect(pantry_status(1, 3)).toBe("1 item · 3 recipes ready");
  });
  it("asks for what the person has when the pantry is empty", () => {
    expect(pantry_status(0, 0)).toBe("Add what you have");
  });
});

it("reads the · separator as a pause for screen readers", () => {
  expect(spoken_status("12 items · 3 recipes ready")).toBe("12 items, 3 recipes ready");
  expect(spoken_status("6 items to buy")).toBe("6 items to buy");
});

describe("the Kitchen tab's dot (G1)", () => {
  it("shows a dot, with no number, only while items are left to buy", () => {
    expect(kitchen_dot(0)).toBe(false);
    expect(kitchen_dot(1)).toBe(true);
    expect(kitchen_dot(250)).toBe(true);
  });
  it("shows the count inside the Kitchen, on the List tab, said in full", () => {
    expect(kitchen_list_tab(0)).toEqual({ label: "List", spoken: "Shopping list" });
    expect(kitchen_list_tab(1)).toEqual({ label: "List · 1", spoken: "Shopping list, 1 item to buy" });
    expect(kitchen_list_tab(12)).toEqual({ label: "List · 12", spoken: "Shopping list, 12 items to buy" });
  });
  it("puts the full count in the tab's spoken label", () => {
    expect(kitchen_tab_label(0)).toBe("Kitchen");
    expect(kitchen_tab_label(1)).toBe("Kitchen, 1 item to buy");
    expect(kitchen_tab_label(6)).toBe("Kitchen, 6 items to buy");
    expect(kitchen_tab_label(14)).toBe("Kitchen, 14 items to buy");
  });
});

describe("shopping list change notifications", () => {
  const memory = () => {
    const data = new Map<string, string>();
    return {
      getItem: async (k: string) => data.get(k) ?? null,
      setItem: async (k: string, v: string) => void data.set(k, v),
      removeItem: async (k: string) => void data.delete(k),
    };
  };
  it("tells listeners after items are added, ticked or removed, and stops when unsubscribed", async () => {
    const list = create_shopping_list(memory(), "alice");
    const seen: number[] = [];
    const stop = list.subscribe((items) => seen.push(unticked_count(items)));
    const [milk] = await list.add_item("milk");
    await list.add_item("eggs");
    await list.toggle(milk.id);
    await list.remove(milk.id);
    expect(seen).toEqual([1, 2, 1, 1]);
    stop();
    await list.add_item("bread");
    expect(seen).toHaveLength(4);
  });
  it("says nothing when a change fails to save", async () => {
    const list = create_shopping_list(
      {
        getItem: async () => null,
        setItem: async () => {
          throw new Error("disk full");
        },
        removeItem: async () => undefined,
      },
      "bob",
    );
    const seen: unknown[] = [];
    list.subscribe((items) => seen.push(items));
    await expect(list.add_item("milk")).rejects.toThrow("disk full");
    expect(seen).toEqual([]);
  });
});
