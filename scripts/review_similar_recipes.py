"""Find near-duplicate recipe candidates using normalized ingredient vocabulary.

This lexical heuristic is not an embedding model; results require human review.
"""
import json
import re
from itertools import combinations
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SYNONYMS = {'garbanzo': 'chickpea', 'garbanzos': 'chickpea', 'chickpeas': 'chickpea',
            'scallions': 'scallion', 'cilantro': 'coriander', 'courgette': 'zucchini',
            'aubergine': 'eggplant', 'prawns': 'shrimp', 'prawn': 'shrimp'}
STOP = {'fresh', 'dried', 'ground', 'chopped', 'diced', 'sliced', 'minced', 'crushed', 'optional',
        'large', 'small', 'medium', 'extra', 'virgin', 'to', 'taste', 'for', 'and', 'or', 'the',
        'plus', 'more', 'serving', 'such', 'as', 'of', 'with', 'use', 'about', 'into'}


def tokens(recipe):
    words = set()
    for item in recipe['ingredients']:
        for word in re.findall(r'[a-z]+', item['item'].lower()):
            if word not in STOP and len(word) > 2:
                words.add(SYNONYMS.get(word, word))
    return words


def candidates(recipes, threshold=0.8):
    rows = [(name, data['kind'], tokens(data['recipe'])) for name, data in sorted(recipes.items())]
    found = []
    for (a, kind_a, words_a), (b, kind_b, words_b) in combinations(rows, 2):
        if kind_a != kind_b or min(len(words_a), len(words_b)) < 3:
            continue
        score = len(words_a & words_b) / len(words_a | words_b)
        if score >= threshold:
            found.append((score, a, b))
    return sorted(found, reverse=True)


def main():
    recipes = json.loads((ROOT / 'data/recipes/recipes.json').read_text(encoding='utf8'))
    pairs = candidates(recipes)
    print('# Similar recipe candidates (manual review)\n')
    print('Normalized ingredient words and a small synonym list; variations can be intentional.\n')
    for score, a, b in pairs:
        print(f'- {score:.2f} {a} / {b}')
    print(f'\n{len(pairs)} candidate pairs.')


if __name__ == '__main__':
    main()
