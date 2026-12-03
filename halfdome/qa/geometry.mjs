export const TOLERANCE = 1.5;

export const centreX = (r) => r.x + r.width / 2;

export const bottom = (r) => r.y + r.height;

export function sameColumn(a, b, tolerance = TOLERANCE) {
  return Math.abs(a.x - b.x) <= tolerance && Math.abs(a.width - b.width) <= tolerance;
}

export function centredOver(upper, lower, tolerance = TOLERANCE) {
  return Math.abs(centreX(upper) - centreX(lower)) <= tolerance;
}

export function clearAbove(upper, lower, tolerance = TOLERANCE) {
  return bottom(upper) <= lower.y + tolerance;
}

export const TUCK = { share: 0.125, slack: 0.05 };

export const overlapShare = (upper, lower) => (bottom(upper) - lower.y) / upper.height;

export function tuckedBehind(upper, lower, { share = TUCK.share, slack = TUCK.slack } = {}) {
  return upper.height > 0 && Math.abs(overlapShare(upper, lower) - share) <= slack;
}

export function within(inner, outer, tolerance = TOLERANCE) {
  return (
    inner.x >= outer.x - tolerance &&
    inner.y >= outer.y - tolerance &&
    inner.x + inner.width <= outer.x + outer.width + tolerance &&
    bottom(inner) <= bottom(outer) + tolerance
  );
}

export function rowSpan(rects) {
  const left = Math.min(...rects.map((r) => r.x));
  const top = Math.min(...rects.map((r) => r.y));
  return { x: left, y: top, width: Math.max(...rects.map((r) => r.x + r.width)) - left, height: Math.max(...rects.map(bottom)) - top };
}

export function inOneRow(rects, tolerance = TOLERANCE) {
  return rects.length > 0 && rects.every((r) => Math.abs(r.y - rects[0].y) <= tolerance && Math.abs(r.height - rects[0].height) <= tolerance);
}

const apart = (a, b, tolerance) => a.x + a.width <= b.x + tolerance || b.x + b.width <= a.x + tolerance || bottom(a) <= b.y + tolerance || bottom(b) <= a.y + tolerance;

export function noneOverlap(rects, tolerance = TOLERANCE) {
  return rects.every((a, i) => rects.slice(i + 1).every((b) => apart(a, b, tolerance)));
}

export function rowCentredUnder(cards, bar, tolerance = TOLERANCE) {
  if (!inOneRow(cards, tolerance) || !noneOverlap(cards, tolerance)) return false;
  const row = rowSpan(cards);
  return clearAbove(bar, row, tolerance) && centredOver(row, bar, tolerance) && row.x >= bar.x - tolerance && row.x + row.width <= bar.x + bar.width + tolerance;
}

export function rect(r) {
  return r ? `x ${r.x.toFixed(1)} y ${r.y.toFixed(1)} w ${r.width.toFixed(1)} h ${r.height.toFixed(1)}` : "missing";
}
