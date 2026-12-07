import { expect, it } from "vitest";
import { aisle_for, group_by_aisle } from "../src/planner/aisles";
import { shopping_amount, type ShoppingItem } from "../src/planner/shoppingList";

it.each([
  ["chicken", "Meat & seafood"],
  ["2 cups chicken broth", "Pantry staples"],
  ["cheddar", "Dairy & eggs"],
  ["lime", "Produce"],
  ["gin", "Drinks & bar"],
  ["unknown", "Other"],
  ["frozen chicken", "Frozen"],
  ["bread", "Bakery"],
  ["cumin", "Spices & seasonings"],
  ["tomato sauce", "Pantry staples"],
  ["garlic powder", "Spices & seasonings"],
  ["cream cheese", "Dairy & eggs"],
])("puts %s in %s", (name, aisle) => expect(aisle_for(name)).toBe(aisle));

it("groups only for display, in aisle order, hiding empty sections and preserving objects", () => {
  const items = [
    { name: "gin", quantity: 2 },
    { name: "lime", quantity: 1 },
    { name: "chicken broth", quantity: 3 },
  ];
  const before = structuredClone(items);
  const groups = group_by_aisle(items);
  expect(groups.map((g) => g.aisle)).toEqual(["Produce", "Pantry staples", "Drinks & bar"]);
  expect(groups[0].items[0]).toBe(items[1]);
  expect(items).toEqual(before);
});

it("keeps the amount column separate from plural ingredient names and preserves ranges", () => {
  const item: ShoppingItem = { id: "lime", name: "lime", unit: "", quantity: 2, extra: [], checked: false, from: [] };
  expect(shopping_amount(item)).toBe("2");
  expect(shopping_amount({ ...item, name: "rice", unit: "cup", high: 4 })).toBe("2-4 cups");
  expect(shopping_amount({ ...item, quantity: null, extra: ["to taste"] })).toBe("(to taste)");
});
