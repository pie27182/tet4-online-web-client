#!/usr/bin/env python3
"""Compare same-size lossless screenshots from Wine and Chromium."""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wine", type=Path)
    parser.add_argument("chromium", type=Path)
    parser.add_argument("output", type=Path, help="prefix for the two output PNGs")
    parser.add_argument("--threshold", type=int, default=24,
                        help="white above this maximum channel difference (default: 24)")
    parser.add_argument("--crop", type=int, nargs=4, metavar=("LEFT", "TOP", "RIGHT", "BOTTOM"),
                        help="compare these same bounds in both images")
    args = parser.parse_args()
    if not 0 <= args.threshold <= 255:
        parser.error("--threshold must be between 0 and 255")

    with Image.open(args.wine) as wine_file, Image.open(args.chromium) as chromium_file:
        if wine_file.size != chromium_file.size:
            parser.error(f"image sizes differ: {wine_file.size} and {chromium_file.size}")
        wine = wine_file.convert("RGB")
        chromium = chromium_file.convert("RGB")
    if args.crop:
        left, top, right, bottom = args.crop
        if not (0 <= left < right <= wine.width and 0 <= top < bottom <= wine.height):
            parser.error("--crop must be a non-empty rectangle inside the images")
        wine = wine.crop(args.crop)
        chromium = chromium.crop(args.crop)

    delta = np.abs(np.asarray(wine, dtype=np.int16) - np.asarray(chromium, dtype=np.int16))
    peak = delta.max(axis=2)
    marked = peak > args.threshold
    args.output.parent.mkdir(parents=True, exist_ok=True)
    mask = Image.fromarray(marked)
    colors = Image.fromarray(np.minimum(delta * 4, 255).astype(np.uint8))
    mask.save(f"{args.output}-mask.png")
    colors.save(f"{args.output}-rgb.png")

    red, green, blue = delta.mean(axis=(0, 1))
    print(f"{wine.width}×{wine.height}: changed {100 * (peak > 0).mean():.2f}%, "
          f"over {args.threshold}: {100 * marked.mean():.2f}%, "
          f"mean |ΔRGB|: {delta.mean():.2f} "
          f"(R {red:.2f}, G {green:.2f}, B {blue:.2f})")


if __name__ == "__main__":
    main()
