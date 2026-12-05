// Short titles for compact cards. The full names stay on the recipe page, in search, and in accessibility labels.
const SHORT_TITLES = new Map([
  ["Turkey Meatballs with Couscous and Roasted Vegetables", { name: "Turkey Meatballs with Couscous", detail: "With roasted vegetables" }],
  ["Crispy Lentil Potato Patties with Cucumber Yogurt", { name: "Crispy Lentil Potato Patties", detail: "With cucumber yogurt" }],
  ["Chermoula Cauliflower and Chickpea Quinoa Bowls", { name: "Chermoula Quinoa Bowls", detail: "Cauliflower & chickpeas" }],
  ["Lemony Orzo with Roasted Broccoli and Walnuts", { name: "Lemony Orzo", detail: "Broccoli & walnuts" }],
]);

export const compact_recipe_title = (title: string) => SHORT_TITLES.get(title) ?? { name: title, detail: null };
