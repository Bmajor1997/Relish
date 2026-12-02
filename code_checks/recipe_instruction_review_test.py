import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
from review_recipe_instructions import review


class InstructionReviewTests(unittest.TestCase):
    def test_flags_unlisted_allergen_in_step(self):
        recipe = {'ingredients': [{'item': 'rice'}], 'steps': ['Stir in the butter.']}
        self.assertEqual(review(recipe), [('butter', 'Stir in the butter.')])

    def test_listed_ingredient_and_word_boundaries(self):
        recipe = {'ingredients': [{'item': 'unsalted butter'}, {'item': 'large eggs'}],
                  'steps': ['Add the butter.', 'Add egg.', 'Add eggplant.']}
        self.assertEqual(review(recipe), [])

    def test_named_cheese_matches_general_step(self):
        recipe = {'ingredients': [{'item': 'Pecorino Romano'}], 'steps': ['Add the cheese.']}
        self.assertEqual(review(recipe), [])

    def test_substitute_is_not_mistaken_for_a_missing_word(self):
        recipe = {'ingredients': [{'item': 'vegan butter'}], 'steps': ['Add the butter.']}
        self.assertEqual(review(recipe), [])


if __name__ == '__main__':
    unittest.main()
