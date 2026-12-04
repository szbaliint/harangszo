"""Static Overpass fonts for the widgets, made from the site's own variable woff2 files (fonts/, OFL, with the "·"
re-classed as a base glyph): one TTF per weight the widgets use (600 meta, 700 names, 800 times and chips), latin and
latin-ext merged. Android widgets (RemoteViews) take a font resource but neither woff2 nor a weight axis.

Run from the repository root:  python3 -I android/fonts.py   (needs fontTools and brotli: pip install fonttools brotli)
Then commit android/app/src/main/res/font/*.ttf.
"""
import os
import sys
import tempfile

from fontTools.merge import Merger
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = [os.path.join(ROOT, "fonts", f) for f in ("overpass-latin.woff2", "overpass-latin-ext.woff2")]
OUT = os.path.join(ROOT, "android", "app", "src", "main", "res", "font")
WEIGHTS = {600: "overpass_semibold", 700: "overpass_bold", 800: "overpass_extrabold"}


def static(path, weight, tmp):
    font = TTFont(path)
    inst = instantiateVariableFont(font, {"wght": weight}, updateFontNames=False)
    inst.flavor = None
    out = os.path.join(tmp, f"{os.path.basename(path)}-{weight}.ttf")
    inst.save(out)
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for weight, name in WEIGHTS.items():
            merged = Merger().merge([static(p, weight, tmp) for p in SRC])
            merged["OS/2"].usWeightClass = weight
            dest = os.path.join(OUT, name + ".ttf")
            merged.save(dest)
            check = TTFont(dest)
            feats = {r.FeatureTag for r in check["GSUB"].table.FeatureList.FeatureRecord} if "GSUB" in check else set()
            cmap = check.getBestCmap()
            missing = [c for c in "0123456789:–·áéíóöőúüűÁÉÍÓÖŐÚÜŰ" if ord(c) not in cmap]
            print(name, os.path.getsize(dest), "bytes; tnum" if "tnum" in feats else "NO tnum", "missing:", missing)
            if missing or "tnum" not in feats:
                sys.exit(1)


if __name__ == "__main__":
    main()
