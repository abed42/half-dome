import assert from "node:assert/strict";
import { test } from "node:test";
const { headingTop, MARK_ABOVE_BAR, MARK_SHOWN, MARK_SIZE, MARK_TUCK, newTabBarLeft, newTabBarTop, newTabMarkBottom, newTabMarkLeft, newTabMarkTop, newTabOverlayBarTop, RECENT_TABS, recentTabsLayout, topAlignedCover } = await import("./newTabLayout.ts");
const { TOOLBAR_ROWS } = await import("../../lib/toolbarRow.ts");

const HEADING = 80;
const UNDER = TOOLBAR_ROWS.regular.height;
const BAR_WIDTH = 652;
const HEADING_GAP = 12;

test("the Incognito heading stays inside the page at the smallest window", () => {
  const top = newTabBarTop(400, 0, HEADING);
  assert.ok(headingTop(top, HEADING) >= 16, `the heading's top is ${headingTop(top, HEADING).toFixed(1)} pt`);
});

test("a tall window keeps the bar where it was", () => {
  assert.equal(newTabBarTop(900, 0, HEADING), newTabBarTop(900, 0));
  assert.equal(newTabBarTop(900, 0), 331);
});

test("the Half Dome mark rises from behind the bar, which covers the bottom eighth of it", () => {
  const barTop = newTabBarTop(900, 0);
  const markTop = newTabMarkTop(barTop);
  const markBottom = newTabMarkBottom(barTop);
  assert.equal(markBottom - markTop, MARK_SIZE.height, "the mark keeps its size");
  assert.equal(MARK_TUCK, MARK_SIZE.height / 8);
  assert.equal(markBottom - barTop, MARK_TUCK, "the bar overlaps the mark's bottom eighth");
  assert.equal(barTop - markTop, MARK_SHOWN, "seven eighths of the mark show above the bar");
  assert.ok(MARK_SHOWN > 0 && MARK_SHOWN < MARK_SIZE.height);
});

test("the mark stays centred over the bar at every page width", () => {
  for (const viewWidth of [720, 1000, 1140, 1590, 2400]) {
    const left = newTabBarLeft(viewWidth, BAR_WIDTH);
    assert.equal(newTabMarkLeft(viewWidth) + MARK_SIZE.width / 2, left + BAR_WIDTH / 2, `${viewWidth} pt`);
  }
});

test("the Incognito heading keeps its gap above the tucked mark", () => {
  for (const height of [400, 600, 900]) {
    const barTop = newTabBarTop(height, 0, HEADING);
    const headingBottom = headingTop(barTop, HEADING) + HEADING;
    assert.ok(headingBottom + HEADING_GAP <= newTabMarkTop(barTop), `${height} pt: the heading ends ${(newTabMarkTop(barTop) - headingBottom).toFixed(1)} pt above the mark`);
    assert.ok(barTop - MARK_ABOVE_BAR >= newTabMarkTop(barTop) - 5, "the room kept above the bar is the mark's shown part and a little headroom");
  }
});

test("in pageAndCommandBar mode the overlay bar takes the page bar's place, tucked over the mark the same way", () => {
  const card = { top: 0, height: 845, left: 244, width: 1140 };
  const pageBarTop = card.top + newTabBarTop(card.height, UNDER);
  const overlayTop = newTabOverlayBarTop(card, UNDER);
  assert.equal(overlayTop, pageBarTop);
  assert.equal(newTabMarkBottom(pageBarTop) - overlayTop, MARK_TUCK, "the overlay covers the mark's bottom eighth, as the page's bar does");
  assert.ok(newTabMarkTop(pageBarTop) < overlayTop, "the rest of the mark shows above the overlay");
  assert.ok(overlayTop + 120 < card.top + card.height, "results dropping from the bar still fit in the card");
});

const BAR_HEIGHT = 112;
const cardHeight = (width) => Math.round(width * 0.85);
const recent = (bar, pageHeight, count) => recentTabsLayout(bar, { barHeight: BAR_HEIGHT, pageHeight, count, cardHeight });
const rowOf = (layout) => ({ left: layout.left, right: layout.left + layout.shown * layout.cardWidth + (layout.shown - 1) * RECENT_TABS.between });

test("three recent tabs fill a row under the bar's resting height, edge to edge with the bar", () => {
  const bar = { x: 245, y: newTabBarTop(900, 0), width: BAR_WIDTH };
  const layout = recent(bar, 900, 5);
  assert.equal(layout.shown, 3, "never more than three");
  assert.equal(layout.top, bar.y + BAR_HEIGHT + RECENT_TABS.belowBar, "placed from the resting bar, so the suggestions drop over them instead of pushing them");
  assert.equal(layout.cardHeight, cardHeight(layout.cardWidth));
  const row = rowOf(layout);
  assert.ok(Math.abs(row.left - bar.x) < 1e-9 && Math.abs(row.right - (bar.x + bar.width)) < 1e-9, `the row spans ${row.left}–${row.right}, the bar ${bar.x}–${bar.x + bar.width}`);
  assert.ok(layout.top + layout.cardHeight <= 900 - RECENT_TABS.bottomMargin);
});

test("fewer recent tabs keep the card size and stay centred on the bar's column", () => {
  const bar = { x: 245, y: 331, width: BAR_WIDTH };
  const full = recent(bar, 900, 3);
  for (const count of [1, 2]) {
    const layout = recent(bar, 900, count);
    assert.equal(layout.shown, count);
    assert.equal(layout.cardWidth, full.cardWidth, "cards don't stretch to fill the row");
    const row = rowOf(layout);
    assert.ok(Math.abs((row.left + row.right) / 2 - (bar.x + bar.width / 2)) < 1e-9, `${count} card row is centred under the bar`);
  }
  assert.equal(recent(bar, 900, 0).shown, 0, "nothing to show, no section");
});

test("a narrow window shows only as many cards as fit beside each other, and they fill the bar's column", () => {
  for (const [width, shown] of [[3 * RECENT_TABS.minCardWidth + 2 * RECENT_TABS.between, 3], [3 * RECENT_TABS.minCardWidth + 2 * RECENT_TABS.between - 1, 2], [480, 2], [RECENT_TABS.minCardWidth + 40, 1], [RECENT_TABS.minCardWidth - 1, 0]]) {
    const bar = { x: 20, y: 331, width };
    const layout = recent(bar, 1400, 3);
    assert.equal(layout.shown, shown, `${width} pt bar`);
    if (!shown) continue;
    assert.ok(layout.cardWidth >= RECENT_TABS.minCardWidth, "cards never shrink below their smallest width");
    const row = rowOf(layout);
    assert.ok(Math.abs(row.left - bar.x) < 1e-9 && Math.abs(row.right - (bar.x + width)) < 1e-9, `${width} pt: the row spans ${row.left}–${row.right}, the bar ${bar.x}–${bar.x + width}`);
  }
});

test("a narrow window with fewer tabs than room centres the cards it has", () => {
  const bar = { x: 20, y: 331, width: 480 };
  const layout = recent(bar, 1400, 1);
  assert.equal(layout.shown, 1);
  assert.equal(layout.cardWidth, recent(bar, 1400, 3).cardWidth);
  const row = rowOf(layout);
  assert.ok(Math.abs((row.left + row.right) / 2 - (bar.x + bar.width / 2)) < 1e-9);
});

test("a window too short for the cards hides the section instead of squeezing it", () => {
  const bar = { x: 245, y: 331, width: BAR_WIDTH };
  const tall = recent(bar, 900, 3);
  const needed = tall.top + tall.cardHeight + RECENT_TABS.bottomMargin;
  assert.equal(recent(bar, needed, 3).shown, 3, "exactly enough room still shows them");
  assert.equal(recent(bar, needed - 1, 3).shown, 0, "a point short hides them all");
  assert.equal(recent({ ...bar, y: newTabBarTop(400, 0) }, 400, 3).shown, 0, "a 400 pt tall page has no room under the bar");
  assert.equal(recent({ ...bar, y: newTabBarTop(600, 0) }, 600, 3).shown, 3, "a 600 pt tall page has");
});

test("a page picture fills its preview from the top, cropping only the bottom or the sides", () => {
  const box = { width: 200, height: 125 };
  const tall = topAlignedCover({ width: 1100, height: 780 }, box);
  assert.deepEqual([tall.left, tall.top, tall.width], [0, 0, 200]);
  assert.ok(tall.height > box.height, "a taller page keeps its top and loses its bottom");
  const wide = topAlignedCover({ width: 1600, height: 500 }, box);
  assert.equal(wide.height, box.height);
  assert.ok(wide.width > box.width && Math.abs(wide.left + (wide.width - box.width) / 2) < 1e-9, "a wider page is cropped evenly at the sides");
  assert.deepEqual(topAlignedCover({ width: 0, height: 0 }, box), { left: 0, top: 0, width: 200, height: 125 }, "a picture without a size just fills the box");
});
