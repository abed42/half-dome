import { useMemo } from "react";
import { useBrowser, type BrowserState } from "../browser/store";
import { isIncognitoProfile, viewTabIds } from "../browser/model";
import type { Tab } from "../browser/types";
import { clickTab } from "../sidebar/actions";
import { notePageOverlay } from "../telemetry/usage";
import { useStoreWhile } from "./tabWatch";

export const NEW_TAB_RECENTS = 3;

const offeredOnNewTab = (tab: Tab | undefined, newTabId: string): tab is Tab =>
  !!tab && tab.id !== newTabId && !tab.unseen && !!(tab.url || tab.pinnedUrl) && !isIncognitoProfile(tab.profileId);

export function newTabRecentTabIds(s: BrowserState, windowId: string, newTabId: string, most = NEW_TAB_RECENTS): string[] {
  const w = s.windows[windowId];
  if (!w || w.kind === "private" || isIncognitoProfile(w.profileId)) return [];
  return viewTabIds(s, windowId)
    .map((id) => s.tabs[id])
    .filter((tab): tab is Tab => offeredOnNewTab(tab, newTabId))
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
    .slice(0, most)
    .map((tab) => tab.id);
}

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

export function useNewTabRecentTabIds(windowId: string, newTabId: string, live: boolean): string[] {
  const read = useMemo(() => {
    let seen: { tabs: BrowserState["tabs"]; windows: BrowserState["windows"]; ids: string[] } | null = null;
    return (s: BrowserState) => {
      if (seen && seen.tabs === s.tabs && seen.windows === s.windows) return seen.ids;
      const ids = newTabRecentTabIds(s, windowId, newTabId);
      seen = { tabs: s.tabs, windows: s.windows, ids: seen && sameIds(seen.ids, ids) ? seen.ids : ids };
      return seen.ids;
    };
  }, [windowId, newTabId]);
  return useStoreWhile(useBrowser, live, read);
}

export function openNewTabRecent(windowId: string, tabId: string) {
  if (!useBrowser.getState().tabs[tabId]) return;
  notePageOverlay("newTabRecentTabOpened");
  clickTab(windowId, tabId);
}
