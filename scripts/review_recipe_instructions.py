"""Find likely unlisted, allergy-relevant ingredients named in an instruction.

This is a review queue, not proof that an ingredient is present or a recipe is safe.
"""
import json
import re
from pathlib import Path
from check_recipe_quality import versions

ROOT = Path(__file__).resolve().parent.parent
# Use only unambiguous ingredient names after direct action verbs. Expand only with reviewed examples.
TERMS = r'butter|milk|cream|cheese|eggs?|peanuts?|almonds?|walnuts?|cashews?|sesame|tahini|soy sauce|fish sauce'
ALIASES = {'cheese': r'\b(?:cheese|cheddar|gruy[eè]re|pecorino|parmesan|feta|ricotta|mozzarella)\b'}
ACTION = re.compile(r'\b(?:add|stir in|fold in|pour in|whisk in|sprinkle with)\s+(?:the\s+)?(' + TERMS + r')\b', re.I)


def review(recipe):
    ingredients = ' '.join(item['item'] for item in recipe['ingredients']).lower()
    findings = []
    for step in recipe['steps']:
        for match in ACTION.finditer(step):
            word = match.group(1).lower()
            # Simple singular/plural variants only. A flagged match still needs a person to check it.
            root = word[:-1] if word.endswith('s') and word not in ('sesame', 'fish sauce', 'soy sauce') else word
            pattern = ALIASES.get(word, r'\b' + re.escape(root) + r's?\b')
            if not re.search(pattern, ingredients):
                findings.append((word, step))
    return findings


def main():
    recipes = json.loads((ROOT / 'data/recipes/recipes.json').read_text(encoding='utf8'))
    print('# Instructions mentioning a possibly unlisted ingredient\n')
    print('Review suggestions only: substitutions, preparation and shorthand can cause false positives.\n')
    count = 0
    for name, _kind, recipe in versions(recipes):
        for word, step in review(recipe):
            count += 1
            print(f'- {name}: {word} — {step}')
    print(f'\n{count} suggestions to review.')


if __name__ == '__main__':
    main()
