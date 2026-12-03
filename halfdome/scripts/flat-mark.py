#!/usr/bin/env python3
from __future__ import annotations

import argparse
from collections import deque
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter


ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "halfdome" / "branding" / "icon-source.png"
NEW_TAB_ASSETS = ROOT / "apps" / "browser" / "assets"
NEW_TAB_SIZES = (("ntp-halfdome-mark@2x.png", (264, 136)), ("ntp-halfdome-mark.png", (132, 68)))

C1 = (28, 58, 168)
C2 = (55, 110, 230)
C3 = (255, 120, 130)
C4 = (255, 170, 175)
COLORS = (C1, C2, C3, C4)
SECTION_NAMES = ("royal", "cobalt", "coral", "light-coral")
SEEDS = (
    (0.18, 0.72),
    (0.42, 0.38),
    (0.78, 0.55),
    (0.48, 0.88),
)
BRIDGE_GAP = 16

PAINT_ORDER = ("royal", "coral", "light-coral")
SEAM_STROKE = 0.7


def trim_near_white(im: Image.Image) -> Image.Image:
    im = im.convert("RGBA")
    pixels = im.load()
    w, h = im.size
    minx, miny, maxx, maxy = w, h, 0, 0
    found = False
    for y in range(h):
        for x in range(w):
            r, g, b, a = pixels[x, y]
            if a > 10 and (r < 245 or g < 245 or b < 245):
                found = True
                minx = min(minx, x)
                miny = min(miny, y)
                maxx = max(maxx, x)
                maxy = max(maxy, y)
    if not found:
        return im
    return im.crop((minx, miny, maxx + 1, maxy + 1))


def section_labels(mark: Image.Image) -> Image.Image:
    w, h = mark.size
    mp = mark.load()
    dark = Image.new("L", (w, h), 0)
    crack = Image.new("L", (w, h), 0)
    dp, cp = dark.load(), crack.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = mp[x, y]
            if a < 8:
                continue
            if (r + g + b) / 3.0 > 170:
                cp[x, y] = 255
            else:
                dp[x, y] = 255
    barrier = crack.filter(ImageFilter.MaxFilter(3))
    bp = barrier.load()
    for y in range(h):
        for x in range(w):
            if bp[x, y]:
                dp[x, y] = 0

    seeds = []
    for u, v in SEEDS:
        sx = min(w - 1, max(0, int(u * (w - 1))))
        sy = min(h - 1, max(0, int(v * (h - 1))))
        if dp[sx, sy]:
            seeds.append((sx, sy))
            continue
        best = None
        best_d = 10**18
        for y in range(h):
            for x in range(w):
                if not dp[x, y]:
                    continue
                d = (x - sx) * (x - sx) + (y - sy) * (y - sy)
                if d < best_d:
                    best_d = d
                    best = (x, y)
        if best:
            seeds.append(best)

    labels = Image.new("L", (w, h), 0)
    lp = labels.load()
    if not seeds:
        return labels

    q: deque[tuple[int, int, int]] = deque()
    for i, (sx, sy) in enumerate(seeds, start=1):
        lp[sx, sy] = i
        q.append((sx, sy, i))
    while q:
        x, y, lab = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and dp[nx, ny] and lp[nx, ny] == 0:
                lp[nx, ny] = lab
                q.append((nx, ny, lab))

    for y in range(h):
        for x in range(w):
            if not dp[x, y] or lp[x, y]:
                continue
            best_i = 1
            best_d = 10**18
            for i, (sx, sy) in enumerate(seeds, start=1):
                d = (x - sx) * (x - sx) + (y - sy) * (y - sy)
                if d < best_d:
                    best_d = d
                    best_i = i
            lp[x, y] = best_i
    return labels


def flat_mark(mark: Image.Image) -> Image.Image:
    m = mark.convert("RGBA")
    w, h = m.size
    mp = m.load()
    labels = section_labels(m)
    lp = labels.load()
    exterior = [[False] * w for _ in range(h)]
    q: deque[tuple[int, int]] = deque()

    def open_exterior(x: int, y: int) -> None:
        if 0 <= x < w and 0 <= y < h and not exterior[y][x] and mp[x, y][3] < 10:
            exterior[y][x] = True
            q.append((x, y))

    for x in range(w):
        open_exterior(x, 0)
        open_exterior(x, h - 1)
    for y in range(h):
        open_exterior(0, y)
        open_exterior(w - 1, y)
    while q:
        x, y = q.popleft()
        open_exterior(x + 1, y)
        open_exterior(x - 1, y)
        open_exterior(x, y + 1)
        open_exterior(x, y - 1)

    nearest = [[0] * w for _ in range(h)]
    q.clear()
    for y in range(h):
        for x in range(w):
            if lp[x, y]:
                nearest[y][x] = lp[x, y]
                q.append((x, y))
    while q:
        x, y = q.popleft()
        lab = nearest[y][x]
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and nearest[ny][nx] == 0 and not exterior[ny][nx]:
                nearest[ny][nx] = lab
                q.append((nx, ny))

    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    op = out.load()
    ink = [[False] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            lab = nearest[y][x]
            if lab and not exterior[y][x]:
                op[x, y] = (*COLORS[lab - 1], 255)
                ink[y][x] = True

    dirs = ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1))
    opposite = (1, 0, 3, 2, 7, 6, 5, 4)
    bridge: list[tuple[int, int]] = []
    for y in range(h):
        for x in range(w):
            if ink[y][x]:
                continue
            hit = 0
            for i, (dx, dy) in enumerate(dirs):
                for step in range(1, BRIDGE_GAP + 1):
                    nx, ny = x + dx * step, y + dy * step
                    if nx < 0 or ny < 0 or nx >= w or ny >= h:
                        break
                    if ink[ny][nx]:
                        hit |= 1 << i
                        break
            if any(hit & (1 << i) and hit & (1 << opposite[i]) for i in range(8)):
                bridge.append((x, y))
    if bridge:
        color = [[None] * w for _ in range(h)]
        paint: deque[tuple[int, int]] = deque()
        want = [[False] * w for _ in range(h)]
        for x, y in bridge:
            want[y][x] = True
        for y in range(h):
            for x in range(w):
                if ink[y][x]:
                    color[y][x] = op[x, y][:3]
                    paint.append((x, y))
        while paint:
            x, y = paint.popleft()
            col = color[y][x]
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= nx < w and 0 <= ny < h and want[ny][nx] and color[ny][nx] is None:
                    color[ny][nx] = col
                    paint.append((nx, ny))
        for x, y in bridge:
            col = color[y][x]
            if col:
                op[x, y] = (*col, 255)
    return out


def resize_flat(im: Image.Image, size: tuple[int, int]) -> Image.Image:
    r, g, b, a = im.split()
    prem = Image.merge(
        "RGBA",
        (
            ImageChops.multiply(r, a),
            ImageChops.multiply(g, a),
            ImageChops.multiply(b, a),
            a,
        ),
    ).resize(size, Image.Resampling.BOX)
    px = prem.load()
    dst = Image.new("RGBA", size, (0, 0, 0, 0))
    dp = dst.load()
    ww, hh = size
    for y in range(hh):
        for x in range(ww):
            rr, gg, bb, aa = px[x, y]
            if aa < 16:
                continue
            scale = 255 / aa
            cr = max(0, min(255, int(round(rr * scale))))
            cg = max(0, min(255, int(round(gg * scale))))
            cb = max(0, min(255, int(round(bb * scale))))
            best = COLORS[0]
            best_d = 10**18
            for col in COLORS:
                d = (cr - col[0]) ** 2 + (cg - col[1]) ** 2 + (cb - col[2]) ** 2
                if d < best_d:
                    best_d = d
                    best = col
            dp[x, y] = (*best, 255 if aa >= 250 else aa)
    return dst


def new_tab_master(source: Path = SOURCE) -> Image.Image:
    if not source.is_file():
        raise SystemExit(f"missing {source}")
    return flat_mark(trim_near_white(Image.open(source)))


def section_masks(master: Image.Image) -> dict[str, Image.Image]:
    w, h = master.size
    px = master.load()
    masks = {name: Image.new("L", (w, h), 0) for name in SECTION_NAMES}
    pens = {name: masks[name].load() for name in SECTION_NAMES}
    by_colour = dict(zip(COLORS, SECTION_NAMES))
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a >= 128:
                pens[by_colour[(r, g, b)]][x, y] = 255
    return masks


@dataclass(frozen=True)
class FlatMark:
    silhouette: str
    sections: dict[str, str]
    bounds: tuple[float, float, float, float]


def traced_field(m, mask: Image.Image) -> str:
    w, h = mask.size
    padded = Image.new("L", (w + 2 * m.PAD, h + 2 * m.PAD), 0)
    padded.paste(mask, (m.PAD, m.PAD))
    big = padded.resize((padded.width * m.UPSAMPLE, padded.height * m.UPSAMPLE), Image.Resampling.NEAREST)
    return m.traced(big.filter(ImageFilter.GaussianBlur(m.ZONE_SMOOTHING * m.UPSAMPLE)), m.UPSAMPLE)


def build_flat_mark(m, master: Image.Image) -> FlatMark:
    masks = section_masks(master)
    union = Image.new("L", master.size, 0)
    for mask in masks.values():
        union = ImageChops.lighter(union, mask)
    left, top, right, bottom = union.getbbox()
    return FlatMark(
        silhouette=traced_field(m, union),
        sections={name: traced_field(m, masks[name]) for name in PAINT_ORDER},
        bounds=(float(left), float(top), float(right), float(bottom)),
    )


def flat_group(mark: FlatMark, palette) -> str:
    painted = "".join(
        f'<path d="{mark.sections[name]}" fill="{palette.section(name)}" stroke="{palette.section(name)}" stroke-width="{SEAM_STROKE}" stroke-linejoin="round"/>'
        for name in PAINT_ORDER
    )
    return (
        f'<defs><clipPath id="flat-silhouette"><path d="{mark.silhouette}"/></clipPath></defs>'
        f'<path d="{mark.silhouette}" fill="{palette.cobalt}"/>'
        f'<g clip-path="url(#flat-silhouette)">{painted}</g>'
    )


def write_new_tab_marks(master: Image.Image) -> None:
    for name, size in NEW_TAB_SIZES:
        resize_flat(master, size).save(NEW_TAB_ASSETS / name)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Render the New Tab page's Half Dome mark (the hand-drawn mark's sections as flat colour, no cracks) from halfdome/branding/icon-source.png into apps/browser/assets"
    )
    parser.add_argument("--source", type=Path, default=SOURCE, help=f"the mark's source raster (default: {SOURCE})")
    args = parser.parse_args()
    write_new_tab_marks(new_tab_master(args.source))
    print(f"wrote {', '.join(name for name, _ in NEW_TAB_SIZES)}")


if __name__ == "__main__":
    main()
