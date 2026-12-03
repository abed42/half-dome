#!/usr/bin/env python3
from __future__ import annotations

import argparse
import io
import math
import re
import subprocess
from collections import deque
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont


ROOT = Path(__file__).resolve().parents[2]
LIVE_ICON = ROOT / "halfdome" / "branding" / "icon-1024.png"
OUT = ROOT / "halfdome" / "branding" / "variations" / "cleaned"
PACK_FILE = "YOSEMITE HALF DOME SILHOUETTE/SVG FILES/SVG 4.svg"
DEFAULT_SOURCE = Path.home() / "Downloads" / PACK_FILE
PATH_DATA = re.compile(r"[MmLlHhVvCcSsQqTtAaZz0-9.,\-\s]+")

GRID = (461, 239)
MARK_SCALE = 0.43858
MARK_OFFSET = (-6.4204, -116.7056)

ROYAL = "#1C3AA8"
COBALT = "#376EE6"
CORAL = "#FF7882"
LIGHT_CORAL = "#FFAAAF"
SECTION_COLOURS = {"royal": ROYAL, "cobalt": COBALT, "coral": CORAL, "light-coral": LIGHT_CORAL}
PAINT_ORDER = ("royal", "coral", "light-coral")


@dataclass(frozen=True)
class Palette:
    royal: str = ROYAL
    cobalt: str = COBALT
    coral: str = CORAL
    light_coral: str = LIGHT_CORAL
    line: str = "#FFFFFF"
    tile_top: str = "#D2D6DC"
    tile_bottom: str = "#BEC2C8"

    def section(self, name: str) -> str:
        return {"royal": self.royal, "cobalt": self.cobalt, "coral": self.coral, "light-coral": self.light_coral}[name]


C_PALETTE = Palette()

PAD = 6
UPSAMPLE = 4
SILHOUETTE_SMOOTHING = 0.25
ZONE_SMOOTHING = 0.5
TOLERANCE = 0.1
CORNER_DEGREES = 55.0
HALO = 1.45
CRACK_WEIGHT = 6.75
BASE_SMOOTHING = 10
CUT_REACH = 5.0
SEAM_OVERLAP = 0.5

CANVAS = 1024
TILE_LEFT = 100
TILE_SIZE = 824
TILE_RADIUS = 184.0
RING_INSET = 22.53
TODAY_RING = 45.06
ARC_OUTLINE = 27.2

TODAY_SCALE = 2.229
TODAY_ORIGIN = (-1.39, 245.65)

MOUTH_PLUGS = (
    ((12.5, 214.55), (29.5, 206.4), (43.5, 199.5), (32.0, 219.2)),
    ((119.5, 226.0), (126.5, 226.0), (126.5, 234.08), (119.5, 232.95)),
    ((173.5, 225.0), (186.5, 225.0), (186.5, 238.17), (173.5, 237.3)),
)


@dataclass(frozen=True)
class Cut:
    points: tuple[tuple[float, float], ...]
    first: str
    first_probe: tuple[float, float]
    second: str


CUTS = (
    Cut(((225.0, 10.6), (228.7, 8.6), (231.5, -1.5)), "cobalt", (215.0, 6.0), "coral"),
    Cut(((266.3, 126.5), (267.3, 132.0), (269.4, 140.0)), "cobalt", (258.0, 128.0), "coral"),
    Cut(((366.5, 166.8), (387.0, 171.9), (409.0, 177.4)), "coral", (385.0, 160.0), "light-coral"),
    Cut(((156.5, 88.6), (148.5, 83.4), (139.5, 77.6)), "cobalt", (150.0, 75.0), "royal"),
)

SEEDS = {
    "cobalt": ((200, 80), (190, 9), (156, 50)),
    "royal": ((60, 212), (130, 150), (150, 228), (109, 125)),
    "coral": ((330, 100), (300, 40)),
    "light-coral": ((300, 205), (215, 226), (390, 205)),
}


@dataclass(frozen=True)
class Framing:
    slug: str
    label: str
    scale: float
    origin: tuple[float, float]
    ring: float | None
    base_line: float | None = None


FRAMINGS = (
    Framing("b-cleaned", "B · Cleaned", TODAY_SCALE, TODAY_ORIGIN, TODAY_RING),
    Framing("c-thin-ring", "C · Base at crack weight", TODAY_SCALE, TODAY_ORIGIN, ARC_OUTLINE, CRACK_WEIGHT),
    Framing("c2-ring-weight-base", "C2 · Base at ring weight", TODAY_SCALE, TODAY_ORIGIN, ARC_OUTLINE, ARC_OUTLINE / TODAY_SCALE),
    Framing("d-bottom-off", "D · Base off the tile", 2.47, (512.0 - 230.5 * 2.47, 948.0 - 239.0 * 2.47), ARC_OUTLINE),
)


def load_vector(path: Path) -> tuple[str, ...]:
    if not path.is_file():
        raise SystemExit(f"missing {path}: pass --source with the path to {PACK_FILE} from the owner's Half Dome pack")
    text = path.read_text()
    paths = tuple(" ".join(d.split()) for d in re.findall(r'<path\s+d="([^"]+)"\s*/>', text))
    if len(paths) != 2 or "fill=" in text or "transform=" in text or not all(PATH_DATA.fullmatch(d) for d in paths):
        raise SystemExit(f"{path} is not {PACK_FILE} from the owner's Half Dome pack")
    return paths


def vector_coverage(paths: tuple[str, ...], scale: int) -> Image.Image:
    width = (GRID[0] + 2 * PAD) * scale
    height = (GRID[1] + 2 * PAD) * scale
    s = MARK_SCALE * scale
    tx = (MARK_OFFSET[0] + PAD) * scale
    ty = (MARK_OFFSET[1] + PAD) * scale
    body = "".join(f'<path d="{d}"/>' for d in paths)
    doc = f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}"><g transform="matrix({s} 0 0 {s} {tx} {ty})">{body}</g></svg>'
    png = subprocess.run(["rsvg-convert"], input=doc.encode(), check=True, capture_output=True).stdout
    return Image.open(io.BytesIO(png)).convert("RGBA").getchannel("A")


def to_image(point: tuple[float, float], scale: float) -> tuple[float, float]:
    return ((point[0] + PAD) * scale, (point[1] + PAD) * scale)


def supersampled(size: tuple[int, int], polygons: list[list[tuple[float, float]]], scale: int) -> Image.Image:
    factor = 8
    big = Image.new("L", (size[0] * factor, size[1] * factor), 0)
    draw = ImageDraw.Draw(big)
    for polygon in polygons:
        draw.polygon([to_image(p, factor * scale) for p in polygon], fill=255)
    return big.resize(size, Image.Resampling.BOX)


def threshold(image: Image.Image) -> list[list[bool]]:
    w, h = image.size
    data = image.tobytes()
    return [[data[y * w + x] >= 128 for x in range(w)] for y in range(h)]


def mask_image(mask: list[list[bool]]) -> Image.Image:
    h, w = len(mask), len(mask[0])
    return Image.frombytes("L", (w, h), bytes(255 if v else 0 for row in mask for v in row))


def silhouette_field(ink: Image.Image) -> Image.Image:
    plugs = supersampled(ink.size, [list(p) for p in MOUTH_PLUGS], UPSAMPLE)
    sealed = ImageChops.lighter(ink, plugs)
    regions = sealed.point(lambda v: 255 if v >= 128 else 0)
    ImageDraw.floodfill(regions, (0, 0), 128)
    interior = regions.point(lambda v: 0 if v == 128 else 255).filter(ImageFilter.MinFilter(3))
    return ImageChops.lighter(sealed, interior).filter(ImageFilter.GaussianBlur(SILHOUETTE_SMOOTHING * UPSAMPLE))


def side_sign(a, b, p) -> float:
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])


def offset_polyline(points, distance: float, sign: float) -> list[tuple[float, float]]:
    out = []
    for i, p in enumerate(points):
        a = points[max(0, i - 1)]
        b = points[min(len(points) - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        length = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / length * sign, dx / length * sign
        out.append((p[0] + nx * distance, p[1] + ny * distance))
    return out


def extended(points, reach: float) -> list[tuple[float, float]]:
    (x0, y0), (x1, y1) = points[0], points[1]
    (xa, ya), (xb, yb) = points[-2], points[-1]
    l0 = math.hypot(x1 - x0, y1 - y0) or 1.0
    l1 = math.hypot(xb - xa, yb - ya) or 1.0
    head = (x0 - (x1 - x0) / l0 * reach, y0 - (y1 - y0) / l0 * reach)
    tail = (xb + (xb - xa) / l1 * reach, yb + (yb - ya) / l1 * reach)
    return [head, *points, tail]


def cut_sides(cut: Cut) -> tuple[list[tuple[float, float]], list[tuple[float, float]]]:
    line = extended(list(cut.points), 2.0)
    sign = 1.0 if side_sign(cut.points[0], cut.points[-1], cut.first_probe) > 0 else -1.0
    first = line + list(reversed(offset_polyline(line, CUT_REACH, sign)))
    second = line + list(reversed(offset_polyline(line, CUT_REACH, -sign)))
    return first, second


def label_sections(ink: Image.Image) -> dict[str, list[list[bool]]]:
    w, h = ink.size
    solid = threshold(ink)
    barrier_image = Image.new("L", (w, h), 0)
    draw = ImageDraw.Draw(barrier_image)
    for cut in CUTS:
        draw.line([to_image(p, 1) for p in extended(list(cut.points), 1.0)], fill=255, width=2)
    barrier = threshold(barrier_image)
    names = list(SECTION_COLOURS)
    label = [[-1] * w for _ in range(h)]
    queue = deque()
    for name, seeds in SEEDS.items():
        for sx, sy in seeds:
            x, y = sx + PAD, sy + PAD
            if not solid[y][x] or barrier[y][x]:
                raise SystemExit(f"seed {name} {(sx, sy)} is not on open ink")
            label[y][x] = names.index(name)
            queue.append((x, y))
    while queue:
        x, y = queue.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and label[ny][nx] < 0 and solid[ny][nx] and not barrier[ny][nx]:
                label[ny][nx] = label[y][x]
                queue.append((nx, ny))
    queue = deque((x, y) for y in range(h) for x in range(w) if label[y][x] >= 0)
    while queue:
        x, y = queue.popleft()
        if barrier[y][x]:
            continue
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and label[ny][nx] < 0:
                label[ny][nx] = label[y][x]
                if not barrier[ny][nx]:
                    queue.append((nx, ny))
    stranded = [(x, y) for y in range(h) for x in range(w) if label[y][x] < 0]
    while stranded:
        remaining = []
        for x, y in stranded:
            near = [label[ny][nx] for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)) if 0 <= nx < w and 0 <= ny < h and label[ny][nx] >= 0]
            if near:
                label[y][x] = near[0]
            else:
                remaining.append((x, y))
        if len(remaining) == len(stranded):
            break
        stranded = remaining
    return {name: [[label[y][x] == i for x in range(w)] for y in range(h)] for i, name in enumerate(names)}


def section_zones(ink: Image.Image) -> dict[str, Image.Image]:
    w, h = ink.size
    big = (w * UPSAMPLE, h * UPSAMPLE)
    zones = {name: mask_image(mask).resize(big, Image.Resampling.NEAREST) for name, mask in label_sections(ink).items()}
    for cut in CUTS:
        first_side, second_side = cut_sides(cut)
        box = Image.new("L", big, 0)
        first = Image.new("L", big, 0)
        ImageDraw.Draw(box).polygon([to_image(p, UPSAMPLE) for p in first_side], fill=255)
        ImageDraw.Draw(box).polygon([to_image(p, UPSAMPLE) for p in second_side], fill=255)
        ImageDraw.Draw(first).polygon([to_image(p, UPSAMPLE) for p in first_side], fill=255)
        pair = ImageChops.multiply(ImageChops.lighter(zones[cut.first], zones[cut.second]), box)
        outside_box = ImageChops.invert(box)
        first_painted_below = cut.first in PAINT_ORDER and cut.second in PAINT_ORDER and PAINT_ORDER.index(cut.first) < PAINT_ORDER.index(cut.second)
        first_claim = first
        if first_painted_below:
            grown = Image.new("L", big, 0)
            ImageDraw.Draw(grown).polygon([to_image(p, UPSAMPLE) for p in grown_side(cut)], fill=255)
            first_claim = grown
        zones[cut.first] = ImageChops.lighter(ImageChops.multiply(zones[cut.first], outside_box), ImageChops.multiply(pair, first_claim))
        zones[cut.second] = ImageChops.lighter(ImageChops.multiply(zones[cut.second], outside_box), ImageChops.multiply(pair, ImageChops.invert(first)))
    return zones


def grown_side(cut: Cut) -> list[tuple[float, float]]:
    line = extended(list(cut.points), 2.0)
    sign = 1.0 if side_sign(cut.points[0], cut.points[-1], cut.first_probe) > 0 else -1.0
    shifted = offset_polyline(line, SEAM_OVERLAP, -sign)
    return shifted + list(reversed(offset_polyline(line, CUT_REACH, sign)))


def iso_loops(field: Image.Image, level: float = 127.5) -> list[list[tuple[float, float]]]:
    w, h = field.size
    data = field.tobytes()
    links: dict[int, list[int]] = {}

    def link(a: int, b: int) -> None:
        links.setdefault(a, []).append(b)
        links.setdefault(b, []).append(a)

    for y in range(h - 1):
        row = y * w
        below = row + w
        for x in range(w - 1):
            tl = data[row + x] > level
            tr = data[row + x + 1] > level
            br = data[below + x + 1] > level
            bl = data[below + x] > level
            case = (tl << 3) | (tr << 2) | (br << 1) | bl
            if case == 0 or case == 15:
                continue
            top = (row + x) * 2
            bottom = (below + x) * 2
            left = (row + x) * 2 + 1
            right = (row + x + 1) * 2 + 1
            if case in (1, 14):
                link(left, bottom)
            elif case in (2, 13):
                link(bottom, right)
            elif case in (3, 12):
                link(left, right)
            elif case in (4, 11):
                link(top, right)
            elif case in (6, 9):
                link(top, bottom)
            elif case in (7, 8):
                link(top, left)
            else:
                centre = (data[row + x] + data[row + x + 1] + data[below + x] + data[below + x + 1]) / 4 > level
                if (case == 5) == centre:
                    link(top, left)
                    link(bottom, right)
                else:
                    link(top, right)
                    link(left, bottom)

    def position(key: int) -> tuple[float, float]:
        index, vertical = divmod(key, 2)
        y, x = divmod(index, w)
        a = data[index]
        if vertical:
            b = data[index + w]
            t = (level - a) / (b - a)
            return (x, y + t)
        b = data[index + 1]
        t = (level - a) / (b - a)
        return (x + t, y)

    loops = []
    seen: set[int] = set()
    for start in links:
        if start in seen:
            continue
        loop = [start]
        seen.add(start)
        previous, current = start, links[start][0]
        while current != start:
            seen.add(current)
            loop.append(current)
            options = links[current]
            nxt = options[0] if options[0] != previous else options[1]
            previous, current = current, nxt
        if len(loop) >= 8:
            loops.append([position(k) for k in loop])
    return loops


def to_source(loops, scale: int) -> list[list[tuple[float, float]]]:
    return [[((x + 0.5) / scale - PAD, (y + 0.5) / scale - PAD) for x, y in loop] for loop in loops]


def simplify_closed(points, tolerance: float) -> list[tuple[float, float]]:
    n = len(points)
    if n < 6:
        return points
    far = max(range(n), key=lambda i: (points[i][0] - points[0][0]) ** 2 + (points[i][1] - points[0][1]) ** 2)
    first = simplify_open(points[: far + 1], tolerance)
    second = simplify_open(points[far:] + [points[0]], tolerance)
    return first[:-1] + second[:-1]


def simplify_open(points, tolerance: float) -> list[tuple[float, float]]:
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = points[a]
        bx, by = points[b]
        dx, dy = bx - ax, by - ay
        length = math.hypot(dx, dy)
        best, index = -1.0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            if length == 0:
                d = math.hypot(px - ax, py - ay)
            else:
                d = abs(dy * (px - ax) - dx * (py - ay)) / length
            if d > best:
                best, index = d, i
        if best > tolerance:
            keep[index] = True
            stack.append((a, index))
            stack.append((index, b))
    return [p for p, k in zip(points, keep) if k]


def unit(dx: float, dy: float) -> tuple[float, float]:
    length = math.hypot(dx, dy) or 1.0
    return (dx / length, dy / length)


def smooth_path(points) -> str:
    n = len(points)
    tangents_in, tangents_out = [], []
    limit = math.cos(math.radians(CORNER_DEGREES))
    for i in range(n):
        prev, here, nxt = points[i - 1], points[i], points[(i + 1) % n]
        incoming = unit(here[0] - prev[0], here[1] - prev[1])
        outgoing = unit(nxt[0] - here[0], nxt[1] - here[1])
        if incoming[0] * outgoing[0] + incoming[1] * outgoing[1] < limit:
            tangents_in.append(incoming)
            tangents_out.append(outgoing)
        else:
            t = unit(nxt[0] - prev[0], nxt[1] - prev[1])
            tangents_in.append(t)
            tangents_out.append(t)
    parts = [f"M{points[0][0]:.2f} {points[0][1]:.2f}"]
    for i in range(n):
        a, b = points[i], points[(i + 1) % n]
        third = math.hypot(b[0] - a[0], b[1] - a[1]) / 3
        c1 = (a[0] + tangents_out[i][0] * third, a[1] + tangents_out[i][1] * third)
        c2 = (b[0] - tangents_in[(i + 1) % n][0] * third, b[1] - tangents_in[(i + 1) % n][1] * third)
        parts.append(f"C{c1[0]:.2f} {c1[1]:.2f} {c2[0]:.2f} {c2[1]:.2f} {b[0]:.2f} {b[1]:.2f}")
    parts.append("Z")
    return "".join(parts)


def traced(field: Image.Image, scale: int) -> str:
    framed = Image.new("L", (field.width + 2, field.height + 2), 0)
    framed.paste(field, (1, 1))
    loops = to_source([[(x - 1, y - 1) for x, y in loop] for loop in iso_loops(framed)], scale)
    return "".join(smooth_path(simplify_closed(loop, TOLERANCE)) for loop in loops)


@dataclass(frozen=True)
class Mark:
    ink: tuple[str, ...]
    silhouette: str
    bottom: tuple[tuple[float, float], ...]
    zones: dict[str, str]


def bottom_outline(field: Image.Image) -> tuple[tuple[float, float], ...]:
    w, h = field.size
    data = field.tobytes()
    points = []
    for column in range(0, w, UPSAMPLE):
        for row in range(h - 2, 0, -1):
            value = data[row * w + column]
            if value >= 128:
                below = data[(row + 1) * w + column]
                t = (value - 127.5) / (value - below)
                points.append(((column + 0.5) / UPSAMPLE - PAD, (row + 0.5 + t) / UPSAMPLE - PAD))
                break
    return tuple(points)


def base_band(bottom: tuple[tuple[float, float], ...], line: float) -> str:
    heights = [y for _, y in bottom]
    reach = BASE_SMOOTHING
    smooth = []
    for i in range(len(heights)):
        window = heights[max(0, i - reach): i + reach + 1]
        smooth.append(sum(window) / len(window))
    upper = [(x, y - 2.0) for x, y in bottom]
    lower = [(x, level + line) for (x, _), level in zip(bottom, smooth)]
    points = upper + list(reversed(lower))
    return "M" + "L".join(f"{x:.2f} {y:.2f}" for x, y in points) + "Z"


def build_mark(paths: tuple[str, ...]) -> Mark:
    zones = section_zones(vector_coverage(paths, 1))
    silhouette = silhouette_field(vector_coverage(paths, UPSAMPLE))
    return Mark(
        ink=paths,
        silhouette=traced(silhouette, UPSAMPLE),
        bottom=bottom_outline(silhouette),
        zones={name: traced(zones[name].filter(ImageFilter.GaussianBlur(ZONE_SMOOTHING * UPSAMPLE)), UPSAMPLE) for name in PAINT_ORDER},
    )


def rounded_rect(inset: float) -> str:
    x0 = TILE_LEFT + inset
    size = TILE_SIZE - 2 * inset
    radius = max(0.0, TILE_RADIUS - inset)
    return f'x="{x0:.2f}" y="{x0:.2f}" width="{size:.2f}" height="{size:.2f}" rx="{radius:.2f}"'


def mark_group(mark: Mark, base_line: float | None = None, palette: Palette = C_PALETTE, halo: bool = True) -> str:
    clips = "".join(f'<clipPath id="zone-{name}"><path d="{mark.zones[name]}"/></clipPath>' for name in PAINT_ORDER)
    base = f'<path d="{base_band(mark.bottom, base_line)}" fill="{palette.line}"/>' if base_line else ""
    outline = (
        f'<path d="{mark.silhouette}" fill="{palette.line}" stroke="{palette.line}" stroke-width="{2 * HALO}" stroke-linejoin="round"/>'
        if halo
        else ""
    )
    painted = "".join(f'<use href="#ink" fill="{palette.section(name)}" clip-path="url(#zone-{name})"/>' for name in PAINT_ORDER)
    return (
        f'<defs>{clips}<g id="ink" transform="matrix({MARK_SCALE} 0 0 {MARK_SCALE} {MARK_OFFSET[0]} {MARK_OFFSET[1]})">'
        + "".join(f'<path d="{d}"/>' for d in mark.ink)
        + "</g></defs>"
        f"{outline}"
        f"{base}"
        f'<use href="#ink" fill="{palette.cobalt}"/>'
        f"{painted}"
    )


def mark_svg(mark: Mark) -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="-4 -6 469 250" width="938" height="500">\n'
        f"{mark_group(mark)}\n</svg>\n"
    )


def icon_svg(mark: Mark | None, framing: Framing, palette: Palette = C_PALETTE, group: str | None = None) -> str:
    ring_width = framing.ring or 0.0
    centre = RING_INSET + ring_width / 2
    clip_rect = rounded_rect(centre) if framing.ring else rounded_rect(0)
    ring = (
        f'<rect {rounded_rect(centre)} fill="none" stroke="{palette.line}" stroke-width="{ring_width:.2f}"/>'
        if framing.ring
        else ""
    )
    ox, oy = framing.origin
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 {CANVAS} {CANVAS}" width="{CANVAS}" height="{CANVAS}">\n'
        "<defs>"
        '<linearGradient id="metal" gradientUnits="userSpaceOnUse" x1="0" y1="100" x2="0" y2="924">'
        f'<stop offset="0" stop-color="{palette.tile_top}"/><stop offset="1" stop-color="{palette.tile_bottom}"/></linearGradient>'
        '<linearGradient id="sheen" gradientUnits="userSpaceOnUse" x1="100" y1="0" x2="924" y2="0">'
        '<stop offset="0" stop-color="#000000" stop-opacity="0.02"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0.09"/></linearGradient>'
        '<filter id="shadow" x="-10%" y="-10%" width="120%" height="125%"><feGaussianBlur stdDeviation="14"/></filter>'
        f'<clipPath id="window"><rect {clip_rect}/></clipPath>'
        "</defs>\n"
        f'<rect {rounded_rect(0)} fill="#000000" opacity="0.28" transform="translate(0 12)" filter="url(#shadow)"/>\n'
        f'<rect {rounded_rect(0)} fill="url(#metal)"/>\n'
        f'<rect {rounded_rect(0)} fill="url(#sheen)"/>\n'
        f'<g clip-path="url(#window)"><g transform="translate({ox:.3f} {oy:.3f}) scale({framing.scale:.5f})">{group if group is not None else mark_group(mark, framing.base_line, palette)}</g></g>\n'
        f"{ring}\n"
        "</svg>\n"
    )


def rasterize(svg: str, size: int) -> Image.Image:
    png = subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size)], input=svg.encode(), check=True, capture_output=True).stdout
    return Image.open(io.BytesIO(png)).convert("RGBA")


def label_font(size: int) -> ImageFont.FreeTypeFont:
    for candidate in ("/System/Library/Fonts/SFNS.ttf", "/System/Library/Fonts/Helvetica.ttc"):
        if Path(candidate).exists():
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default(size)


def comparison_sheet(columns: list[tuple[str, Image.Image]], scale: int) -> Image.Image:
    sizes = (256, 128, 64, 32)
    cell = 300 * scale
    gutter = 72 * scale
    margin = 40 * scale
    row_gap = 28 * scale
    label_height = 44 * scale
    heading_height = 40 * scale
    panel_height = heading_height + sum(s * scale for s in sizes) + row_gap * len(sizes) + label_height + margin
    width = gutter + cell * len(columns) + margin
    sheet = Image.new("RGBA", (width, panel_height * 2), (0, 0, 0, 255))
    draw = ImageDraw.Draw(sheet)
    font = label_font(13 * scale)
    heading = label_font(15 * scale)
    panels = (
        ("Light background", (236, 236, 239, 255), (40, 40, 46, 255), (120, 120, 130, 255)),
        ("Dark background", (28, 28, 32, 255), (236, 236, 240, 255), (140, 140, 150, 255)),
    )
    shrunk = {(label, s): image.resize((s * scale, s * scale), Image.Resampling.LANCZOS) for label, image in columns for s in sizes}
    for index, (title, background, ink, muted) in enumerate(panels):
        top = index * panel_height
        draw.rectangle((0, top, width, top + panel_height), fill=background)
        draw.text((margin, top + 16 * scale), title, font=heading, fill=ink)
        y = top + heading_height + row_gap
        for s in sizes:
            draw.text((margin, y + s * scale // 2), f"{s} px", font=font, fill=muted, anchor="lm")
            for column, (label, _) in enumerate(columns):
                x = gutter + column * cell + (cell - s * scale) // 2
                sheet.alpha_composite(shrunk[(label, s)], (x, y))
            y += s * scale + row_gap
        for column, (label, _) in enumerate(columns):
            draw.text((gutter + column * cell + cell // 2, y + 6 * scale), label, font=font, fill=ink, anchor="ma")
    return sheet.convert("RGB")


def main() -> None:
    parser = argparse.ArgumentParser(
        description=f"Render cleaned-up versions of today's Half Dome icon from the owner's vector pack ({PACK_FILE}) into halfdome/branding/variations/cleaned"
    )
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE, help=f"path to {PACK_FILE} (default: {DEFAULT_SOURCE})")
    parser.add_argument("--svg", action="store_true", help="also write the SVG sources; they embed the purchased drawing, so keep them out of public commits")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    for stale in list(OUT.glob("*.svg")) + list(OUT.glob("*.png")):
        stale.unlink()
    mark = build_mark(load_vector(args.source))
    if args.svg:
        (OUT / "mark.svg").write_text(mark_svg(mark))
    columns = [("Live icon", Image.open(LIVE_ICON).convert("RGBA"))]
    for framing in FRAMINGS:
        svg = icon_svg(mark, framing)
        if args.svg:
            (OUT / f"{framing.slug}.svg").write_text(svg)
        big = rasterize(svg, 1024)
        big.save(OUT / f"{framing.slug}-1024.png")
        rasterize(svg, 128).save(OUT / f"{framing.slug}-128.png")
        columns.append((framing.label, big))
    comparison_sheet(columns, 1).save(OUT / "comparison.png")
    comparison_sheet(columns, 2).save(OUT / "comparison@2x.png")
    print(f"wrote mark and {len(FRAMINGS)} icons to {OUT}")


if __name__ == "__main__":
    main()
