#!/usr/bin/env python3
"""Makes site/fonts/Caption.woff2: Noto Sans KR with just the letters that site/words.js and tips.js need.

    python3 -m pip install fonttools brotli
    python3 look/font.py NotoSansKR.ttf         # the variable one, from fonts.google.com

Run it again when they have got a letter that no other word has.
"""
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

SITE = Path(__file__).resolve().parent.parent / "site"
ALWAYS = "".join(map(chr, range(32, 127))) + "®©™·…×→"


def main() -> None:
    texts = re.findall(r'\["((?:[^"\\]|\\.)*)"', (SITE / "words.js").read_text("utf-8"))
    texts.append((SITE / "tips.js").read_text("utf-8"))
    options = subset.Options(flavor="woff2", layout_features=["kern"], hinting=False,
                             notdef_outline=True, name_IDs=[0, 1, 2, 13, 14])
    font = TTFont(sys.argv[1])
    worker = subset.Subsetter(options)
    worker.populate(text="".join(texts) + ALWAYS)
    worker.subset(font)
    out = SITE / "fonts" / "Caption.woff2"
    subset.save_font(font, str(out), options)
    print(f"{out.name}: {len(font.getGlyphOrder())} letters, {out.stat().st_size / 1000:.0f} kB")


if __name__ == "__main__":
    main()
