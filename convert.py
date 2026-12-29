#!/usr/bin/env python3
"""Makes what the browser client shows and plays from a copy of the original game:

    python3 convert.py GAME_FOLDER

It goes into site/game. Needs Pillow (python3-pil).

A .pack file is a u32, the length of the compressed JSON that comes next, and pictures or sounds
one after the other. The JSON has the "screens", as the game's own XML files describe them, the
"animations", which have pictures too, and for each of the "files" which bytes are its own; for a
picture its width and height as well, and no bytes if the page draws it. The lobby's has also the "maps" of each mode and the
program's "texts", by number; that of the emblems, which of the "icons" belongs to an item:

    {"screens": {"lobby": [{"name": "ch_ChannelOption", "type": "Button", "at": [638, 108],
                            "size": [77, 30], "picture": "...", "inside": [...]}, ...]},
     "animations": {"....hsv": {"first": 0, "parts": [...]}, ...},
     "files": {"...": [0, 1234, 308, 30], ...}}
"""
import argparse
import base64
import io
import json
import re
import struct
import xml.etree.ElementTree as ET
import zlib
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image, ImageChops

SITE = Path(__file__).resolve().parent / "site"
PACKS = {
    "lobby": {"lobby": "tet4/tet4channel/xml/tet4channel.xml"},
    "room": {"room": "tet4/xml/tet4ui.xml", "race": "tet4/xml/tet4ui_race.xml",
             "survival": "tet4/xml/tet4ui_survival.xml", "painting": "tet4/xml/tet4ui_shadow.xml"},
    "single": {"single": "tet4/xml/tet4single.xml"},
    "shop": {"shop": "tet4/shop/tetshop.xml", "cube": "tet4/shop/happycube.xml",
             "purchase": "tet4/shop/itembuywnd.xml", "club": "tet4/shop/withdraw.xml"},
}
GOODS = "tet4/shop/data/shopdatalist.xml"
EMBLEMS = "tet4/tet4channel/images/icon/emblem/"
BLOCKS = {22: "main", 16: "next_16", 12: "next_10", 10: "sub"}               # by the size of a cell
SKIPPED = {
    "tet4/images/br_02.hef", "tet4/images/itemmode/icon_move.hef",      # clouds of particles
    *(f"tet4/images/mino_{name}.png" for name in BLOCKS.values()),      # files of their own
    "tet4/images/tip_text.hsv",                                         # text in site/tips.js
    "tet4/images/t-stamp/t-stamp2.hsv",                                 # an event long over
    "tet4/tet4channel/images/etc/test_ad.gif",                          # old lobby ad
    "tet4/shop/myitem/myitem_autopayitem_upgradeguide.png",             # old provider's billing
    "tet4/tet4channel/images/dlg/accuse/_popup_accuse_okbg.bmp"}         # and support notice
WINDOWS = {"channelmainwndbg_1024.png", "tet_multiback.png", "sg_back.png",
           "shop_bg.png", "myitem_bg.png"}
MAPS = {"Y": "query2", "N": "query1", "R": "rmquery1", "S": "smquery1", "H": "shadow"}   # by mode
MUSIC = 900_000                             # bytes: a longer sound is a file of its own
SEE_THROUGH = 255, 0, 255                   # in pictures without transparency


def drawn_by_the_page() -> set[str]:
    """The names of the pictures that the page draws itself, except those of which it shows a piece."""
    look = "".join(path.read_text("utf-8") for path in (SITE / "look").glob("*.css"))
    look = re.sub(r"\\3(\d) ", r"\1", look)               # names that begin with a digit
    pieces = re.findall(r"([^{}]*){[^{}]*var\(--picture\)", look)
    words = re.findall(r'^    "?([\w-]+)"?: (\[.*?\]\]),?$', (SITE / "words.js").read_text("utf-8"), re.M | re.S)
    return KNOWN - {name for rule in pieces for name in re.findall(r"\.([\w-]+)", rule)} \
        - {name for name, entry in words if '"piece' in entry}


def drawn_name(path: str) -> str:
    """As in site/draw.js."""
    folder, name = Path(path).parent.name, Path(path).stem
    names = [each.replace(" ", "") for each in (f"{folder}-{name}", name)]
    return names[0] if names[0] in KNOWN else names[1]


KNOWN = set(re.findall(r'^    "?([\w-]+)"?: \[', (SITE / "words.js").read_text("utf-8"), re.M))
DRAWN = drawn_by_the_page()


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert the game's files for browsers.")
    parser.add_argument("folder", type=Path, help="the game's folder, the one with Tet4.exe")
    folder = parser.parse_args().folder
    if not (folder / "Tet4.exe").is_file():
        parser.error(f"there is no Tet4.exe in {folder}")
    game = {path.relative_to(folder).as_posix().lower(): path
            for path in folder.rglob("*") if path.is_file()}
    out = SITE / "game"
    out.mkdir(exist_ok=True)
    # Keep the detailed illustrations separate from the browser-drawn frames.
    images = "tet4/tet4channel/images/"
    for name, path, frame in (
            ("logo", images + "background/channelmainwndbg_1024.png", (44, 52, 200, 155)),
            ("credits", images + "background/channelmainwndbg_1024.png", (383, 48, 698, 83)),
            ("secret", images + "dlg/popupnotice02.png", (15, 54, 99, 120))):
        with Image.open(game[path]) as image:
            image.crop(frame).save(out / f"{name}.webp", lossless=True)
    for size, name in BLOCKS.items():
        with Image.open(game[f"tet4/images/mino_{name}.png"]) as image:
            image.save(out / f"blocks-{size}.webp", lossless=True)
    if "common/images/tet4.ico" in game:
        (out / "tet4.ico").write_bytes(game["common/images/tet4.ico"].read_bytes())
    with ProcessPoolExecutor() as pool:
        for name, layouts in PACKS.items():
            screens = {screen: read_screen(game[path]) for screen, path in layouts.items()}
            pictures, animations, drawn = {}, {}, {}
            files = {path for screen in screens.values() for path in files_of(screen)}
            if name == "room":             # The map list is built by code, outside the XML.
                files.update(("tet4/images/mapselebox.png", "tet4/images/mapselectscrollbar.png"))
            if name == "shop":             # The shop's names, descriptions and item icons.
                files.update(path for path in game if path.startswith("tet4/shop/icons/"))
            for path in sorted(files - SKIPPED):
                if "/0205_goothergame/" in path:             # adverts for other games
                    continue
                data = game[path].read_bytes()
                if path.endswith(".hsv"):
                    animations[path], frames = read_animation(data)
                    pictures |= {f"{path}/{number}": frame for number, frame in enumerate(frames)}
                elif drawn_name(path) in DRAWN:
                    drawn[path] = b"", *Image.open(io.BytesIO(data)).size
                else:
                    pictures[path] = data
            pack = {"screens": screens, "animations": animations}
            if name == "shop":
                pack["goods"] = read_shop_data(game)
            if name == "lobby":
                pack["maps"] = {mode: read_maps(game[f"tet4/images/map/{maps}.tmd"].read_bytes())
                                for mode, maps in MAPS.items()}
                pack["texts"] = read_texts(game["hgkor3.dll"].read_bytes()) \
                    | read_texts(game["tet4.exe"].read_bytes())
            write_pack(out / f"{name}.pack", pack,
                       drawn | dict(zip(pictures, pool.map(convert, pictures.values(), pictures))))
        goods = ET.fromstring(game[GOODS].read_text("cp949").partition("?>")[2])
        icons = {item.findtext("Code"): item.findtext("IconFile").lower()
                 for item in goods.iter("Item") if item.findtext("IconFile")}
        emblems = {path: game[path].read_bytes() for path in sorted(game) if path.startswith(EMBLEMS)}
        write_pack(out / "emblems.pack", {"icons": icons},
                   dict(zip(emblems, pool.map(convert, emblems.values()))))
    sounds = {path.stem.lower(): path.read_bytes() for name, path in sorted(game.items())
              if name.endswith(".hso")}                         # they are Ogg, MP3 and WAV files
    (out / "music").mkdir(exist_ok=True)
    loops = {"te_bg_daegi", "te_bg_hurryup"}
    for name in [name for name, data in sounds.items() if len(data) > MUSIC or name in loops]:
        (out / "music" / name).write_bytes(sounds.pop(name))
    write_pack(out / "sounds.pack", {}, {name: (data,) for name, data in sounds.items()})


# ---- The shop's names, descriptions and pictures (ShopDataList.xml)

def read_shop_data(game: dict[str, Path]) -> dict:
    """What the client knows of every product group, product and item, by its code, and the
    pictures of the shop's icons (their paths in the pack, in small letters)."""
    raw = game[GOODS].read_bytes().decode("cp949")
    root = ET.fromstring(raw.partition("?>")[2])

    def read(container: str, fields: tuple[tuple[str, str], ...]) -> dict[str, dict]:
        result = {}
        node = root.find(container)
        if node is None:
            return result
        for each in node:
            code = each.findtext("Code")
            if not code:
                continue
            item = {}
            for tag, key in fields:
                value = each.findtext(tag)
                if value is not None and value.strip():
                    item[key] = value.strip()
            icon = item.get("icon")
            if icon:
                path = f"tet4/shop/icons/{icon.lower()}.gif"
                small = f"tet4/shop/icons/{icon.lower()}_s.gif"
                if path in game:
                    item["icon"] = path
                else:
                    item.pop("icon", None)
                if small in game:
                    item["icon_s"] = small
            result[code] = item
        return result

    return {
        "groups": read("ProductGroupData", (
            ("Name", "name"), ("Description_Tag", "description"), ("TooltipBox_Tag", "tooltip"),
            ("CompleteMsg", "complete"), ("IconFile", "icon"), ("Type", "type"),
            ("BuyInfoMsg", "buyInfoMsg"), ("BuyInfoCheckMsg", "buyInfoCheckMsg"),
            ("Comment", "comment"))),
        "products": read("ProductData", (("Name", "name"),)),
        "items": read("ItemData", (
            ("Name", "name"), ("IconFile", "icon"), ("Comment", "comment"))),
    }


# ---- Screens

def read_screen(path: Path) -> list[dict]:
    """The objects of one of the game's XML files."""
    text = re.sub(r"<\?xml.*?\?>", "", path.read_text("utf-8"))
    root = ET.fromstring(f"<screen>{text}</screen>")
    texts = {node.get("Name"): korean(node.find("StringItem").get("String"))
             for node in root.iter("String") if node.find("StringItem") is not None}
    return [read_object(node, texts) for node in objects_in(root)]


def objects_in(node: ET.Element):
    """The objects in one, but not those inside of these."""
    for child in node:
        if child.tag == "Object":
            yield child
        else:
            yield from objects_in(child)


def read_object(node: ET.Element, texts: dict[str, str]) -> dict:
    def number(tag: str, *names: str) -> list[int] | None:
        found = node.find(tag)
        return None if found is None else [int(float(found.get(name, 0))) for name in names]

    def true(tag: str, name: str) -> bool | None:
        return node.find(tag) is not None and node.find(tag).get(name) == "true" or None

    file, animation = node.find("File"), node.find("Animation")
    item = {
        "name": node.get("Name"), "type": node.get("Type"), "text": texts.get(node.get("Name")),
        "at": number("Position", "PosX", "PosY"), "size": number("Size", "Width", "Height"),
        "picture": picture_name(file), "thumb": picture_name(node.find("FileThumb")),
        "hidden": file is not None and file.get("Show") == "false" or None,
        "split": number("Split", "NumX", "NumY", "Index"),
        "font": read_font(node), "gap": number("ItemGap", "X", "Y"),
        "range": number("Range", "Min", "Max", "Page"), "vertical": true("Style", "Sero"),
        "dots": node.find("UseDot") is not None or None,
        "alpha": number("Effect", "Param1"),
        "repeat": animation is not None and int(animation.get("Repeat", 0)) or None,
        "inside": [read_object(child, texts) for child in objects_in(node)]}
    if (edit := node.find("Edit")) is not None:
        item["limit"], item["password"] = int(edit.get("Limit")), true("Edit", "Password")
    if (window := node.find("TextWindow")) is not None:
        item["space"] = int(window.get("LineSpace"))
        item["fonts"] = [read_font([font], font) for font in node.find("FontList")]
    return {key: value for key, value in item.items() if value not in (None, [], "")}


def read_font(node, colors=None) -> dict | None:
    font = next((child for child in node if child.tag == "Font"), None)
    if font is None:
        return None
    colors = node if colors is None else colors
    return {"name": korean(font.get("Name")), "size": int(font.get("Size")),
            "bold": font.get("Bold") == "true", "mode": font.get("Mode", "Normal"),
            "format": int(font.get("Format", 0)),       # DrawText's flags
            "color": color(colors.find("FontColor")), "outline": color(colors.find("OutlineColor"))}


def color(node: ET.Element | None) -> str | None:
    return None if node is None else "#%02x%02x%02x" % tuple(int(node.get(c)) for c in "RGB")


def korean(text: str) -> str:
    """The files lack a character where a byte is left over at the end."""
    decoded = base64.b64decode(text.replace("===", "A==")).decode("cp949", "replace")
    return decoded.replace("한게임 ID", "ID")


def picture_name(node: ET.Element | None) -> str | None:
    return node is not None and node.get("Name", "").replace("\\", "/").lower() or None


def files_of(screen: list[dict]):
    for item in screen:
        yield from (item[key] for key in ("picture", "thumb") if key in item)
        yield from files_of(item.get("inside", []))


# ---- Animations: a .hsv file, as HanVM3d.dll reads it (0x100BE340)

class Reader:
    def __init__(self, data: bytes):
        self.data, self.at = data, 0

    def __call__(self, code: str):
        """The next numbers, by struct's codes."""
        values = struct.unpack_from("<" + code, self.data, self.at)
        self.at += struct.calcsize("<" + code)
        return values[0] if len(values) == 1 else list(values)

    def text(self) -> str:
        return bytes(self.raw(self("I"))).decode("cp949")

    def raw(self, size: int) -> bytes:
        self.at += size
        return self.data[self.at - size:self.at]


def read_animation(data: bytes) -> tuple[dict, list[bytes]]:
    """Its parts, and the pictures that they show."""
    read = Reader(data)
    _, version = read("4sI")
    if 9 <= version < 12:
        read("B")
    _, count, first = read("HII")
    read("H" if version >= 12 else "B" if version >= 5 else "")
    pictures, pivots = [], []
    for _ in range(count):
        for _ in range(read("I") if version >= 8 else 0):       # outlines, for physics
            if (shape := read("i")) >= 0:
                read.raw(8 * read("23xI") if shape else 35)
        pivots.append(read("8xii") if version >= 6 else [0, 0])
        pictures.append(read.raw(read("12xI5x")))
    parts = []
    for _ in range(read("I")):
        name, (step, steps, layers) = read.text(), read("IIxI")
        parts.append({"name": name, "step": step, "steps": steps, "layers": [
            read_layer(read, version) for _ in range(layers)]})
    return {"first": first, "pivots": pivots, "parts": parts}, pictures


def read_layer(read: Reader, version: int) -> dict:
    """A picture and how it moves: its state at first, and for each kind of motion the keys,
    [step, way, values...]. The way tells how the values go over to those of the next key: one
    of WAYS in animation.js, or -1, not before it is there."""
    read.text()
    shown, start_x, start_y, picture, x, y = read("xB" + ("4x" if version > 3 else "3x") + "ffiff")
    pivot, scale, (rotation, effect, alpha) = read("ff"), read("ff"), read("fIB3x")
    motions = {}
    for _ in range(read("I")):
        kind, count = read("II")
        motions[MOTIONS[kind]] = keys = []
        for _ in range(count):
            step, way = read("I"), -1
            if kind == 0:
                values = [read("i"), read("i") if version > 10 else -1]     # and its last step
            elif kind == 2:
                values = read("ff")
            elif kind == 15:
                values = [read("B")]
            else:
                flows, way = read("BI")
                way = way if flows else -1
                if kind == 1:
                    path, count_points = read("II")
                    points = [read(POINT[path])[:2] for _ in range(count_points)]
                    values = read("xff8x") + (sum(points[1:3], []) if path == BEZIER else [])
                    values = [value + (start_x, start_y)[place % 2]
                              for place, value in enumerate(values)]
                else:
                    values = read(VALUES[kind])
            keys.append([step, way, *(values if isinstance(values, list) else [values])])
    return {"shown": shown, "picture": [picture, -1], "place": [x + start_x, y + start_y],
            "pivot": pivot, "scale": scale, "rotation": [rotation], "look": [effect, alpha],
            "motions": motions}


MOTIONS = {0: "picture", 1: "place", 2: "pivot", 3: "scale", 4: "rotation", 5: "look",
           6: "height", 15: "shown"}
VALUES = {3: "xff8x", 4: "xf4x", 5: "xIB7x", 6: "xf4x"}
POINT = {0: "ff12x", 1: "ff12x", 2: "ff32x", 3: "ff44x"}
BEZIER = 1


# ---- Texts of the program

def read_texts(data: bytes) -> dict[int, str]:
    """The texts among a program's resources, by number."""
    def u32(at: int) -> int:
        return struct.unpack_from("<I", data, at)[0]

    def place(address: int) -> int:                             # in the file
        return next(address - start + raw for size, start, _, raw in sections
                    if start <= address < start + size)

    def entries(at: int) -> dict[int, int]:                     # of a directory, by number
        names, numbers = struct.unpack_from("<HH", data, root + at + 12)
        return {u32(root + at + 16 + 8 * each): u32(root + at + 20 + 8 * each) & 0x7FFFFFFF
                for each in range(names + numbers)}

    header = u32(0x3C)
    count, size = struct.unpack_from("<H12xH", data, header + 6)
    sections = [struct.unpack_from("<4I", data, header + 24 + size + 40 * each + 8)
                for each in range(count)]
    root = place(u32(header + 24 + 112))
    texts = {}
    for block, at in entries(entries(0)[STRINGS]).items():
        languages = entries(at)
        at = place(u32(root + languages.get(KOREAN) or min(languages.values())))
        for number in range(16 * (block - 1), 16 * block):
            length, = struct.unpack_from("<H", data, at)
            if length:
                texts[number] = data[at + 2:at + 2 + 2 * length].decode("utf-16-le")
            at += 2 + 2 * length
    # Keep text numbers and the positions of choices in each pipe-separated list.
    for number, text in texts.items():
        texts[number] = (text.replace("한게임 하실까요?", "한 게임 하실까요?")
                         .replace("한게임 테트리스", "테트리스").replace("한게임지킴이", "지킴이")
                         .replace("한게임", "Tet4"))
    return texts


STRINGS, KOREAN = 6, 0x412                  # the type of resource, and the language


# ---- Maps

def read_maps(data: bytes) -> list[dict]:
    """The maps of a mode, in the order that the numbers in the messages mean."""
    plain, key = bytearray(data), 0
    for place, byte in enumerate(data):
        key = key // 3 + place & 0xFF
        plain[place] = byte - key & 0xFF
        key = key + plain[place] & 0xFF
    maps, (count,) = [], struct.unpack_from("<I", plain, 8)
    for name, kind, cells, level in struct.iter_unpack("<32sI200sI", plain[12:12 + 240 * count]):
        maps.append({"name": name.split(b"\0")[0].decode("cp949"), "kind": kind, "level": level,
                     "cells": list(cells)})
    return maps


# ---- Pictures

def convert(data: bytes, path: str = "") -> tuple[bytes, int, int]:
    """A picture as WebP, without loss, and its size; an animated one stays as it is."""
    image = Image.open(io.BytesIO(data))
    if image.format == "GIF" and image.n_frames > 1:
        return data, *image.size
    opaque = image.format == "BMP" or image.mode == "RGB"
    image = image.convert("RGBA")
    if Path(path).name in WINDOWS and image.size == (1024, 768):
        image.paste(image.crop((136, 6, 264, 36)), (8, 6))           # old service mark in the title bar
    if path.endswith("single/sg_back.png"):         # its title is painted on; the page writes it
        left, _, right, _ = box = 300, 8, 676, 32
        sides = Image.new("RGBA", (2, 24))
        for x, side in enumerate((left - 1, right)):
            sides.paste(image.crop((side, 8, side + 1, 32)), (x, 0))
        image.paste(sides.resize((right - left, 24), Image.Resampling.BILINEAR), box)
    if opaque:
        others = ImageChops.difference(image.convert("RGB"),
                                       Image.new("RGB", image.size, SEE_THROUGH))
        image.putalpha(others.convert("L").point(lambda value: 255 if value else 0))
    result = io.BytesIO()
    image.save(result, "WEBP", lossless=True, quality=60, method=3)
    return result.getvalue(), *image.size


def write_pack(path: Path, pack: dict, files: dict[str, tuple]) -> None:
    pack["files"], at = {}, 0
    for name, (data, *size) in files.items():
        pack["files"][name] = [at, at + len(data), *size]
        at += len(data)
    head = zlib.compress(json.dumps(pack, ensure_ascii=False, separators=(",", ":")).encode(), 9)
    path.write_bytes(struct.pack(">I", len(head)) + head
                     + b"".join(data for data, *_ in files.values()))
    print(f"{path.name}: {len(files)} files, {path.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
