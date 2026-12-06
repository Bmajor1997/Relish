"""Copies the USDA foods Relish's nutrition uses out of the official SR Legacy release into a small checked-in file.

    python3 scripts/usda_subset.py path/to/sr28asc.zip

Source: USDA Agricultural Research Service, "USDA National Nutrient Database for Standard Reference, Legacy Release"
(SR Legacy, April 2018; part of FoodData Central), ASCII files, https://fdc.nal.usda.gov/download-datasets/
(SR-Legacy-Archive/sr28asc.zip). It is in the public domain (CC0). The archive's SHA-256 is recorded in the output, so
a refresh from a different file shows up in review.

It writes data/nutrition/sr28-subset.json: for every food named in scripts/nutrition_foods.py, its NDB number, the
nutrients per 100 g (a nutrient SR doesn't report is null, never 0) and its household weights. The catalog build reads
only this file; nothing is downloaded during the build.
"""
import hashlib
import io
import json
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from nutrition_foods import FOODS  # noqa: E402
from nutrition_rules import FDC_FOODS, NUTRIENTS, SUBSET  # noqa: E402


def rows(archive, name):
    with archive.open(name) as f:
        for line in io.TextIOWrapper(f, encoding="latin-1"):
            yield [p.strip("~") for p in line.rstrip("\r\n").split("^")]


def main(path):
    data = Path(path).read_bytes()
    archive = zipfile.ZipFile(io.BytesIO(data))
    names = {Path(n).name.upper(): n for n in archive.namelist()}
    by_desc = {r[2].lower(): r[0] for r in rows(archive, names["FOOD_DES.TXT"])}
    wanted, missing = {}, []
    fdc = set(json.loads(FDC_FOODS.read_text(encoding="utf-8"))["foods"])
    for food in FOODS:
        for desc in ([food.sr] if food.sr else []) + [d for d, _ in food.parts]:
            if desc in fdc:
                continue  # copied from FoodData Central into data/nutrition/fdc-foods.json
            ndb = by_desc.get(desc.lower())
            if ndb is None:
                missing.append(f"{food.key}: no SR Legacy food is described exactly {desc!r}")
                continue
            wanted[ndb] = desc
    if missing:
        raise SystemExit("\n".join(missing))
    out = {ndb: {"ndb": ndb, "per_100g": {k: None for k in NUTRIENTS}, "weights": []} for ndb in wanted}
    for r in rows(archive, names["NUT_DATA.TXT"]):
        if r[0] in out and r[1] in NUTRIENTS:
            out[r[0]]["per_100g"][r[1]] = float(r[2])
    for r in rows(archive, names["WEIGHT.TXT"]):
        if r[0] in out:
            out[r[0]]["weights"].append({"amount": float(r[2]), "desc": r[3], "g": float(r[4])})
    result = {
        "source": "USDA ARS, SR Legacy (April 2018), sr28asc.zip, https://fdc.nal.usda.gov/download-datasets/ (public domain, CC0)",
        "sha256": hashlib.sha256(data).hexdigest(),
        "nutrients": {k: v for k, v in NUTRIENTS.items()},
        "foods": {wanted[ndb]: out[ndb] for ndb in sorted(out)},
    }
    SUBSET.parent.mkdir(parents=True, exist_ok=True)
    SUBSET.write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(out)} foods written to {SUBSET.relative_to(SUBSET.parents[2])}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
