# Diet options: items that need a person to check

Made by `scripts/diet_review_doc.py` from the audit in `apps/mobile/tests/dietAudit.test.ts` (rules in
`apps/mobile/src/recipes/diets.ts`, hand decisions in `apps/mobile/src/recipes/dietReview.json`).
Until an item here is checked, the app shows **neither** an "Already …" label **nor** a "Make it …" option
for that diet. To settle one, name a checked brand in the recipe ("vegan sweet vermouth (such as Dolin Rouge)")
or add a decision for it to `dietReview.json` (`fits`, `option` or `none`, with the reason).

## Totals

Options shown before the audit: 6438 (every diet on every recipe). Now: 2293.

| Diet | Already fits | Option | Can't be adapted | Needs review |
|---|---|---|---|---|
| vegetarian | 631 | 371 | 0 | 0 |
| vegan | 429 | 547 | 0 | 26 |
| gluten-free | 627 | 358 | 0 | 17 |
| dairy-free | 680 | 287 | 0 | 35 |
| nut-free | 892 | 95 | 0 | 15 |
| low-carb | 52 | 209 | 741 | 0 |
| non-alcoholic | 0 | 426 | 0 | 0 |

## Rules used

- Decided from each recipe's ingredients and garnish, never its name alone. An ingredient line's "X or Y" counts as fitting when Y is a real substitute ("butter or oil").
- A word in front of an ingredient settles it for that diet only: "vegan sweet vermouth", "gluten-free soy sauce", "dairy-free panko", "nut-free amaretto", "sugar-free simple syrup".
- An option is offered only when something must change. It is not offered when what breaks the diet is the heart of the dish: named in the title ("Beef Pho", "Cheese Omelet") or marked by hand in `dietReview.json` (ceviche, piña colada, fesenjan…).
- Vegetarian: no meat, fish or gelatin, and no Parmesan or pecorino (animal rennet); a vegetarian hard cheese is the swap.
- Low-carb (Ben's choice): already low-carb with no grains, bread, pasta, rice, potatoes, corn, beans, sugar, syrup, juice or sweet liqueur. Offered when the carbs are sugar, a sauce thickener, a coating or a side; not when a starch or batter is the dish, or a liqueur or juice carries a drink.
- Nut-free (Ben's choice): peanuts, tree nuts and coconut all count.
- Gluten: distilled spirits (whisky, vodka) and ginger beer count as gluten-free; beer, soy sauce, malt vinegar and wheat products don't.
- Non-alcoholic: offered only for alcoholic drinks (every drink in the collection is alcoholic).
- Labels and options are recipe checks, not allergy guarantees: they don't cover cross-contact, and brands change their recipes.

## Brands named in the recipes

| Brand | Settles | Source |
|---|---|---|
| Dolin vermouth (Rouge, Dry, Blanc) | vegan | Barnivore, company email Sept 2024; Waitrose label |
| Lillet (all) | vegan | Barnivore, company email Apr 2018; lillet.com |
| Guinness (all) | vegan | Barnivore, company emails 2021–22 |
| Miller High Life | vegan | Barnivore, MillerCoors email |
| Moët & Chandon Champagne | vegan | Barnivore, company email |
| Mionetto Organic Prosecco | vegan | US retail label (Hannaford) |
| Tio Pepe fino sherry | vegan | Barnivore, González Byass email Feb 2022; Ocado label |
| La Gitana manzanilla | vegan | Enotria and Laithwaites labels |
| Harveys amontillado | vegan | Enotria label |
| Barbadillo Oloroso Seco | vegan | Grapevine label |
| Cockburn's Special Reserve port | vegan | Barnivore, company email May 2019 |
| Bonterra white wines | vegan | Bonterra site; Barnivore company email |
| Yellow Tail red wines | vegan | Healthline and Domino, citing Barnivore |
| Disaronno | nut-free | AAAAI Ask the Expert; Disaronno statement |
| Lea & Perrins Worcestershire (US) | gluten-free | Kraft Heinz product page |
| Hershey's chocolate syrup | gluten-free | Hershey's label |
| McCormick Gluten Free Taco Seasoning | gluten-free | McCormick; certified gluten-free (contains milk) |
| Aidells Cajun Style andouille | gluten-free | Aidells label |
| Herb-Ox bouillon | gluten-free | Celiac.com brand list |
| Ibarra Mexican chocolate | dairy-free | ingredients: sugar, cacao, soy lecithin, cinnamon |
| Kikkoman panko (plain) | dairy-free | Kikkoman ingredients: wheat flour, sugar, yeast, salt |

## Still to check: Vegan (26)

- **Algonquin**: check "dry vermouth"
- **Black and Tan**: check "pale ale beer, chilled", "Guinness or other dry stout, chilled"
- **Bronx Cocktail**: check "dry vermouth"
- **Bruschetta al Pomodoro**: check "crusty Italian bread, 1/2 inch thick"
- **Buddha's Delight (Lo Han Jai)**: check "Shaoxing wine"
- **Caponata with White Beans**: check "red wine vinegar"
- **Cynar Spritz**: check "chilled sparkling wine"
- **Fattoush**: check "pita breads, split and torn into bite-size pieces"
- **Fog Cutter**: check "cream sherry, to float"
- **Fried Spring Rolls**: check "spring roll wrappers"
- **Gazpacho Andaluz**: check "day-old white bread, crusts removed", "sherry vinegar"
- **Georgian Lobio with Walnuts**: check "red wine vinegar"
- **Hummus**: check "warm pita bread, to serve"
- **Muhammara**: check "dried breadcrumbs"
- **Panzanella (Tomato and Bread Salad)**: check "day-old crusty wheat bread, cut into 1-inch cubes", "red wine vinegar"
- **Sake Plum Cooler**: check "sake"
- **Sgroppino**: check "prosecco, chilled"
- **Shandy**: check "lager, chilled"
- **Shawarma-Spiced Chickpea Pitas**: check "wheat pita breads"
- **Snakebite**: check "lager, chilled"
- **Terremoto**: check "chilled sweet white wine"
- **Tinto de Verano**: check "red wine"
- **Tuscan Ribollita**: check "slices rustic wheat bread"
- **Vada Pav**: check "soft pav or dinner rolls, split"
- **White Port and Tonic**: check "white port"
- **Zaza**: check "Dubonnet Rouge"

## Still to check: Gluten-free (17)

- **Brazilian Feijoada**: check "smoked sausage (linguiça), sliced"
- **Brunswick Stew**: check "barbecue sauce", "Worcestershire sauce"
- **Cajun Shrimp and Corn Rice Skillet**: check "salt-free Cajun seasoning"
- **Currywurst**: check "fresh bratwursts (about 1 lb)"
- **Doenjang Jjigae (Korean Soybean Paste Stew)**: the recipe lists wheat
- **Efo Riro**: check "chicken bouillon cube"
- **Fabada Asturiana**: check "morcilla (Spanish blood sausage)"
- **Idli Sambar**: check "sambar powder"
- **Jambalaya**: check "Creole seasoning"
- **Lowcountry Boil**: check "smoked sausage (kielbasa), cut into 2-inch pieces"
- **Matcha Shochu Oat Latte**: check "unsweetened oat milk"
- **Miso Cod with Broccoli and Brown Rice**: check "white miso paste"
- **Miso Soup**: check "miso paste (white or red), plus more to taste"
- **Miso-Glazed Eggplant Rice Bowls**: check "white miso"
- **Oven-Baked BBQ Ribs**: check "barbecue sauce"
- **Red Beans and Rice**: check "andouille sausage, sliced into coins"
- **Shrimp and Grits**: check "Cajun seasoning"

## Still to check: Dairy-free (35)

- **BLT Sandwich**: check "sandwich bread, toasted"
- **Beef Empanadas**: check "empanada dough rounds"
- **Bigos (Polish Hunter's Stew)**: check "rye bread or boiled potatoes, to serve"
- **Bruschetta al Pomodoro**: check "crusty Italian bread, 1/2 inch thick"
- **Caldo Verde (Portuguese Kale Soup)**: check "black pepper and crusty cornbread (broa), to serve"
- **Cassoulet**: check "dried breadcrumbs"
- **Chickpea Spinach Shakshuka**: check "wheat pita breads"
- **Choripán**: check "crusty rolls"
- **Cioppino**: check "sourdough bread, toasted"
- **Crispy Coconut Fish with Mango Salsa**: check "panko breadcrumbs"
- **Fattoush**: check "pita breads, split and torn into bite-size pieces"
- **Full English Breakfast**: check "white bread"
- **Gazpacho Andaluz**: check "day-old white bread, crusts removed"
- **Greek Beef Stifado**: check "slices rustic wheat bread"
- **Hawawshi**: check "pita breads with pockets"
- **Hummus**: check "warm pita bread, to serve"
- **Lemon Garlic Turkey Meatballs and Bulgur**: check "plain wheat breadcrumbs"
- **Mole Poblano**: check "bread, torn"
- **Muhammara**: check "dried breadcrumbs"
- **Orecchiette con Cime di Rapa**: check "dried breadcrumbs"
- **Palestinian Musakhan**: check "large pocketless pita breads or taboon flatbreads"
- **Panzanella (Tomato and Bread Salad)**: check "day-old crusty wheat bread, cut into 1-inch cubes"
- **Pork Banh Mi**: check "Vietnamese baguettes or soft French rolls"
- **Pork Meatballs with Ginger Broth**: check "plain wheat breadcrumbs"
- **Pork Schnitzel**: check "fine dry breadcrumbs"
- **Pulled Pork Sandwich**: check "soft buns"
- **Sauerbraten**: check "gingersnap cookies, crushed"
- **Scotch Eggs**: check "panko breadcrumbs"
- **Shawarma-Spiced Chickpea Pitas**: check "wheat pita breads"
- **Sloppy Joes**: check "hamburger buns, split and toasted"
- **Sri Lankan Kottu Roti**: check "paratha or roti, cut into thin strips"
- **Turkey Club Sandwich**: check "sandwich bread, toasted"
- **Turkey Meatballs with Couscous and Roasted Vegetables**: check "plain wheat breadcrumbs"
- **Tuscan Ribollita**: check "slices rustic wheat bread"
- **Vada Pav**: check "soft pav or dinner rolls, split"

## Still to check: Nut-free (15)

- **Brazilian Coxinha**: the description or method mentions walnut
- **Chartreuse Swizzle**: check "falernum"
- **Conchas**: the description or method mentions walnut
- **Corn 'n' Oil**: check "falernum"
- **Illegal**: check "falernum"
- **Muffuletta**: check "thinly sliced mortadella"
- **Pasta alla Genovese (Neapolitan Onion Ragù)**: the description or method mentions pesto
- **Pearl Diver**: check "falernum"
- **Pink Squirrel**: check "crème de noyaux"
- **Royal Bermuda Yacht Club**: check "falernum"
- **Shrimp Étouffée**: the description or method mentions peanut
- **Tangerine Pink Pepper Gin Collins**: pink peppercorn can cross-react with cashew or pistachio allergy; this recipe is not verified nut-free
- **Test Pilot**: check "velvet falernum"
- **Three Dots and a Dash**: check "velvet falernum"
- **Zombie**: check "falernum"
