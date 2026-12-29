#!/usr/bin/env python3
"""Makes the fonts of drawn words with just the letters that site/words.js and tips.js need.

    python3 -m pip install fonttools brotli
    python3 look/font.py FOLDER     # with Galmuri7.ttf, Galmuri9.ttf, Galmuri14.ttf and NotoSansKR.ttf

Galmuri comes from npm (galmuri), Noto Sans KR, the variable one, from fonts.google.com. Run it again when
the words have got a letter that no other word has. Galmuri11 is there as a whole, for names and chat.
"""
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

SITE = Path(__file__).resolve().parent.parent / "site"
ALWAYS = "".join(map(chr, range(32, 127))) + "®©™·…×→"
FONTS = {"Tiny": "Galmuri7", "Small": "Galmuri9", "Big": "Galmuri14", "Caption": "NotoSansKR"}


def main() -> None:
    texts = re.findall(r'\["((?:[^"\\]|\\.)*)"', (SITE / "words.js").read_text("utf-8"))
    texts += [(SITE / "single.js").read_text("utf-8"), "한국어"]
    texts.append((SITE / "tips.js").read_text("utf-8"))
    for name, source in FONTS.items():
        options = subset.Options(flavor="woff2", layout_features=["kern"], hinting=False,
                                 notdef_outline=True, name_IDs=[0, 1, 2, 13, 14])
        font = TTFont(Path(sys.argv[1]) / f"{source}.ttf")
        worker = subset.Subsetter(options)
        worker.populate(text="".join(texts) + ALWAYS)
        worker.subset(font)
        out = SITE / "fonts" / f"{name}.woff2"
        subset.save_font(font, str(out), options)
        print(f"{out.name}: {len(font.getGlyphOrder())} letters, {out.stat().st_size / 1000:.0f} kB")


if __name__ == "__main__":
    main()
