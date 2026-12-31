"""Checks the catalog build's nutrition and Plant-packed quantities (scripts/nutrition_rules.py).

    python3 -m unittest discover -s code_checks -p 'nutrition_test.py'
"""
import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from nutrition_foods import FOODS  # noqa: E402
from nutrition_rules import fingerprint, ingredient_grams, load_subset, match_food, measure_recipe, plant_packed, rule  # noqa: E402

SUBSET = load_subset()
RESOLVED = [f.resolve(SUBSET["foods"][f.sr]["weights"] if f.sr else []) for f in FOODS]


def line(text):
    amount, unit, item = text.split("|")
    return {"amount": amount, "unit": unit, "item": item}


def recipe(lines, servings=4):
    return {"servings": servings, "ingredients": [line(x) for x in lines]}


def grams(text):
    ing = line(text)
    food, _ = match_food(RESOLVED, ing["item"])
    return food.key, ingredient_grams(food, ing)[0]


STEW = ["2|tbsp|olive oil", "1||onion, chopped", "3|cloves|garlic, minced", "1|cup|dried red lentils, rinsed",
        "1|can (14.5 oz)|diced tomatoes", "4|cups|water", "4|cups|baby spinach", "1|tsp|ground cumin", "1|tsp|salt"]


class Grams(unittest.TestCase):
    def test_hard_apple_cider_is_not_estimated_as_apple_juice(self):
        hard, _ = match_food(RESOLVED, "dry hard apple cider, chilled")
        self.assertEqual(hard.key, "hard cider")
        self.assertTrue(hard.pending)
        self.assertEqual(grams("8|oz|non-alcoholic apple cider")[0], "apple juice")

    def test_alcohol_free_lager_is_not_estimated_as_regular_beer(self):
        lager, _ = match_food(RESOLVED, "alcohol-free lager")
        self.assertEqual(lager.key, "alcohol-free beer")
        self.assertTrue(lager.pending)
        self.assertEqual(grams("8|oz|lager")[0], "beer")

    def test_alcohol_free_spirits_are_not_counted_as_spirits(self):
        """An alcohol-free gin and tonic showed the same 172 calories as the regular one (audit of 2026-12-31)."""
        for item in ("alcohol-free gin", "non-alcoholic whiskey alternative", "alcohol-free tequila alternative",
                     "alcohol-free red aperitivo", "non-alcoholic sweet vermouth", "zero-proof spirit"):
            food, _ = match_food(RESOLVED, item)
            self.assertEqual(food.key, "alcohol-free spirit", item)
            self.assertTrue(food.pending, item)
        self.assertEqual(grams("2|oz|gin")[0], "spirit")
        self.assertEqual(grams("8|oz|non-alcoholic apple cider")[0], "apple juice")

    def test_plain_vermicelli_is_wheat_pasta(self):
        self.assertEqual(grams("1/4|cup|broken vermicelli")[0], "pasta")
        self.assertEqual(grams("8|oz|rice vermicelli, soaked")[0], "rice noodles")

    def test_raw_produce_uses_usda_household_weights(self):
        self.assertEqual(grams("1||onion, diced"), ("onion", (110.0, 110.0)))
        key, (lo, _) = grams("2||large carrots, diced")
        self.assertEqual(key, "carrots")
        self.assertEqual(lo, 2 * 72)

    def test_drained_cans_count_only_the_solids(self):
        _, drained = grams("1|can (15 oz)|chickpeas, drained and rinsed")
        _, whole = grams("1|can (14.5 oz)|diced tomatoes")
        self.assertAlmostEqual(drained[0], 15 * 28.3495 * 0.6, places=1)
        self.assertAlmostEqual(whole[0], 14.5 * 28.3495, places=1)

    def test_dry_and_cooked_grains_are_different_foods(self):
        self.assertEqual(grams("1|cup|basmati rice, rinsed")[0], "basmati rice")
        self.assertEqual(grams("2|cups|cooked rice")[0], "cooked rice")
        self.assertEqual(grams("1|cup|brown rice")[0], "brown rice")
        self.assertEqual(grams("2|cups|cooked brown rice")[0], "cooked brown rice")

    def test_ranges_keep_both_ends_and_written_piece_weights_win(self):
        self.assertEqual(grams("2-3|cups|baby spinach")[1], (2 * 30.0, 3 * 30.0))
        _, (lo, hi) = grams("4||cod fillets (about 5 oz each)")
        self.assertAlmostEqual(lo, 4 * 5 * 28.3495, places=1)
        self.assertEqual(lo, hi)

    def test_a_piece_word_in_the_item_is_its_unit(self):
        key, (lo, _) = grams("8||large green cabbage leaves")
        self.assertEqual(key, "cabbage")
        self.assertLess(lo, 8 * 100)  # eight leaves, not eight whole heads

    def test_whole_ingredient_names_beat_their_parts(self):
        self.assertEqual(grams("2|cups|chicken or vegetable broth")[0], "chicken broth")
        self.assertEqual(grams("1/2|cup|oil-packed sun-dried tomatoes, drained")[0], "sun-dried tomatoes")
        self.assertEqual(grams("30||square egg wonton wrappers")[0], "wonton wrappers")
        self.assertEqual(grams("1/4|cup|basil pesto made with vegetarian hard cheese and pine nuts")[0], "pesto")
        self.assertEqual(grams("1||gluten-free vegetable stock cube (such as Herb-Ox)")[0], "vegetable stock cubes")
        self.assertEqual(grams("2||chicken bouillon cubes")[0], "chicken bouillon")
        self.assertEqual(grams("2|cans (15 oz)|kidney beans, drained")[0], "red kidney beans")
        self.assertEqual(grams("1|can (15 oz)|pinto beans, drained")[0], "pinto beans")
        leaves = grams("1|jar (16 oz)|grape leaves, rinsed")[1][0]
        self.assertLess(leaves, 16 * 28.3495 * 0.9)
        self.assertAlmostEqual(grams("1|tbsp|kosher salt")[1][0], grams("3|tsp|kosher salt")[1][0])
        self.assertEqual(match_food(RESOLVED, "red chile sauce")[0].key, "chile sauce")
        self.assertEqual(match_food(RESOLVED, "Thai chili flakes")[0].key, "cayenne")
        self.assertEqual(match_food(RESOLVED, "makrut (kaffir) lime leaves, torn")[0].key, "small herbs")
        self.assertEqual(match_food(RESOLVED, "dried limes (loomi), pierced with a knife")[0].key, "small herbs")
        self.assertEqual(match_food(RESOLVED, "dried porcini mushrooms")[0].key, "dried porcini")
        self.assertEqual(match_food(RESOLVED, "dried shiitake mushrooms")[0].key, "dried shiitake")
        self.assertEqual(match_food(RESOLVED, "oyster or king oyster mushrooms, torn")[0].key, "oyster mushrooms")
        self.assertEqual(match_food(RESOLVED, "king oyster mushrooms, sliced")[0].key, "king oyster mushrooms")
        lo, hi = grams("1||whole chicken (4 to 5 lb)")[1]
        self.assertAlmostEqual(hi / lo, 5 / 4)
        self.assertAlmostEqual(grams("4||tomato slices")[1][0], 80)
        self.assertAlmostEqual(grams("4||lemon wedges")[1][0], 28)
        self.assertEqual(match_food(RESOLVED, "red wine vinaigrette")[0].key, "vinaigrette")
        sauced = measure_recipe(recipe(["1|lb|pork shoulder", "1 1/2|cups|red chile sauce"], 4), RESOLVED, SUBSET)
        self.assertIsNone(sauced["nutrition"])
        self.assertEqual(match_food(RESOLVED, "uncooked wild-rice blend")[0].key, "wild rice blend")
        self.assertEqual(match_food(RESOLVED, "long-grain parboiled rice, rinsed")[0].key, "parboiled rice")
        soaked = measure_recipe(recipe(["2|slices|white bread, soaked in 1 cup milk"], 4), RESOLVED, SUBSET)
        self.assertIn("milk", [r["food"] for r in soaked["ingredients"]])
        self.assertLess(grams("1|jar (12 oz)|roasted red peppers, drained")[1][0], 12 * 28.3495 * 0.7)
        mustard = measure_recipe(recipe(["1|lb|pork shoulder", "2|tbsp|Dijon mustard"], 4), RESOLVED, SUBSET)
        self.assertIn("calories", mustard["nutrition"]["at_least"])
        norma = measure_recipe(recipe(["1|lb|eggplant", "1/2|cup|olive oil, for frying, plus 2 tbsp"], 4), RESOLVED, SUBSET)
        self.assertGreater(norma["nutrition"]["batch"]["fat_g"], 25)
        self.assertIn("fat_g", norma["nutrition"]["at_least"])
        yassa = measure_recipe(recipe(["1|lb|onions, sliced, plus 1 can (15 oz) chickpeas, drained"], 4), RESOLVED, SUBSET)
        chickpeas = [r for r in yassa["ingredients"] if r["food"] == "chickpeas (canned)"][0]
        self.assertAlmostEqual(chickpeas["grams"][0], 15 * 28.3495 * 0.6, places=0)
        shared = measure_recipe(recipe(["1 1/2|lb|extra-firm tofu and oyster mushrooms, cut into pieces"], 4), RESOLVED, SUBSET)
        self.assertIsNone(shared["nutrition"])
        self.assertEqual(match_food(RESOLVED, "fresh thin wheat noodles")[0].cooked_yield, 1.3)
        mixed_pair = measure_recipe(recipe(["12|oz|mixed mushrooms and firm tofu, finely chopped"], 4), RESOLVED, SUBSET)
        self.assertIsNone(mixed_pair["nutrition"])
        mixed = measure_recipe(recipe(["1/2|cup|frozen peas and diced carrots", "1|cup|basmati rice"], 4), RESOLVED, SUBSET)
        self.assertIsNotNone(mixed["nutrition"])
        self.assertEqual(match_food(RESOLVED, "yellow and orange carrots, cut into thick matchsticks")[0].key, "carrots")
        fried = measure_recipe(recipe(["1|cup|flour", "1/4|cup|vegetable oil, plus more for frying"], 4), RESOLVED, SUBSET)
        self.assertIn("calories", fried["nutrition"]["at_least"])
        boiled = measure_recipe(recipe(["1|cup|basmati rice", "2|tbsp|salt, for the rice water, plus more to taste"], 4), RESOLVED, SUBSET)
        self.assertIn("sodium_mg", boiled["nutrition"]["at_least"])
        self.assertLess(boiled["nutrition"]["per_serving"]["sodium_mg"], 100)
        salted = measure_recipe(recipe(["1|lb|potatoes", "2|tsp|salt, plus more to taste"], 4), RESOLVED, SUBSET)
        self.assertIn("sodium_mg", salted["nutrition"]["at_least"])
        clams = measure_recipe(recipe(["3|cans (6.5 oz)|chopped clams, with juice"], 6), RESOLVED, SUBSET)
        self.assertEqual(clams["ingredients"][0]["food"], "canned clams")
        self.assertIsNone(clams["nutrition"])
        self.assertEqual(grams("1|packet (1.4 oz)|sinigang tamarind soup mix")[0], "soup mix")
        food, _ = match_food(RESOLVED, "salt-free Cajun seasoning")
        self.assertEqual(food.key, "spice blend")

    def test_the_first_named_food_wins(self):
        self.assertEqual(grams("2||dried red chilies, soaked in hot water")[0], "dried chiles")
        self.assertEqual(grams("4||large flour tortillas")[0], "flour tortillas")
        self.assertEqual(grams("1|cup|chickpea flour")[0], "chickpea flour")

    def test_a_flavored_drink_is_never_its_fruit(self):
        for item, food in {
            "apple brandy": "spirit", "100% agave tequila": "spirit", "vanilla vodka": "spirit",
            "bacon-washed bourbon": "spirit", "orange curaçao or triple sec": "liqueur", "orange liqueur": "liqueur",
            "sour apple schnapps": "liqueur", "pear liqueur": "liqueur", "banana liqueur": "liqueur",
            "kümmel (caraway liqueur)": "liqueur", "vegan ginger wine": "sweet wine", "dry hard apple cider, chilled": "hard cider",
            "orange, sliced": "orange", "apple cider": "apple juice", "bacon": "bacon", "agave syrup": "agave",
        }.items():
            self.assertEqual(match_food(RESOLVED, item)[0].key, food, item)

    def test_no_alcohol_in_the_catalog_is_counted_as_food(self):
        """The first food named wins, so a new flavor ("fig brandy") would be counted as the fruit until it is listed."""
        alcohol = re.compile(r"\b(?:rum|vodka|whiske?y|bourbon|tequila|mezcal|brandy|cognac|liqueurs?|schnapps|cura[cç]ao|"
                             r"ginger wine|triple sec|hard (?:apple )?cider)\b", re.I)
        groups = {"fruit", "vegetable", "protein", "sweetener", "nut", "grain", "fruit_juice"}
        catalog = json.loads((ROOT / "data" / "recipes" / "recipes.json").read_text(encoding="utf-8"))
        wrong = []
        for key, entry in catalog.items():
            for ingredient in entry["recipe"]["ingredients"]:
                item = ingredient["item"]
                if not alcohol.search(item) or re.search(r"non-alcoholic|alcohol-free|\bor\b.*(?:juice|broth|water)", item, re.I):
                    continue
                food, _ = match_food(RESOLVED, item)
                if food and (food.group in groups or food.key in {"ginger", "vanilla", "caraway"}):
                    wrong.append(f"{key}: {item} -> {food.key}")
        self.assertEqual(wrong, [])


class Nutrition(unittest.TestCase):
    def test_batch_and_per_serving_follow_the_yield(self):
        two = measure_recipe(recipe(STEW, servings=2), RESOLVED, SUBSET)["nutrition"]
        four = measure_recipe(recipe(STEW, servings=4), RESOLVED, SUBSET)["nutrition"]
        self.assertEqual(two["batch"], four["batch"])
        self.assertAlmostEqual(two["per_serving"]["calories"], 2 * four["per_serving"]["calories"], delta=0.2)

    def test_salt_to_taste_makes_sodium_a_minimum_not_zero(self):
        n = measure_recipe(recipe(STEW[:-1] + ["||salt, to taste"]), RESOLVED, SUBSET)["nutrition"]
        self.assertIn("sodium_mg", n["at_least"])
        self.assertNotIn("protein_g", n["at_least"])

    def test_a_main_ingredient_without_an_amount_means_no_nutrition(self):
        m = measure_recipe(recipe(STEW + ["||chicken thighs"]), RESOLVED, SUBSET)
        self.assertIsNone(m["nutrition"])
        self.assertEqual(m["unknown"], ["chicken thighs"])

    def test_garnishes_and_serving_sides_are_listed_not_counted(self):
        base = measure_recipe(recipe(STEW), RESOLVED, SUBSET)["nutrition"]
        more = measure_recipe(recipe(STEW + ["2|cups|cooked rice, for serving", "1||lemon wedges, to garnish"]), RESOLVED, SUBSET)["nutrition"]
        self.assertEqual(base["per_serving"], more["per_serving"])
        self.assertEqual(len(more["left_out"]), 2)

    def test_frying_oil_makes_energy_and_fat_minimums(self):
        n = measure_recipe(recipe(STEW + ["4|cups|neutral oil, for frying"]), RESOLVED, SUBSET)["nutrition"]
        self.assertEqual(sorted(set(n["at_least"]) & {"calories", "fat_g"}), ["calories", "fat_g"])

    def test_canned_dry_food_isnt_counted_at_dry_weight(self):
        canned = measure_recipe(recipe(["2|cans|black-eyed peas (15 oz each), drained and rinsed"], 1), RESOLVED, SUBSET)
        dry = measure_recipe(recipe(["1|cup|dried black-eyed peas"], 1), RESOLVED, SUBSET)
        self.assertLess(canned["nutrition"]["per_serving"]["calories"], 800)  # not 2 cans at dry weight (about 1,700)
        self.assertGreater(dry["nutrition"]["per_serving"]["calories"], 500)

    def test_salt_and_pepper_keeps_its_salt_and_bones_arent_meat(self):
        n = measure_recipe(recipe(STEW[:-1] + ["||salt and pepper"]), RESOLVED, SUBSET)["nutrition"]
        self.assertIn("sodium_mg", n["at_least"])
        bones = measure_recipe(recipe(["4|lb|beef bones (knuckle and marrow)", "8|cups|water"], 6), RESOLVED, SUBSET)
        self.assertEqual(bones["ingredients"][0]["food"], "soup bones")
        self.assertIsNone(bones["nutrition"])
        self.assertEqual(grams("3|lb|chicken wings, split into flats and drumettes")[0], "wings")

    def test_every_measured_food_on_a_combined_line_counts(self):
        both = measure_recipe(recipe(["1|lb|finely chopped mushrooms and 1 cup cooked brown lentils"], 4), RESOLVED, SUBSET)
        self.assertEqual([r["food"] for r in both["ingredients"]], ["mushrooms", "lentils (canned)"])
        momos = measure_recipe(recipe(["1|lb|finely chopped cabbage, squeezed dry, plus 1 grated carrot and 7 oz crumbled firm tofu"], 4),
                               RESOLVED, SUBSET)
        self.assertEqual([r["food"] for r in momos["ingredients"]], ["cabbage", "carrots", "tofu"])
        more = measure_recipe(recipe(["1/4|cup|soy sauce, plus 2 tbsp for the eggs"], 2), RESOLVED, SUBSET)
        self.assertEqual([r["food"] for r in more["ingredients"]], ["soy sauce", "soy sauce"])
        self.assertEqual(grams("2||heads romaine, chopped")[1][0], 2 * grams("1|head|romaine")[1][0])
        self.assertEqual(grams("20||spring roll wrappers")[0], "spring roll wrappers")

    def test_bone_in_cuts_count_only_their_meat(self):
        key, (lo, _) = grams("2|racks|baby back pork ribs (about 5 lb total)")
        self.assertEqual(key, "back ribs")
        self.assertAlmostEqual(lo, 5 * 453.592 * 0.63, delta=1)
        self.assertEqual(grams("3|lb|lamb neck or shoulder chops")[0], "lamb chops")
        self.assertEqual(grams("4|lb|beef chuck and short ribs")[0], "bone-in short ribs")
        self.assertEqual(grams("1||whole packer beef brisket (12 to 14 lb)")[0], "brisket")

    def test_unsalted_and_low_sodium_foods_keep_their_lower_sodium(self):
        self.assertEqual(grams("1|cup|cold unsalted butter, cubed")[0], "unsalted butter")
        self.assertEqual(grams("6|cups|low-sodium chicken broth")[0], "low-sodium chicken broth")
        self.assertEqual(grams("6|cups|low-sodium lamb or beef broth")[0], "low-sodium beef broth")
        salted = measure_recipe(recipe(["1|cup|butter"], 1), RESOLVED, SUBSET)["nutrition"]["per_serving"]["sodium_mg"]
        unsalted = measure_recipe(recipe(["1|cup|unsalted butter"], 1), RESOLVED, SUBSET)["nutrition"]["per_serving"]["sodium_mg"]
        self.assertLess(unsalted, salted / 10)

    def test_an_option_is_never_part_of_another_options_name(self):
        dough = measure_recipe(recipe(["1|lb|pizza or bread dough"], 4), RESOLVED, SUBSET)
        self.assertEqual(dough["ingredients"][0]["food"], "pizza dough")
        self.assertNotIn("Bread", dough["ingredients"][0]["sr"]["description"])
        dough = measure_recipe(recipe(["1|lb|store-bought pizza dough, or bread dough"], 4), RESOLVED, SUBSET)
        self.assertEqual(dough["ingredients"][0]["food"], "pizza dough")

    def test_cooked_foods_use_cooked_values(self):
        key, (lo, _) = grams("6|slices|cooked bacon")
        self.assertEqual(key, "cooked bacon")
        self.assertLess(lo, 6 * 15)
        self.assertEqual(grams("4||hard-boiled eggs, chopped")[0], "hard-boiled eggs")
        key, (lo, _) = grams("1||large egg white")
        self.assertEqual(key, "egg whites")
        self.assertLess(lo, 40)
        self.assertEqual(grams("3|cups|cooked, chilled rice")[0], "cooked rice")
        self.assertEqual(grams("2|cups|cooked long-grain rice")[0], "cooked rice")
        self.assertEqual(grams("1|lb|cooked lobster meat")[0], "cooked lobster")

    def test_a_cut_size_isnt_the_foods_size(self):
        self.assertEqual(grams("2||Yukon Gold potatoes, cut into large chunks")[1], grams("2||Yukon Gold potatoes")[1])
        self.assertGreater(grams("2||large potatoes")[1][0], grams("2||potatoes")[1][0])

    def test_cup_weights_follow_the_form_written(self):
        self.assertAlmostEqual(grams("1|cup|heavy cream")[1][0], 238, delta=1)
        self.assertAlmostEqual(grams("1|cup|small macaroni")[1][0], 122, delta=1)
        self.assertAlmostEqual(grams("1|cup|cubed day-old bread")[1][0], 35, delta=1)

    def test_not_canned_means_dry(self):
        dry = measure_recipe(recipe(["2|cups|dried chickpeas, soaked overnight (not canned)"], 1), RESOLVED, SUBSET)
        plain = measure_recipe(recipe(["2|cups|dried chickpeas"], 1), RESOLVED, SUBSET)
        self.assertEqual(dry["nutrition"]["per_serving"], plain["nutrition"]["per_serving"])

    def test_dairy_free_substitutes_never_get_dairy_values(self):
        for text, food in (("1|cup|plain unsweetened nut-free dairy-free yogurt made from soy", "soy yogurt"),
                           ("1/4|cup|vegan mayonnaise", "vegan mayonnaise"),
                           ("1/2|cup|finely crumbled vegan feta-style cheese", "dairy-free substitute")):
            m = measure_recipe(recipe([text], 2), RESOLVED, SUBSET)
            self.assertEqual(m["ingredients"][0]["food"], food, text)
            self.assertNotIn("Milk", (m["ingredients"][0].get("sr") or {}).get("description", ""), text)
            if food == "dairy-free substitute":
                self.assertIsNone(m["nutrition"], text)
        self.assertEqual(grams("1/2|cup|unsweetened soy milk")[0], "soy milk")

    def test_unknown_nutrients_stay_unknown(self):
        values = [v for e in json.loads((ROOT / "data/nutrition/recipe-nutrition.json").read_text()).values() if e["nutrition"]
                  for v in e["nutrition"]["per_serving"].values()]
        self.assertIn(None, values)  # some recipes have a nutrient USDA doesn't report for a main ingredient
        self.assertTrue(all(v is None or v >= 0 for v in values))


class PlantPacked(unittest.TestCase):
    T = rule()

    def test_dry_lentils_count_at_cooked_weight_and_water_is_left_out(self):
        p = measure_recipe(recipe(STEW), RESOLVED, SUBSET)["plant"]
        lentils_cooked = 192 * 2.4
        self.assertGreater(p["qualifying_g"], lentils_cooked)
        self.assertTrue(plant_packed(p, self.T))

    def test_raw_and_cooked_weights_compare_fairly(self):
        dry = measure_recipe(recipe(["1|cup|basmati rice", "1|cup|frozen peas"]), RESOLVED, SUBSET)["plant"]
        cooked = measure_recipe(recipe(["3|cups|cooked rice", "1|cup|frozen peas"]), RESOLVED, SUBSET)["plant"]
        self.assertAlmostEqual(dry["share"], cooked["share"], delta=0.05)

    def test_missing_amounts_and_alternatives_stay_careful(self):
        unknown = measure_recipe(recipe(STEW + ["||chicken thighs"]), RESOLVED, SUBSET)["plant"]
        self.assertIn("unknown", unknown)
        either = measure_recipe(recipe(STEW[:4] + ["2|cups|cooked couscous or brown rice"]), RESOLVED, SUBSET)
        row = [r for r in either["ingredients"] if r.get("alternatives")]
        self.assertTrue(row)
        alone = measure_recipe(recipe(STEW[:4] + ["2|cups|cooked brown rice"]), RESOLVED, SUBSET)["plant"]
        self.assertLess(either["plant"]["qualifying_g"], alone["qualifying_g"])

    def test_named_options_are_used_but_listed_ingredients_never_replace_a_mixture(self):
        fish = measure_recipe(recipe(["1 1/2|lb|firm white fish (cod, halibut or mahi-mahi), cubed"], 4), RESOLVED, SUBSET)
        self.assertEqual(fish["ingredients"][0]["food"], "cod")
        named = measure_recipe(recipe(["1 1/2|lb|firm white fish fillets (such as cod, halibut or snapper)"], 4), RESOLVED, SUBSET)
        self.assertEqual(named["ingredients"][0]["food"], "cod")
        flying = measure_recipe(recipe(["8||flying fish fillets, or 1 1/2 lb thin white fish fillets, such as tilapia"], 4), RESOLVED, SUBSET)
        self.assertEqual(flying["ingredients"][0]["food"], "flying fish")
        self.assertIsNone(flying["nutrition"])
        for text, food in (("1/4|cup|mirin", "mirin"), ("1|tbsp|gochujang (Korean chili paste)", "gochujang"),
                           ("12|oz|fresh wheat udon noodles", "udon"), ("16|oz|mascarpone, at room temperature", "mascarpone"),
                           ("1 1/2|lb|thick wheat noodles", "fresh noodles")):
            self.assertEqual(measure_recipe(recipe([text], 4), RESOLVED, SUBSET)["ingredients"][0]["food"], food, text)
        plain_fish = measure_recipe(recipe(["2|lb|firm white fish steaks"], 4), RESOLVED, SUBSET)
        self.assertEqual(plain_fish["ingredients"][0]["food"], "white fish")
        self.assertIsNotNone(plain_fish["nutrition"])
        self.assertIsNotNone(fish["nutrition"])
        batter = measure_recipe(recipe(["3|cups|dosa batter (fermented rice and urad dal)"], 4), RESOLVED, SUBSET)
        self.assertEqual(batter["ingredients"][0]["food"], "dosa batter")
        self.assertIsNone(batter["nutrition"])

    def test_potatoes_and_seasonings_arent_plants_for_the_label(self):
        p = measure_recipe(recipe(["2|lb|potatoes", "4|cloves|garlic", "1|cup|chopped parsley", "1|tbsp|olive oil"]), RESOLVED, SUBSET)["plant"]
        self.assertEqual(p["qualifying_g"], 0)

    def test_thresholds_need_share_amount_and_variety(self):
        ok = {"qualifying_g": 800, "dish_g": 1200, "share": 0.67, "per_serving_g": 200, "plants": 3}
        self.assertTrue(plant_packed(ok, self.T))
        self.assertFalse(plant_packed({**ok, "share": 0.4}, self.T))
        self.assertFalse(plant_packed({**ok, "per_serving_g": 100}, self.T))
        self.assertFalse(plant_packed({**ok, "plants": 1}, self.T))
        self.assertFalse(plant_packed({"unknown": "no amount"}, self.T))


class DrinkGarnishes(unittest.TestCase):
    def test_peels_and_twists_are_not_whole_fruit(self):
        for garnish in ["wide orange peel", "lemon twist", "twist of lime", "grapefruit peel"]:
            base = {**recipe(["2|oz|gin"], 1), "cocktail": {"alcoholic": True}}
            decorated = {**base, "ingredients": base["ingredients"] + [line(f"1||{garnish}")]}
            plain = measure_recipe(base, RESOLVED, SUBSET)
            measured = measure_recipe(decorated, RESOLVED, SUBSET)
            self.assertEqual(measured["nutrition"]["per_serving"], plain["nutrition"]["per_serving"])
            self.assertIn(garnish, measured["nutrition"]["left_out"])
            self.assertEqual(measured["plant"], plain["plant"])

    def test_counted_fruit_and_cucumber_cuts_use_piece_portions(self):
        for text, expected in [("1||orange half-wheel", 131 / 16),
                               ("2||thin slices of cucumber", 2 * 301 / 66),
                               ("2|slices|orange", 2 * 131 / 8),
                               ("1|wedge|lemon", 7), ("1|half-wheel|lime", 67 / 16)]:
            measured = measure_recipe({**recipe([text], 1), "cocktail": {"alcoholic": False}}, RESOLVED, SUBSET)
            self.assertAlmostEqual(measured["ingredients"][0]["grams"][0], expected, places=1, msg=text)
            self.assertLess(measured["nutrition"]["per_serving"]["calories"], 20, text)
        measured = measure_recipe({**recipe(["1-2||orange wheels"], 1), "cocktail": {"alcoholic": False}}, RESOLVED, SUBSET)
        self.assertEqual(measured["ingredients"][0]["grams"], [16.4, 32.8])
        self.assertTrue(any("Relish portion estimate" in n for n in measured["nutrition"]["notes"]))

    def test_cutting_a_whole_fruit_does_not_change_its_count(self):
        for text, expected in [("1||orange, cut into slices", 131), ("2||oranges, sliced", 262)]:
            measured = measure_recipe({**recipe([text], 1), "cocktail": {"alcoholic": False}}, RESOLVED, SUBSET)
            self.assertEqual(measured["ingredients"][0]["grams"][0], expected)

    def test_whole_fruit_and_juice_still_count(self):
        for item in ["orange", "fresh orange juice"]:
            drink = {**recipe([f"1|oz|{item}"], 1), "cocktail": {"alcoholic": True}}
            measured = measure_recipe(drink, RESOLVED, SUBSET)
            self.assertGreater(measured["nutrition"]["per_serving"]["calories"], 0)
            self.assertNotIn(item, measured["nutrition"]["left_out"])


class Fingerprint(unittest.TestCase):
    def test_any_change_to_amounts_items_or_yield_changes_it(self):
        a = recipe(STEW)
        self.assertNotEqual(fingerprint(4, a["ingredients"]), fingerprint(6, a["ingredients"]))
        edited = [dict(i) for i in a["ingredients"]]
        edited[0]["amount"] = "3"
        self.assertNotEqual(fingerprint(4, a["ingredients"]), fingerprint(4, edited))

    def test_matches_the_app(self):
        # The same text and value as apps/mobile/tests/nutrition.test.ts
        self.assertEqual(fingerprint(2, [line("1|cup|red lentils"), line("2||tomatoes, ½ diced")]), APP_FINGERPRINT)


APP_FINGERPRINT = "69cce8ae02"

if __name__ == "__main__":
    unittest.main()
