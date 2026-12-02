"""Run a small, deterministic mutation check against critical food-safety rules.

This deliberately disables individual rules in temporary copies, never in the checkout.
Each selected regression test must pass normally and fail by assertion for its mutant.
"""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MUTATIONS = (
    ('raw egg', 'if (raw_in_drink or lightly_cooked) and', 'if False and',
     'test_raw_egg_drink_needs_pasteurized_advice'),
    ('raw fish', 'if kind == "meal" and re.search(RAW_FISH,', 'if False and kind == "meal" and re.search(RAW_FISH,',
     'test_raw_fish_needs_freezing_advice'),
    ('poultry', 'if raw_poultry and not reaches(steps, 165)', 'if False and raw_poultry and not reaches(steps, 165)',
     'test_briefly_cooked_poultry_and_ground_meat_need_temperatures'),
    ('ground meat', 'if ground and not reaches(steps, 160)', 'if False and ground and not reaches(steps, 160)',
     'test_briefly_cooked_poultry_and_ground_meat_need_temperatures'),
    ('cooking time', 'if longest > allowed:', 'if False and longest > allowed:',
     'test_step_longer_than_the_cook_time'),
)


def run_test(root, name):
    return subprocess.run([sys.executable, '-m', 'unittest', f'code_checks.recipe_ci_test.RecipeQualityTests.{name}'],
                          cwd=root, text=True, capture_output=True, timeout=30)


def main():
    with tempfile.TemporaryDirectory(prefix='relish-mutations-') as directory:
        root = Path(directory)
        shutil.copytree(ROOT / 'scripts', root / 'scripts', ignore=shutil.ignore_patterns('__pycache__'))
        (root / 'code_checks').mkdir()
        shutil.copy2(ROOT / 'code_checks/recipe_ci_test.py', root / 'code_checks/recipe_ci_test.py')
        target = root / 'scripts/check_recipe_quality.py'
        original = target.read_text(encoding='utf-8')
        for label, before, after, name in MUTATIONS:
            target.write_text(original, encoding='utf-8')
            baseline = run_test(root, name)
            if baseline.returncode:
                print(f'{label}: baseline test failed:\n{baseline.stderr}', file=sys.stderr)
                return 1
            if original.count(before) != 1:
                print(f'{label}: mutation target changed; update this check', file=sys.stderr)
                return 1
            target.write_text(original.replace(before, after), encoding='utf-8')
            mutant = run_test(root, name)
            if mutant.returncode == 0 or 'FAILED (failures=' not in mutant.stderr or 'errors=' in mutant.stderr:
                print(f'{label}: mutation survived or test errored:\n{mutant.stderr}', file=sys.stderr)
                return 1
            print(f'{label}: mutation caught')
    return 0


if __name__ == '__main__':
    sys.exit(main())
