import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
from review_ai_recipe_offline import check_recipe


class OfflineAiRecipeTests(unittest.TestCase):
    def test_finds_raw_egg_and_missing_allergen(self):
        recipe = {'title': 'Fizzy drink', 'description': 'A drink', 'cook_minutes': 0,
                  'ingredients': [{'item': 'egg white', 'unit': ''}],
                  'steps': ['Shake with ice.'], 'allergens': [], 'cocktail': {}}
        findings = check_recipe(recipe, 'cocktail')
        self.assertTrue(any('pasteurized' in f for f in findings))
        self.assertTrue(any('missing eggs' in f for f in findings))

    def test_rejects_malformed_input_and_recognizes_a_safe_example(self):
        with self.assertRaises(ValueError):
            check_recipe({}, 'meal')
        recipe = {'title': 'Toast', 'description': 'Toast', 'cook_minutes': 3,
                  'ingredients': [{'item': 'wheat bread', 'unit': 'slice'}],
                  'steps': ['Toast the bread for 3 minutes.'], 'allergens': ['wheat']}
        self.assertEqual(check_recipe(recipe, 'meal'), [])


if __name__ == '__main__':
    unittest.main()
