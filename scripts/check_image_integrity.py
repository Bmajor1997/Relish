"""Decode every bundled collection JPEG and reject broken, tiny or nearly blank images.

This is a technical check, not a judgment that the image depicts the right recipe.
"""
import sys
from pathlib import Path

from PIL import Image, ImageFile, ImageStat, UnidentifiedImageError

ROOT = Path(__file__).resolve().parent.parent
PHOTOS = ROOT / 'apps/mobile/assets/collection'
MIN_SIDE = 480
MIN_VARIATION = 3.0


def inspect_image(path):
    try:
        # Verify the container, then reopen to force a full pixel decode.
        with Image.open(path) as image:
            if image.format != 'JPEG':
                return 'not a JPEG'
            image.verify()
        with Image.open(path) as image:
            image.load()
            if min(image.size) < MIN_SIDE:
                return f'image too small ({image.width}x{image.height}; minimum {MIN_SIDE}px)'
            sample = image.convert('RGB').resize((64, 64))
            if max(ImageStat.Stat(sample).stddev) < MIN_VARIATION:
                return 'image is nearly blank or a solid color'
    except (OSError, ValueError, UnidentifiedImageError, Image.DecompressionBombError) as exc:
        return f'cannot decode image: {exc}'
    return None


def main():
    ImageFile.LOAD_TRUNCATED_IMAGES = False
    files = sorted(PHOTOS.glob('*.jpg'))
    if not files:
        print('No collection JPEGs found.', file=sys.stderr)
        return 1
    problems = [(path.name, inspect_image(path)) for path in files]
    problems = [(name, issue) for name, issue in problems if issue]
    for name, issue in problems:
        print(f'{name}: {issue}')
    print(f'{len(files)} collection photos checked; {len(problems)} failed.')
    return int(bool(problems))


if __name__ == '__main__':
    sys.exit(main())
