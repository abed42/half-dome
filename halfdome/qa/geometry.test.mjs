import assert from "node:assert/strict";
import test from "node:test";
import { bottom, centredOver, clearAbove, inOneRow, noneOverlap, overlapShare, rect, rowCentredUnder, rowSpan, sameColumn, tuckedBehind, within } from "./geometry.mjs";

const mark = { x: 704, y: 268.5, width: 132, height: 68 };
const pageBar = { x: 444, y: 328, width: 652, height: 112 };

test("a command bar opened in place of the page's bar passes", () => {
  const commandBar = { x: 444.5, y: 328, width: 652, height: 300 };
  assert.ok(sameColumn(commandBar, pageBar));
  assert.ok(centredOver(mark, commandBar));
  assert.ok(tuckedBehind(mark, commandBar));
});

test("the mark tucked behind the bar by its bottom eighth passes; a gap or a mark half buried fails", () => {
  assert.equal(overlapShare(mark, pageBar), 0.125);
  assert.ok(tuckedBehind(mark, pageBar));
  assert.ok(tuckedBehind({ ...mark, y: mark.y + 2 }, pageBar), "a couple of points either way is still roughly an eighth");
  assert.equal(tuckedBehind({ ...mark, y: 248 }, pageBar), false, "the old 12 pt gap above the bar");
  assert.equal(tuckedBehind({ ...mark, y: pageBar.y - 34 }, pageBar), false, "half the mark behind the bar");
  assert.equal(tuckedBehind({ ...mark, height: 0 }, pageBar), false);
});

test("a command bar centred on the window beside a 190 pt sidebar fails", () => {
  const windowCentred = { x: 1360 / 2 - 652 / 2, y: 328, width: 652, height: 300 };
  assert.equal(sameColumn(windowCentred, pageBar), false);
  assert.equal(centredOver(mark, windowCentred), false);
});

test("a bar that rides up over the mark fails", () => {
  assert.equal(clearAbove(mark, { ...pageBar, y: mark.y + 20 }), false);
  assert.equal(tuckedBehind(mark, { ...pageBar, y: mark.y + 20 }), false);
});

test("within keeps results inside the window", () => {
  const window = { x: 0, y: 0, width: 1360, height: 860 };
  assert.ok(within({ x: 444, y: 328, width: 652, height: 400 }, window));
  assert.equal(within({ x: 444, y: 328, width: 652, height: 700 }, window), false);
});

test("rect describes a frame, or says it's missing", () => {
  assert.equal(rect({ x: 1, y: 2.25, width: 3, height: 4 }), "x 1.0 y 2.3 w 3.0 h 4.0");
  assert.equal(rect(null), "missing");
});

const cardsUnder = (bar, { count = 3, width = 209.3, gap = 12, top = bottom(bar) + 24, height = 178 } = {}) => {
  const left = bar.x + (bar.width - (count * width + (count - 1) * gap)) / 2;
  return Array.from({ length: count }, (_, i) => ({ x: left + i * (width + gap), y: top, width, height }));
};

test("three recent-tab cards in a row under the bar, centred on its column, pass", () => {
  const cards = cardsUnder(pageBar);
  assert.ok(inOneRow(cards));
  assert.ok(noneOverlap(cards));
  assert.ok(rowCentredUnder(cards, pageBar));
  const row = rowSpan(cards);
  assert.ok(Math.abs(row.x - pageBar.x) < 0.5 && Math.abs(row.width - pageBar.width) < 0.5, "three cards span the bar");
  assert.ok(rowCentredUnder(cardsUnder(pageBar, { count: 2 }), pageBar), "two cards centred under it pass too");
});

test("cards that overlap the bar, sit off centre, overlap each other or step out of line fail", () => {
  assert.equal(rowCentredUnder(cardsUnder(pageBar, { top: bottom(pageBar) - 20 }), pageBar), false, "tucked under the bar");
  assert.equal(rowCentredUnder(cardsUnder(pageBar).map((c) => ({ ...c, x: c.x + 30 })), pageBar), false, "off centre");
  assert.equal(rowCentredUnder(cardsUnder(pageBar, { gap: -20 }), pageBar), false, "overlapping each other");
  const stepped = cardsUnder(pageBar);
  stepped[1] = { ...stepped[1], y: stepped[1].y + 10 };
  assert.equal(inOneRow(stepped), false);
  assert.equal(rowCentredUnder(stepped, pageBar), false, "out of line");
  assert.equal(rowCentredUnder([], pageBar), false, "no cards");
});
