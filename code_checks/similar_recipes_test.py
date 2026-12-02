import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
from review_similar_recipes import candidates


def entry(kind, *items):
    return {'kind': kind, 'recipe': {'ingredients': [{'item': item} for item in items]}}


class SimilarRecipesTests(unittest.TestCase):
    def test_synonyms_and_preparation_words_match(self):
        recipes = {'a': entry('meal', 'garbanzo beans', 'fresh lemon juice', 'olive oil'),
                   'b': entry('meal', 'chickpea beans', 'lemon juice', 'olive oil')}
        self.assertEqual(candidates(recipes), [(1.0, 'a', 'b')])

    def test_different_kind_or_ingredients_do_not_match(self):
        recipes = {'a': entry('meal', 'gin', 'lemon', 'syrup'), 'b': entry('cocktail', 'gin', 'lemon', 'syrup'),
                   'c': entry('meal', 'chicken', 'rice', 'peas')}
        self.assertEqual(candidates(recipes), [])


if __name__ == '__main__':
    unittest.main()
