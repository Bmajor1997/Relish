"""Duplicate-recipe detection (scripts/recipe_similarity.py, scripts/review_similar_recipes.py).

The fixtures are real recipe pairs copied from data/recipes/recipes.json on 2026-12-02, so they stay put when the
catalog changes. The 2026-12-02 audit found the Mujadara pair (the same recipe added twice) scored 0.71 against the
old 0.8 cut-off, because preparation words ("picked over", "divided", "boiling") counted as differences.
"""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
from review_similar_recipes import candidates, unresolved  # noqa: E402
from recipe_similarity import compare, ingredient_key  # noqa: E402

FIXTURES = json.loads((ROOT / 'code_checks/fixtures/similar-recipes.json').read_text(encoding='utf8'))


def entry(kind, *items):
    return {'kind': kind, 'recipe': {'ingredients': [{'item': item} for item in items]}}


def verdict(a, b):
    return compare(FIXTURES[a]['recipe'], FIXTURES[b]['recipe'])[0]


class IngredientNormalizationTests(unittest.TestCase):
    def test_preparation_amounts_and_plurals_dont_change_an_ingredient(self):
        # "Dried" is kept (dried apricots aren't fresh ones), so these match by containing each other's words.
        self.assertLessEqual(ingredient_key('brown lentils'), ingredient_key('1 cup dried brown lentils, rinsed and picked over'))
        self.assertEqual(ingredient_key('1 cup brown lentils, rinsed and picked over'), ingredient_key('brown lentils'))
        self.assertEqual(ingredient_key('3 cups water, plus more for boiling lentils'), ingredient_key('water, divided'))
        self.assertEqual(ingredient_key('2 large Onions, thinly sliced'), ingredient_key('onion'))
        self.assertEqual(ingredient_key('Garbanzo beans (15 oz), drained'), ingredient_key('chickpea beans'))
        self.assertEqual(ingredient_key('Jalapeños'), ingredient_key('jalapeno'))

    def test_words_that_change_what_an_ingredient_is_are_kept(self):
        self.assertNotEqual(ingredient_key('dry vermouth'), ingredient_key('sweet vermouth'))
        self.assertNotEqual(ingredient_key('smoked salmon'), ingredient_key('salmon'))
        self.assertNotEqual(ingredient_key('pasteurized egg whites'), ingredient_key('egg whites'))
        self.assertNotEqual(ingredient_key('white rum'), ingredient_key('dark rum'))


class DuplicateDetectionTests(unittest.TestCase):
    def test_the_mujadara_pair_is_a_confirmed_duplicate(self):
        self.assertEqual(verdict('mujadara-lentils-rice', 'mujaddara-rice-lentils'), 'duplicate')
        pairs = candidates({k: FIXTURES[k] for k in ('mujadara-lentils-rice', 'mujaddara-rice-lentils')})
        self.assertEqual([(a, b) for _, a, b in pairs], [('mujadara-lentils-rice', 'mujaddara-rice-lentils')])

    def test_the_peanut_noodles_are_flagged_for_a_person_to_review(self):
        self.assertEqual(verdict('peanut-sesame-noodles-with-cucumber', 'sesame-peanut-noodles'), 'review')

    def test_named_variations_are_for_review_never_duplicates(self):
        for a, b in [('manhattan', 'perfect-manhattan'), ('dry-manhattan', 'perfect-manhattan'), ('gin-fizz', 'john-collins'),
                     ('gold-rush', 'gold-mine-cocktail')]:
            self.assertEqual(verdict(a, b), 'review', (a, b))

    def test_different_dishes_that_share_a_name_or_a_base_are_not_flagged(self):
        for a, b in [('ratatouille', 'rustic-ratatouille-bread'), ('borscht', 'beet-cabbage-borscht'),
                     ('margarita', 'tommy-s-margarita'), ('shakshuka', 'chickpea-spinach-shakshuka'),
                     ('ti-punch', 'tiki-punch'), ('brooklyn', 'brooklynite'), ('chicken-marsala', 'chicken-tikka-masala')]:
            self.assertNotEqual(verdict(a, b), 'duplicate', (a, b))
        # Unrelated drinks with the same shape (spirit, lime, sugar) are at most for review.
        self.assertNotEqual(verdict('daiquiri', 'gimlet'), 'duplicate')

    def test_different_kind_or_ingredients_do_not_match(self):
        recipes = {'a': entry('meal', 'gin', 'lemon', 'syrup'), 'b': entry('cocktail', 'gin', 'lemon', 'syrup'),
                   'c': entry('meal', 'chicken', 'rice', 'peas')}
        self.assertEqual(candidates(recipes), [])

    def test_synonyms_and_preparation_words_match(self):
        recipes = {'a': entry('meal', 'garbanzo beans', 'fresh lemon juice', 'olive oil'),
                   'b': entry('meal', 'chickpea beans', 'lemon juice', 'olive oil')}
        self.assertEqual(candidates(recipes), [(1.0, 'a', 'b')])

    def test_staples_alone_never_make_recipes_alike(self):
        recipes = {'a': entry('meal', 'salt', 'water', 'olive oil', 'beef'), 'b': entry('meal', 'salt', 'water', 'olive oil', 'tofu')}
        self.assertEqual(candidates(recipes), [])


class ReviewDecisionTests(unittest.TestCase):
    pair = {k: FIXTURES[k] for k in ('mujadara-lentils-rice', 'mujaddara-rice-lentils')}

    def test_an_unreviewed_duplicate_fails(self):
        self.assertEqual(unresolved(self.pair, decisions=[], hidden=set()), [('mujadara-lentils-rice', 'mujaddara-rice-lentils')])

    def test_a_retired_recipe_or_a_recorded_decision_clears_it(self):
        self.assertEqual(unresolved(self.pair, decisions=[], hidden={'mujadara-lentils-rice'}), [])
        decision = {'recipes': ['mujaddara-rice-lentils', 'mujadara-lentils-rice'], 'decision': 'distinct', 'reason': 'test'}
        self.assertEqual(unresolved(self.pair, decisions=[decision], hidden=set()), [])


if __name__ == '__main__':
    unittest.main()
