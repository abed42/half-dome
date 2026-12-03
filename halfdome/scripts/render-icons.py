#!/usr/bin/env python3
from __future__ import annotations

import argparse
import importlib.util
import math
import sys
from dataclasses import replace
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[2]
BRANDING = ROOT / "halfdome" / "branding"
MACOS = ROOT / "apps" / "browser" / "macos" / "Ardia-macOS"
APPICONSET = MACOS / "Assets.xcassets" / "AppIcon.appiconset"
ICON_ASSETS = MACOS / "AppIcon.icon" / "Assets"
DEV_ICON_ASSETS = MACOS / "AppIcon-Dev.icon" / "Assets"

FLAT_MARK_WIDTH = 680.0
FLAT_MARK_CENTRE = (512.0, 524.0)
APPICONSET_SIZES = (
    ("icon_16x16_1x.png", 16),
    ("icon_16x16_2x.png", 32),
    ("icon_32x32_1x.png", 32),
    ("icon_32x32_2x.png", 64),
    ("icon_128x128_1x.png", 128),
    ("icon_128x128_2x.png", 256),
    ("icon_256x256_1x.png", 256),
    ("icon_256x256_2x.png", 512),
    ("icon_512x512_1x.png", 512),
    ("icon_512x512_2x.png", 1024),
)
APPEARANCES = ("light", "dark", "tinted")
ASSET_CATALOG = MACOS / "Assets.xcassets"
ALTERNATE_SIZE = 512
ALTERNATES = (
    ("midnight", {"tile_top": "#24305E", "tile_bottom": "#0E1430"}),
    ("daylight", {"tile_top": "#FFFFFF", "tile_bottom": "#EDF0F4", "line": "#CBD3DF"}),
    ("plum", {"tile_top": "#7A4A7C", "tile_bottom": "#45254B"}),
    ("ocean", {"tile_top": "#147A9C", "tile_bottom": "#0A4562"}),
    ("mono", {"royal": "#2F2F33", "cobalt": "#5E5E64", "coral": "#A3A3A9", "light_coral": "#CACACF", "tile_top": "#FBFBFC", "tile_bottom": "#E8E9EC", "line": "#D4D6DA"}),
    ("noir", {"royal": "#505055", "cobalt": "#808087", "coral": "#C4C4C9", "light_coral": "#E0E0E4", "tile_top": "#242427", "tile_bottom": "#08080A"}),
)
TINT_SECTIONS = {"royal": "#6E6E6E", "cobalt": "#A6A6A6", "coral": "#E4E4E4", "light_coral": "#C8C8C8"}

LAYER = 1024
PREVIEW = 1200
PREVIEW_ICON = 780
PREVIEW_BACKGROUND = (12, 12, 14, 255)
DARK_BACK = (40, 42, 48, 255)
TINTED_BACK = (70, 72, 80, 255)
SHAPE_TOLERANCE = 0.05

MACOS_ICON_OCTANT = (
    (77.9, 77.9), (82.0, 73.82), (89.5, 66.82), (94.0, 62.85), (100.0, 57.85), (107.0, 52.41),
    (113.0, 48.07), (119.5, 43.7), (125.0, 40.27), (131.5, 36.48), (137.0, 33.5), (144.5, 29.75),
    (151.0, 26.77), (158.5, 23.63), (165.0, 21.15), (169.5, 19.56), (178.5, 16.7), (186.0, 14.55),
    (193.0, 12.75), (200.0, 11.14), (207.5, 9.61), (215.0, 8.26), (223.0, 7.01), (231.5, 5.87),
    (240.5, 4.85), (249.5, 4.01), (261.0, 3.12), (273.0, 2.39), (283.5, 1.84), (306.0, 0.88),
    (318.5, 0.44), (330.5, 0.08), (338.0, 0.0),
)


def sibling(filename: str, name: str):
    path = Path(__file__).with_name(filename)
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def flat_framing(m, mark):
    left, top, right, bottom = mark.bounds
    scale = FLAT_MARK_WIDTH / (right - left)
    cx, cy = FLAT_MARK_CENTRE
    origin = (cx - (left + right) / 2 * scale, cy - (top + bottom) / 2 * scale)
    return m.Framing("e-new-tab-mark", "E · New Tab page mark, whole", scale, origin, m.ARC_OUTLINE)


def macos_icon_shape() -> list[tuple[float, float]]:
    points = set()
    for x, y in MACOS_ICON_OCTANT:
        for a, b in ((x, y), (y, x)):
            for px, py in ((a, b), (LAYER - a, b), (a, LAYER - b), (LAYER - a, LAYER - b)):
                points.add((round(px, 3), round(py, 3)))
    centre = LAYER / 2
    return sorted(points, key=lambda p: math.atan2(p[1] - centre, p[0] - centre))


def resampled(points: list[tuple[float, float]], step: float = 1.0) -> list[tuple[float, float]]:
    out = []
    for i, (x0, y0) in enumerate(points):
        x1, y1 = points[(i + 1) % len(points)]
        count = max(1, int(math.hypot(x1 - x0, y1 - y0) / step))
        out.extend((x0 + (x1 - x0) * k / count, y0 + (y1 - y0) * k / count) for k in range(count))
    return out


def inset(points: list[tuple[float, float]], distance: float) -> list[tuple[float, float]]:
    centre = LAYER / 2
    out = []
    for i, (x, y) in enumerate(points):
        xa, ya = points[i - 1]
        xb, yb = points[(i + 1) % len(points)]
        length = math.hypot(xb - xa, yb - ya) or 1.0
        nx, ny = -(yb - ya) / length, (xb - xa) / length
        if nx * (centre - x) + ny * (centre - y) < 0:
            nx, ny = -nx, -ny
        out.append((x + nx * distance, y + ny * distance))
    return out


def outline(m, points: list[tuple[float, float]]) -> str:
    kept = m.simplify_closed(points, SHAPE_TOLERANCE)
    return "M" + "L".join(f"{x:.2f} {y:.2f}" for x, y in kept) + "Z"


def layer_svg(body: str) -> str:
    return f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 {LAYER} {LAYER}" width="{LAYER}" height="{LAYER}">{body}</svg>'


def front_layer(m, group: str, framing, palette) -> str:
    scale = LAYER / m.TILE_SIZE
    ox, oy = framing.origin
    transform = f"translate({(ox - m.TILE_LEFT) * scale:.3f} {(oy - m.TILE_LEFT) * scale:.3f}) scale({framing.scale * scale:.5f})"
    shape = resampled(macos_icon_shape())
    outer = m.RING_INSET * scale
    inner = (m.RING_INSET + framing.ring) * scale
    window = outline(m, inset(shape, (outer + inner) / 2))
    ring = outline(m, inset(shape, outer)) + outline(m, inset(shape, inner))
    return layer_svg(
        f'<defs><clipPath id="window"><path d="{window}"/></clipPath></defs>'
        f'<g clip-path="url(#window)"><g transform="{transform}">{group}</g></g>'
        f'<path d="{ring}" fill="{palette.line}" fill-rule="evenodd"/>'
    )


def light_back_layer(palette) -> str:
    return layer_svg(
        "<defs>"
        f'<linearGradient id="metal" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="{LAYER}">'
        f'<stop offset="0" stop-color="{palette.tile_top}"/><stop offset="1" stop-color="{palette.tile_bottom}"/></linearGradient>'
        f'<linearGradient id="sheen" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="{LAYER}" y2="0">'
        '<stop offset="0" stop-color="#000000" stop-opacity="0.02"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0.09"/></linearGradient>'
        "</defs>"
        f'<rect width="{LAYER}" height="{LAYER}" fill="url(#metal)"/><rect width="{LAYER}" height="{LAYER}" fill="url(#sheen)"/>'
    )


def main() -> None:
    m = sibling("render-icon-cleanup.py", "render_icon_cleanup")
    flat = sibling("flat-mark.py", "flat_mark")
    parser = argparse.ArgumentParser(
        description="Render Half Dome's app icon, its macOS 26 layers and the six alternates: the New Tab page's mark (the owner's hand-drawn mark in flat sections, whole down to its base) on icon C's tile and ring. Also writes that New Tab page mark."
    )
    parser.add_argument("--source", type=Path, default=flat.SOURCE, help=f"the mark's source raster (default: {flat.SOURCE})")
    args = parser.parse_args()

    master = flat.new_tab_master(args.source)
    flat.write_new_tab_marks(master)
    mark = flat.build_flat_mark(m, master)
    framing = flat_framing(m, mark)
    palette = m.C_PALETTE
    icon = m.icon_svg(None, framing, palette, flat.flat_group(mark, palette))

    full = m.rasterize(icon, 1024)
    full.save(BRANDING / "icon-1024.png")
    full.save(BRANDING / "app-icon.png")
    preview = Image.new("RGBA", (PREVIEW, PREVIEW), PREVIEW_BACKGROUND)
    offset = (PREVIEW - PREVIEW_ICON) // 2
    preview.alpha_composite(m.rasterize(icon, PREVIEW_ICON), (offset, offset))
    preview.save(BRANDING / "icon-preview.png")

    for name, size in APPICONSET_SIZES:
        m.rasterize(icon, size).save(APPICONSET / name)

    tinted = replace(palette, **TINT_SECTIONS)
    front = m.rasterize(front_layer(m, flat.flat_group(mark, palette), framing, palette), LAYER)
    tinted_front = m.rasterize(front_layer(m, flat.flat_group(mark, tinted), framing, tinted), LAYER)
    fronts = {"light": front, "dark": front, "tinted": tinted_front}
    backs = {
        "light": m.rasterize(light_back_layer(palette), LAYER),
        "dark": Image.new("RGBA", (LAYER, LAYER), DARK_BACK),
        "tinted": Image.new("RGBA", (LAYER, LAYER), TINTED_BACK),
    }
    empty = Image.new("RGBA", (LAYER, LAYER), (0, 0, 0, 0))
    for appearance in APPEARANCES:
        backs[appearance].save(ICON_ASSETS / f"back-{appearance}.png")
        fronts[appearance].save(ICON_ASSETS / f"front-{appearance}.png")
        empty.save(ICON_ASSETS / f"sun-{appearance}.png")
    backs["light"].save(DEV_ICON_ASSETS / "back.png")
    backs["dark"].save(DEV_ICON_ASSETS / "back-dark.png")
    backs["tinted"].save(DEV_ICON_ASSETS / "back-tinted.png")
    front.save(DEV_ICON_ASSETS / "front.png")
    tinted_front.save(DEV_ICON_ASSETS / "front-tinted.png")
    empty.save(DEV_ICON_ASSETS / "sun.png")
    empty.save(DEV_ICON_ASSETS / "board.png")

    for name, colours in ALTERNATES:
        alternate_palette = m.Palette(**colours)
        alternate = m.icon_svg(None, framing, alternate_palette, flat.flat_group(mark, alternate_palette))
        m.rasterize(alternate, ALTERNATE_SIZE).save(ASSET_CATALOG / f"AppIcon-{name}.imageset" / "icon.png")

    print(f"wrote icon {framing.label} to {len(APPICONSET_SIZES)} AppIcon sizes, AppIcon.icon, AppIcon-Dev.icon, {len(ALTERNATES)} alternate icons, halfdome/branding and the New Tab page mark")


if __name__ == "__main__":
    main()
