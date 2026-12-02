"""Inspect a saved AI recipe with local food-safety and allergen heuristics.

Usage: python3 scripts/review_ai_recipe_offline.py recipe.json meal
The script does not call an AI model or determine whether a recipe is safe.
"""
import json
import sys
from pathlib import Path

from check_allergens import find_findings
from check_recipe_quality import safety_problems, time_problems
from review_recipe_instructions import review


def check_recipe(recipe, kind):
    if kind not in ('meal', 'cocktail') or not isinstance(recipe, dict):
        raise ValueError('Expected a meal or cocktail and a JSON recipe object.')
    for field in ('title', 'description', 'cook_minutes', 'ingredients', 'steps', 'allergens'):
        if field not in recipe:
            raise ValueError(f'Missing required field: {field}')
    if not isinstance(recipe['ingredients'], list) or not isinstance(recipe['steps'], list) or not isinstance(recipe['allergens'], list):
        raise ValueError('Ingredients, steps and allergens must be arrays.')
    if not all(isinstance(i, dict) and isinstance(i.get('item'), str) and isinstance(i.get('unit'), str) for i in recipe['ingredients']):
        raise ValueError('Each ingredient needs text item and unit fields.')
    if not all(isinstance(step, str) for step in recipe['steps']) or not isinstance(recipe['cook_minutes'], int):
        raise ValueError('Steps must be text and cook_minutes an integer.')
    recipe = {**recipe, 'tips': recipe.get('tips') or [], 'note': recipe.get('note') or '', 'cocktail': recipe.get('cocktail')}
    problems = safety_problems('AI recipe', kind, recipe) + time_problems('AI recipe', recipe)
    problems += [finding['message'] for finding in find_findings({'AI recipe': {'recipe': recipe}})]
    problems += [f'Instruction may use unlisted {word}: {step}' for word, step in review(recipe)]
    return problems


def main():
    if len(sys.argv) != 3:
        print('Usage: python3 scripts/review_ai_recipe_offline.py recipe.json meal|cocktail', file=sys.stderr)
        return 2
    try:
        recipe = json.loads(Path(sys.argv[1]).read_text(encoding='utf8'))
        problems = check_recipe(recipe, sys.argv[2])
    except (OSError, ValueError, TypeError, KeyError) as exc:
        print(f'Could not inspect recipe: {exc}', file=sys.stderr)
        return 2
    print('Heuristic findings only; a clean result does not prove food safety or nutritional suitability.')
    for problem in problems:
        print(f'- {problem}')
    print(f'{len(problems)} findings.')
    return int(bool(problems))


if __name__ == '__main__':
    sys.exit(main())
