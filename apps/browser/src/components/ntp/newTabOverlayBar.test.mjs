import assert from "node:assert/strict";
import { test } from "node:test";
const { DIA_OFFSET, newTabBarLeft, newTabOverlayBarLeft } = await import("./newTabLayout.ts");

const BAR_WIDTH = 652;
const MARK_WIDTH = 132;

test("beside a left sidebar the New Tab command bar opens under the mark, not at the window's centre", () => {
  const windowWidth = 1990;
  const card = { left: 400, width: 1590 };
  const overlayLeft = newTabOverlayBarLeft(card, BAR_WIDTH);
  const markCentre = card.left + card.width / 2 + DIA_OFFSET - MARK_WIDTH / 2 + MARK_WIDTH / 2;
  const windowCentredLeft = windowWidth / 2 - BAR_WIDTH / 2;
  assert.equal(overlayLeft, card.left + newTabBarLeft(card.width, BAR_WIDTH), "the overlay replaces the page's own bar in place");
  assert.equal(overlayLeft + BAR_WIDTH / 2, markCentre, "the overlay is centred under the mark");
  assert.ok(overlayLeft - windowCentredLeft > 150, `centring on the window put the bar ${overlayLeft - windowCentredLeft} pt left of the mark`);
});

test("with the sidebar on the right the overlay still centres on the page", () => {
  const card = { left: 0, width: 1500 };
  assert.equal(newTabOverlayBarLeft(card, BAR_WIDTH) + BAR_WIDTH / 2, card.width / 2 + DIA_OFFSET);
});

test("a page narrower than the bar keeps the overlay inside the page", () => {
  const card = { left: 300, width: 500 };
  assert.ok(newTabOverlayBarLeft(card, 480) >= card.left + 14);
});
