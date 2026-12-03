export const DIA_OFFSET = 1;
export const MARK_SIZE = { width: 132, height: 68 } as const;
export const MARK_TUCK = MARK_SIZE.height / 8;
export const MARK_SHOWN = MARK_SIZE.height - MARK_TUCK;
const MARK_HEADROOM = 4.1;
export const MARK_ABOVE_BAR = MARK_SHOWN + MARK_HEADROOM;
const HEADING_GAP_ABOVE_MARK = 12;
const HEADING_EDGE = 16;

const CENTRE_LIFT = 158;
const MIN_CENTRED_TOP = 100;
const BAR_DROP = 38;
const MIN_BAR_LEFT = 14;

export function newTabBarLeft(viewWidth: number, barWidth: number): number {
  return Math.max(viewWidth / 2 - barWidth / 2, MIN_BAR_LEFT) + DIA_OFFSET;
}

export function newTabOverlayBarLeft(card: { left: number; width: number }, barWidth: number): number {
  return card.left + newTabBarLeft(card.width, barWidth);
}

export function newTabBarTop(height: number, under: number, headingHeight = 0): number {
  const centred = Math.max((height - under) / 2 - CENTRE_LIFT, MIN_CENTRED_TOP) + BAR_DROP + DIA_OFFSET + under;
  return Math.max(centred, under + headingTopReserve(headingHeight));
}

export function newTabMarkLeft(viewWidth: number): number {
  return viewWidth / 2 + DIA_OFFSET - MARK_SIZE.width / 2;
}

export function newTabMarkTop(barTop: number): number {
  return barTop - MARK_SHOWN;
}

export function newTabMarkBottom(barTop: number): number {
  return barTop + MARK_TUCK;
}

export function newTabOverlayBarTop(card: { top: number; height: number }, under: number, headingHeight = 0): number {
  return card.top + newTabBarTop(card.height, under, headingHeight);
}

function headingTopReserve(headingHeight: number): number {
  return headingHeight ? HEADING_EDGE + headingHeight + HEADING_GAP_ABOVE_MARK + MARK_ABOVE_BAR : 0;
}

export function headingTop(barTop: number, headingHeight: number): number {
  return barTop - MARK_ABOVE_BAR - HEADING_GAP_ABOVE_MARK - headingHeight;
}

export const RECENT_TABS = { belowBar: 24, bottomMargin: 24, between: 12, minCardWidth: 168, most: 3 } as const;

export type RecentTabsLayout = { left: number; top: number; cardWidth: number; cardHeight: number; shown: number };

export function recentTabsLayout(
  bar: { x: number; y: number; width: number },
  { barHeight, pageHeight, count, cardHeight }: { barHeight: number; pageHeight: number; count: number; cardHeight: (cardWidth: number) => number },
): RecentTabsLayout {
  const { belowBar, bottomMargin, between, minCardWidth, most } = RECENT_TABS;
  const slots = Math.max(0, Math.min(most, Math.floor((bar.width + between) / (minCardWidth + between))));
  const cardWidth = slots ? (bar.width - (slots - 1) * between) / slots : minCardWidth;
  const height = cardHeight(cardWidth);
  const top = bar.y + barHeight + belowBar;
  const shown = top + height <= pageHeight - bottomMargin ? Math.max(0, Math.min(count, slots)) : 0;
  const rowWidth = shown ? shown * cardWidth + (shown - 1) * between : 0;
  return { left: bar.x + (bar.width - rowWidth) / 2, top, cardWidth, cardHeight: height, shown };
}

export function topAlignedCover(picture: { width: number; height: number }, box: { width: number; height: number }) {
  if (!(picture.width > 0 && picture.height > 0)) return { left: 0, top: 0, width: box.width, height: box.height };
  const scale = Math.max(box.width / picture.width, box.height / picture.height);
  const width = picture.width * scale;
  return { left: (box.width - width) / 2, top: 0, width, height: picture.height * scale };
}
