// Short titles for compact cards. The full names stay on the recipe page, in search, and in accessibility labels.
const SHORT_TITLES = new Map([
  ["Turkey Meatballs with Couscous and Roasted Vegetables", { name: "Turkey Meatballs with Couscous", detail: "With roasted vegetables" }],
  ["Crispy Lentil Potato Patties with Cucumber Yogurt", { name: "Crispy Lentil Potato Patties", detail: "With cucumber yogurt" }],
  ["Chermoula Cauliflower and Chickpea Quinoa Bowls", { name: "Chermoula Quinoa Bowls", detail: "Cauliflower & chickpeas" }],
  ["Lemony Orzo with Roasted Broccoli and Walnuts", { name: "Lemony Orzo", detail: "Broccoli & walnuts" }],
]);

/**
 * A card's name and small second line. A trailing "(…)" moves to the second line ("Moscow Mule" / "Non-alcoholic",
 * "Ajiaco" / "Colombian Chicken and Potato Soup"), so a narrow card never breaks a line inside the brackets.
 */
export function compact_recipe_title(title: string): { name: string; detail: string | null } {
  const short = SHORT_TITLES.get(title);
  if (short) return short;
  const bracket = /^(.+?)\s*\(([^()]+)\)$/.exec(title.trim());
  if (!bracket) return { name: title, detail: null };
  return { name: bracket[1], detail: bracket[2].charAt(0).toUpperCase() + bracket[2].slice(1) };
}
