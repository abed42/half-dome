import { memo, useMemo, useSyncExternalStore } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { HoverFill, lineHeight, radius, Text, useHover, useTheme, useTooltip } from "../ui";
import { useTab, useTabLive } from "../../state/browser/hooks";
import { tabTitle } from "../../state/browser/model";
import { lastPicture, onPicturesChanged } from "../../state/tabs/tabPictures";
import { openNewTabRecent, useNewTabRecentTabIds } from "../../state/tabs/newTabRecents";
import { pageHostLabel } from "../../lib/url";
import { TabIcon } from "../sidebar/TabIcon";
import { NtpCardSurface } from "./NtpCard";
import { RECENT_TABS, recentTabsLayout, topAlignedCover } from "./newTabLayout";
import { RECENT_TAB, recentTabCardHeight, recentTabShotFill, recentTabShotHeight, recentTabShotRadius, useNtpColors } from "./tokens";

type Bar = { x: number; y: number; width: number };

export function RecentTabs({ windowId, tabId, bar, barHeight, pageHeight, live }: { windowId: string; tabId: string; bar: Bar; barHeight: number; pageHeight: number; live: boolean }) {
  const ids = useNewTabRecentTabIds(windowId, tabId, live);
  const layout = recentTabsLayout(bar, { barHeight, pageHeight, count: ids.length, cardHeight: recentTabCardHeight });
  if (!layout.shown) return null;
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: layout.left, top: layout.top, flexDirection: "row", gap: RECENT_TABS.between }}>
      {ids.slice(0, layout.shown).map((id) => (
        <RecentTabCard key={id} tabId={id} windowId={windowId} width={layout.cardWidth} height={layout.cardHeight} />
      ))}
    </View>
  );
}

const RecentTabCard = memo(function RecentTabCard({ tabId, windowId, width, height }: { tabId: string; windowId: string; width: number; height: number }) {
  const theme = useTheme();
  const colors = useNtpColors();
  const tab = useTab(tabId);
  const themeColor = useTabLive(tabId, (live) => live.themeColor);
  const picture = useSyncExternalStore(onPicturesChanged, () => lastPicture(tabId));
  const pictureData = picture?.data;
  const source = useMemo(() => (pictureData ? { uri: `data:image/jpeg;base64,${pictureData}` } : null), [pictureData]);
  const { hovered, hoverProps } = useHover();
  const title = tab ? tabTitle(tab) : "";
  const tooltip = useTooltip(title);
  if (!tab) return null;
  const url = tab.url || tab.pinnedUrl || "";
  const host = pageHostLabel(url);
  const shot = { width: width - 2 * RECENT_TAB.inset, height: recentTabShotHeight(width) };
  const shotRadius = recentTabShotRadius();
  const placed = picture ? topAlignedCover({ width: picture.frame[2], height: picture.frame[3] }, shot) : null;
  return (
    <View {...hoverProps} style={{ width, height }}>
      <NtpCardSurface />
      <HoverFill shown={hovered} color={theme.rowHover} radius={radius.panel} />
      <Pressable
        onPress={() => openNewTabRecent(windowId, tabId)}
        tooltip={tooltip}
        accessibilityRole="button"
        accessibilityLabel={host ? `${title}, ${host}` : title}
        style={{ flex: 1, padding: RECENT_TAB.inset }}
      >
        <View
          style={{
            width: shot.width,
            height: shot.height,
            borderRadius: shotRadius,
            overflow: "hidden",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: recentTabShotFill(colors, url ? themeColor : null),
          }}
        >
          {source && placed ? (
            <Image source={source} resizeMode="cover" style={{ position: "absolute", ...placed }} />
          ) : (
            <TabIcon tabId={tabId} url={url} favicon={tab.favicon} icon={tab.customIcon} profileId={tab.profileId} size={RECENT_TAB.fallbackIcon} />
          )}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: shotRadius, borderWidth: RECENT_TAB.ring, borderColor: colors.shotRing }]} />
        </View>
        <View style={{ flexDirection: "row", gap: RECENT_TAB.iconGap, marginTop: RECENT_TAB.labelTop, paddingHorizontal: RECENT_TAB.labelSide - RECENT_TAB.inset }}>
          <View style={{ width: RECENT_TAB.icon, height: lineHeight.small, alignItems: "center", justifyContent: "center" }}>
            <TabIcon tabId={tabId} url={url} favicon={tab.favicon} icon={tab.customIcon} profileId={tab.profileId} size={RECENT_TAB.icon} />
          </View>
          <View style={{ flex: 1 }}>
            <Text size="small" weight="medium" lines={1} style={{ color: colors.title, lineHeight: lineHeight.small }}>
              {title}
            </Text>
            {host ? (
              <Text size="caption" lines={1} style={{ color: colors.body, lineHeight: lineHeight.caption, marginTop: RECENT_TAB.hostGap }}>
                {host}
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>
    </View>
  );
});
