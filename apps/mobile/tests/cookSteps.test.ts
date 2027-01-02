// What cooking mode reads out of a recipe's steps: times for the timer buttons, and the ingredients each step uses.
import { expect, it } from "vitest";
import { spoken_text } from "../src/cook/spoken";
import {
  clock_text,
  cook_screens,
  MAX_TIMER_MINUTES,
  shared_ingredients,
  step_ingredients,
  step_minutes,
  step_parts,
  step_timers,
  timer_name,
} from "../src/cook/steps";
import recipes from "../src/recipes/collection.json";
import type { Ingredient } from "../src/recipes/types";

const LIBRARY = recipes as unknown as Record<string, { title: string; steps: string[]; ingredients: Ingredient[] }>;
const list = (items: string[]): Ingredient[] => items.map((item) => ({ amount: "1", unit: "", item }));
const used = (steps: string[], items: string[]) => step_ingredients(steps, list(items), "").map((here) => here.map((i) => items[i]));

it("reads the times a step names, the shorter end of a range", () => {
  for (const [step, minutes] of [
    ["Stir for 30 to 40 minutes until dark.", [30]],
    ["Simmer 1 hour, skimming fat.", [60]],
    ["Simmer 1 1/2 to 2 hours more.", [90]],
    ["Roast 1 hour 10 minutes to 1 hour 20 minutes.", [70]],
    ["Cook 8 to 10 minutes. Add the garlic and cook 1 minute.", [8, 1]],
    ["Cook exactly 6 1/2 minutes.", [6.5]],
    ["Rest 15 minutes before carving.", [15]],
    // Every way to write part of an hour in someone's own recipe.
    ["Simmer for 1/2 hour.", [30]],
    ["Simmer for ½ hour.", [30]],
    ["Simmer 1/2 to 3/4 hour.", [30]],
    ["Simmer 1½ hours.", [90]],
    ["Simmer 1-1/2 hours.", [90]],
    ["Simmer 1 and 1/2 hours.", [90]],
    ["Simmer 1.5 hours.", [90]],
    ["Simmer 2-3 hours.", [120]],
    ["Simmer 1/2-hour.", [30]],
    // An amount it can't read offers nothing, never a part of it.
    ["Simmer 1:30 hours.", []],
    ["Simmer 1,5 hours.", []],
    // Nothing to count down.
    ["Whisk for 30 seconds.", []],
    ["Bake, basting every 15 minutes.", []],
    ["Boil for 2 minutes less than the package says.", []],
    ["Chill 8 hours.", []],
    ["Heat the oven to 375°F in a 9 x 13 inch dish.", []],
  ] as [string, number[]][])
    expect(step_minutes(step), step).toEqual(minutes);
});

it("says what a timer is for, from the words before its time", () => {
  for (const [step, names] of [
    ["Simmer 1 hour, skimming fat.", ["Simmer"]],
    ["Cover and cook on low for 18 minutes, then rest for 10 minutes off the heat.", ["Cook", "Rest"]],
    ["Whisk the oil and flour over medium heat, stirring constantly for 30 to 40 minutes.", ["Whisk"]],
    ["Let the dough rise for 1 hour.", [null]],
    ["Cover and let it rise for 1 hour.", ["Rise"]],
    // Words that are things here: brown rice, high heat, the rest.
    ["Add the brown rice and the rest of the broth for 20 minutes.", [null]],
    ["Fry the onion over high heat for 5 minutes.", ["Fry"]],
  ] as [string, (string | null)[]][])
    expect(
      step_timers(step).map(({ name }) => name),
      step,
    ).toEqual(names);
});

it("splits a long step between its sentences, one action at a time, and never loses a word", () => {
  const chicken_rice = Object.values(LIBRARY).find(({ steps }) =>
    steps.some((step) => step.startsWith("Heat the vegetable oil in a saucepan")),
  )!;
  const long = chicken_rice.steps.find((step) => step.startsWith("Heat the vegetable oil in a saucepan"))!;
  expect(cook_screens([long]).map(({ text, part, parts }) => [part, parts, text.split(" ").slice(0, 3).join(" ")])).toEqual([
    [0, 4, "Heat the vegetable"],
    [1, 4, "Fry half the"],
    [2, 4, "Add 3 cups"],
    [3, 4, "Cover and cook"],
  ]);
  // Short sentences stay together, and so does one that only explains the action before it.
  expect(cook_screens(["Remove. Rest 5 minutes."])).toHaveLength(1);
  const folding =
    "Fold the whipped cream into the melted chocolate in three additions with a large rubber spatula until no white streaks are left.";
  expect(cook_screens([`${folding} Don't overmix.`])).toHaveLength(1);
  expect(cook_screens([folding, `${folding} Chill the mousse in the fridge.`]).map(({ step }) => step)).toEqual([0, 1, 1]);
  for (const [id, { steps }] of Object.entries(LIBRARY))
    steps.forEach((step, i) => {
      const parts = cook_screens(steps).filter((screen) => screen.step === i);
      expect(parts.map(({ text }) => text).join(" "), id).toBe(step.trim().replace(/\s+/g, " "));
    });
});

it("writes recipe shorthand out for reading aloud", () => {
  for (const [written, said] of [
    ["Add 2 tbsp oil and 1 tsp salt.", "Add 2 tablespoons oil and 1 teaspoon salt."],
    ["Bake at 350°F for 20–25 minutes.", "Bake at 350 degrees Fahrenheit for 20 to 25 minutes."],
    ["Heat oven to 375 F (190 C).", "Heat oven to 375 degrees Fahrenheit (190 degrees Celsius)."],
    ["Stir in 1 1/2 cups milk and 1/4 tsp nutmeg.", "Stir in 1 and a half cups milk and a quarter teaspoon nutmeg."],
    ["Pour in 1½ oz gin.", "Pour in 1 and a half ounces gin."],
    ["Add the 1 lb beef.", "Add the 1 pound beef."],
    ["Simmer 11 minutes.", "Simmer 11 minutes."],
  ])
    expect(spoken_text(written)).toBe(said);
});

it("names timers and shows the time left", () => {
  expect([30, 60, 70, 6.5, 0.5 + 60].map(timer_name)).toEqual(["30 min", "1 hr", "1 hr 10 min", "6 1/2 min", "1 hr 1/2 min"]);
  expect([5, 768, 3900].map(clock_text)).toEqual(["0:05", "12:48", "1:05:00"]);
});

it("marks a step's times and temperatures without changing a word, in every recipe", () => {
  expect(step_parts("Cook 5 minutes, then rest.")).toEqual([
    { text: "Cook ", strong: false },
    { text: "5 minutes", strong: true },
    { text: ", then rest.", strong: false },
  ]);
  const bold = (step: string) => step_parts(step).flatMap((part) => (part.strong ? [part.text] : []));
  expect(bold("Roast 40 minutes, until it reaches 165°F inside.")).toEqual(["40 minutes", "165°F"]);
  expect(bold("Heat oven to 375 F (190 C).")).toEqual(["375 F", "190 C"]);
  expect(bold("Grill at 500 to 550°F in a 13 cm pan for 12 cookies.")).toEqual(["500 to 550°F"]);
  for (const [id, { steps }] of Object.entries(LIBRARY))
    for (const step of steps) {
      expect(
        step_parts(step)
          .map((part) => part.text)
          .join(""),
        id,
      ).toBe(step);
      for (const minutes of step_minutes(step)) expect(minutes > 0 && minutes <= MAX_TIMER_MINUTES, id).toBe(true);
    }
});

it("gives each gumbo step its own ingredients, once", () => {
  const { title, steps, ingredients } = LIBRARY.gumbo;
  const items = step_ingredients(steps, ingredients, title).map((here) => here.map((i) => ingredients[i].item.split(/[,(]/)[0].trim()));
  expect(items).toEqual([
    ["vegetable oil", "all-purpose flour"],
    ["onion", "green bell pepper", "celery", "garlic"],
    ["chicken stock", "boneless chicken thighs", "gluten-free andouille sausage", "Cajun seasoning", "bay leaves"],
    // "Shred the chicken back into the pot" doesn't ask for more chicken.
    [],
    ["green onions", "cooked white rice", "filé powder"],
  ]);
});

it("tells like ingredients apart, and shows none when the step doesn't say which", () => {
  const onions = ["onion, chopped", "green onions, sliced"];
  expect(used(["Cook the onion.", "Top with the green onions."], onions)).toEqual([[onions[0]], [onions[1]]]);
  const tomatoes = ["tomato paste", "crushed tomatoes"];
  expect(used(["Stir in the tomato paste.", "Add the crushed tomatoes."], tomatoes)).toEqual([[tomatoes[0]], [tomatoes[1]]]);
  const oils = ["olive oil", "sesame oil"];
  expect(used(["Heat the oil.", "Finish with the sesame oil."], oils)).toEqual([[], [oils[1]]]);
  const sugars = ["granulated sugar", "packed brown sugar"];
  expect(used(["Beat in the sugars until creamy."], sugars)).toEqual([sugars]);
  expect(used(["Fry until golden brown in a large pot."], ["brown sugar", "large eggs"])).toEqual([[]]);
  // A divided ingredient is needed again; its line says it is divided.
  expect(used(["Melt the butter.", "Stir in the rest of the butter."], ["butter, divided"])).toEqual([
    ["butter, divided"],
    ["butter, divided"],
  ]);
  expect(used(["Brown the chicken."], ["boneless, skinless chicken thighs"])).toEqual([["boneless, skinless chicken thighs"]]);
});

it("doesn't take the dish, or a broth or dough named after something, for the ingredient itself", () => {
  /** The first words of the screen that first shows an ingredient. */
  const first_shown = (title: string, item: string) => {
    const { steps, ingredients } = Object.values(LIBRARY).find((recipe) => recipe.title === title)!;
    const texts = cook_screens(steps).map(({ text }) => text);
    const index = ingredients.findIndex((ingredient) => ingredient.item.includes(item));
    return texts[step_ingredients(texts, ingredients, title).findIndex((here) => here.includes(index))];
  };
  // Not at "A thick sauce keeps the lasagna from being watery", or with the pizza stone.
  expect(first_shown("Beef Lasagna", "lasagna noodles")).toContain("Boil the noodles");
  expect(first_shown("Pepperoni Pizza", "pizza dough")).toContain("Divide the dough");
  // The beef goes in when it is browned, not when it is returned, though there is beef broth as well.
  expect(first_shown("Beef Stew", "beef chuck")).toContain("Toss the beef with salt");
  expect(first_shown("Beef Stroganoff", "beef broth")).toContain("then the broth");
  // A dish named after its noodles does mean them.
  expect(first_shown("Cold Soba Noodles", "soba noodles")).toContain("Cook the soba");
});

/** What each screen of a library recipe lists, with its amounts. */
const listed = (title: string) => {
  const { steps, ingredients } = Object.values(LIBRARY).find((recipe) => recipe.title === title)!;
  const texts = cook_screens(steps).map(({ text }) => text);
  const here = step_ingredients(texts, ingredients, title);
  const lines = ingredients.map(({ amount, unit, item }) => `${amount} ${unit} ${item}`.replace(/\s+/g, " ").trim());
  return (words: string) => here[texts.findIndex((text) => text.includes(words))].map((i) => lines[i]);
};

it("shows both of two entries of one ingredient, each on its own step with its own amount (Lemon Bars)", () => {
  const bars = listed("Lemon Bars");
  expect(bars("Beat the butter")).toContain("1/2 cup powdered sugar");
  expect(bars("Beat the butter").join()).not.toContain("for dusting");
  expect(bars("dust with the remaining powdered sugar")).toEqual(["2 tbsp powdered sugar, for dusting"]);
  expect(bars("Whisk the eggs and sugar").join()).not.toContain("powdered sugar");
});

it("tells entries that share a name apart by amount, then use, then what is left", () => {
  const with_amounts = (steps: string[], items: [string, string, string][]) =>
    step_ingredients(
      steps,
      items.map(([amount, unit, item]) => ({ amount, unit, item })),
      "",
    );
  const soy: [string, string, string][] = [
    ["2", "tbsp", "soy sauce"],
    ["1", "tbsp", "soy sauce, for the marinade"],
  ];
  // By the amount, also written another way, and never by the end of a longer one.
  expect(with_amounts(["Toss with 1 tablespoon soy sauce.", "Stir in the 2 tbsp soy sauce."], soy)).toEqual([[1], [0]]);
  const cups: [string, string, string][] = [
    ["1/2", "cup", "flour, for the gravy"],
    ["1½", "cups", "flour"],
  ];
  expect(with_amounts(["Whisk 1 1/2 cups flour with the milk.", "Stir in ½ cup flour."], cups)).toEqual([[1], [0]]);
  // By the use, then by what no earlier step has taken.
  expect(with_amounts(["Marinate the beef in soy sauce.", "Add the soy sauce."], soy)).toEqual([[1], [0]]);
  expect(used(["Beat in the sugar.", "Add the sugar."], ["sugar, sifted", "sugar, packed"])).toEqual([
    // Nothing says which, so both are there to choose from: neither goes missing.
    ["sugar, sifted", "sugar, packed"],
    [],
  ]);
  // What is already in the pot isn't the next use's.
  expect(used(["Boil the rice in the water.", "Cook until the water is absorbed."], ["rice", "water", "water, for the greens"])[1]).toEqual(
    [],
  );
  // Two like things named in full are both used.
  const pair = ["light soy sauce", "dark soy sauce"];
  expect(used(["Pour in the light soy sauce, dark soy sauce and wine."], pair)).toEqual([pair]);
  expect(used(["Discard the onion.", "Top with the onion."], ["onion, sliced"])).toEqual([[], ["onion, sliced"]]);
});

it("never leaves out an ingredient the recipe lists twice and a step names, in the whole library", () => {
  const missing: string[] = [];
  let twice = 0;
  for (const { title, steps, ingredients } of Object.values(LIBRARY)) {
    const texts = cook_screens(steps).map(({ text }) => text);
    const placed = new Set(step_ingredients(texts, ingredients, title).flat());
    const names = ingredients.map(({ item }) =>
      item
        .replace(/\([^)]*\)/g, "")
        .split(",")[0]
        .trim()
        .toLowerCase(),
    );
    const again = names.flatMap((name, i) => (names.filter((other) => other === name).length > 1 ? [i] : []));
    if (again.length) twice += 1;
    for (const i of again) {
      const said = texts.filter((text) => text.toLowerCase().includes(names[i])).length;
      if (!placed.has(i) && said > names.slice(0, i).filter((name, j) => name === names[i] && placed.has(j)).length)
        missing.push(`${title}: ${ingredients[i].item}`);
    }
  }
  expect(twice).toBeGreaterThan(60);
  expect(missing).toEqual([]);
});

it("leaves out what a step says to do without", () => {
  const { title, steps, ingredients } = Object.values(LIBRARY).find((recipe) => recipe.title === "Sachertorte")!;
  const texts = cook_screens(steps).map(({ text }) => text);
  const last = step_ingredients(texts, ingredients, title)[texts.findIndex((text) => text.includes("without sugar"))].map(
    (i) => ingredients[i].item,
  );
  expect(last.join()).toContain("cream");
  expect(last.join()).not.toContain("sugar");
  expect(used(["Shake everything except the cola with ice.", "Top with the cola."], ["cola", "gin"])).toEqual([[], ["cola"]]);
  expect(used(["Blend all except the chicken and chocolate with broth."], ["chicken", "chocolate", "broth"])).toEqual([["broth"]]);
  expect(used(["Simmer without a lid, then stir in the cream."], ["cream"])).toEqual([["cream"]]);
  expect(used(["Don't add salt. Add the rice."], ["salt", "rice"])).toEqual([["rice"]]);
});

it("keeps things in a list apart, and a garnish out of the shaker", () => {
  const shown_with = (title: string, words: string) => {
    const { steps, ingredients } = Object.values(LIBRARY).find((recipe) => recipe.title === title)!;
    const texts = cook_screens(steps).map(({ text }) => text);
    return step_ingredients(texts, ingredients, title)[texts.findIndex((text) => text.includes(words))].map((i) => ingredients[i].item);
  };
  // "The eggs, yolk, cream" has whole eggs as well, not one egg yolk.
  const quiche = shown_with("Quiche Lorraine", "Whisk the eggs, yolk").join("; ");
  expect(quiche).toContain("large eggs");
  expect(quiche).toContain("yolk");
  expect(shown_with("Flan", "eggs, yolks").join("; ")).toContain("large eggs");
  expect(used(["Beat in the egg yolk."], ["large eggs", "egg yolk"])).toEqual([["egg yolk"]]);
  expect(shown_with("Espresso Martini", "Very hot coffee")).not.toContain("coffee beans, for garnish");
  expect(shown_with("Espresso Martini", "three coffee beans")).toContain("coffee beans, for garnish");
  const sour = ["gin", "fresh lemon juice", "lemon twist, for garnish"];
  expect(used(["Shake the gin and lemon.", "Garnish with the lemon twist."], sour)).toEqual([sour.slice(0, 2), sour.slice(2)]);
});

it("knows which amounts cover more than one step", () => {
  const shared = (steps: string[], items: Ingredient[]) => [...shared_ingredients(steps, items, "")].map((i) => items[i].item);
  const cups = (item: string) => ({ amount: "1", unit: "cup", item });
  expect(shared(LIBRARY.gumbo.steps, LIBRARY.gumbo.ingredients)).toEqual([]);
  expect(shared(["Add half the cheese.", "Top with the rest."], [cups("cheese")])).toEqual(["cheese"]);
  expect(shared(["Heat 1 tbsp of the oil.", "Add the onion."], [cups("oil"), cups("onion")])).toEqual(["oil"]);
  expect(shared(["Brush with butter.", "Stir in the butter."], [cups("butter")])).toEqual(["butter"]);
  // A time isn't an amount, and chicken put back in the pot is all of it.
  expect(shared(["Cook 5 minutes, then the garlic."], [cups("garlic")])).toEqual([]);
  const chicken = { amount: "2", unit: "lb", item: "chicken thighs" };
  expect(shared(["Brown the chicken and remove.", "Return the chicken to the pot."], [chicken])).toEqual([]);
  // What is left over is needed again.
  expect(used(["Add half the oil.", "Cook the onion in the remaining oil."], ["oil", "onion"])).toEqual([["oil"], ["oil", "onion"]]);
});

it("shows the step's own amount when a step names all of it, also for two entries of one thing", () => {
  const { title, steps, ingredients } = Object.values(LIBRARY).find((recipe) => recipe.title === "Lemon Bars")!;
  const texts = cook_screens(steps).map(({ text }) => text);
  // The flour is divided between two steps. Each powdered sugar is used whole, in its own step.
  expect([...shared_ingredients(texts, ingredients, title)].map((i) => ingredients[i].item)).toEqual(["all-purpose flour, divided"]);
  const oil = { amount: "3", unit: "tbsp", item: "oil" };
  expect([...shared_ingredients(["Heat 1 tbsp oil."], [oil], "")]).toEqual([0]);
  expect([...shared_ingredients(["Heat 3 tbsp oil."], [oil], "")]).toEqual([]);
});

it("places most of the library's ingredients in a step", () => {
  let all = 0;
  let placed = 0;
  for (const { title, steps, ingredients } of Object.values(LIBRARY)) {
    all += ingredients.length;
    placed += new Set(step_ingredients(steps, ingredients, title).flat()).size;
  }
  expect(placed / all).toBeGreaterThan(0.8);
});
