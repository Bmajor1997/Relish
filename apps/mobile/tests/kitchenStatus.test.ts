// The Kitchen tab's dot and labels: every wording, singular and plural, and the shopping list store telling listeners about each change (which keeps the badge current without polling).
import { describe, expect, it } from "vitest";
import { kitchen_dot, kitchen_list_tab, kitchen_tab_label, unticked_count } from "../src/home/kitchenStatus";
import { create_shopping_list, type ShoppingItem } from "../src/planner/shoppingList";

let n = 0;
const item = (checked: boolean): ShoppingItem => ({ id: `i${++n}`, name: "rice", unit: "", quantity: null, extra: [], checked, from: [] });

it("counts the items still to buy", () => {
  expect(unticked_count([item(false), item(false), item(true)])).toBe(2);
  expect(unticked_count([])).toBe(0);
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
