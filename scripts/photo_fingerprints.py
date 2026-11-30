"""Writes data/curated-photos/fingerprints.json: a content hash and a perceptual hash for every photo in the app.

make_collection.py runs this after it makes the app photos, so you don't normally run it yourself. The perceptual hash
(the standard 64-bit pHash) lets scripts/check_photo_duplicates.py spot the same photo used for two dishes, even after a
different crop, without needing Pillow in CI. Ten more pHashes of square crops (80% and 65% of the short side, centred
and moved toward each edge) catch a copy that was cropped further than one pHash can see.

    python3 scripts/photo_fingerprints.py
"""
import hashlib
import json
import math
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PHOTOS = ROOT / "apps" / "mobile" / "assets" / "collection"
OUT = ROOT / "data" / "curated-photos" / "fingerprints.json"
N = 32
COS = [[math.cos(math.pi * (2 * x + 1) * u / (2 * N)) for x in range(N)] for u in range(N)]


CROPS = [(frac, cx, cy) for frac in (0.8, 0.65) for cx, cy in ((0.5, 0.5), (0.3, 0.5), (0.7, 0.5), (0.5, 0.3), (0.5, 0.7))]


def phash(path_or_image):
    """64-bit pHash: grayscale 32x32, 2D DCT, the 8x8 lowest frequencies compared with their median."""
    image = path_or_image if isinstance(path_or_image, Image.Image) else Image.open(path_or_image)
    image = image.convert("L").resize((N, N), Image.LANCZOS)
    pixels = list(image.tobytes())
    rows = [pixels[r * N:(r + 1) * N] for r in range(N)]
    by_row = [[sum(row[x] * COS[u][x] for x in range(N)) for u in range(8)] for row in rows]
    coefficients = [sum(by_row[y][u] * COS[v][y] for y in range(N)) for v in range(8) for u in range(8)]
    ordered = sorted(coefficients)
    median = (ordered[31] + ordered[32]) / 2
    return sum(1 << i for i, c in enumerate(coefficients) if c > median)


def crop_hashes(path):
    image = Image.open(path).convert("RGB")
    w, h = image.size
    out = []
    for frac, cx, cy in CROPS:
        c = int(min(w, h) * frac)
        x0, y0 = int(min(max(cx * w - c / 2, 0), w - c)), int(min(max(cy * h - c / 2, 0), h - c))
        out.append(f"{phash(image.crop((x0, y0, x0 + c, y0 + c))):016x}")
    return out


def write_fingerprints():
    prints = {}
    for path in sorted(PHOTOS.glob("*.jpg")):
        prints[path.name] = {"sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "phash": f"{phash(path):016x}",
                           "crops": crop_hashes(path)}
    OUT.write_text(json.dumps(prints, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    return len(prints)


if __name__ == "__main__":
    print(f"{write_fingerprints()} photo fingerprints written to {OUT.relative_to(ROOT)}")
