import assert from "node:assert/strict";
import { test } from "node:test";
const { useBrowser } = await import("../browser/store.ts");
const { NEW_TAB_RECENTS, newTabRecentTabIds } = await import("./newTabRecents.ts");

const S = () => useBrowser.getState();
const patch = (id, fields) => useBrowser.setState((s) => ({ tabs: { ...s.tabs, [id]: { ...s.tabs[id], ...fields } } }));

function windowWith(urls, kind) {
  S().hydrate({});
  const w = S().createWindow(kind ? { kind, url: urls[0] } : { url: urls[0] });
  const ids = [S().windows[w].tabIds[0], ...urls.slice(1).map((url) => S().newTab(w, { url }))];
  ids.forEach((id, i) => patch(id, { lastActiveAt: 1000 + i * 10, unseen: undefined }));
  const newTab = S().newTab(w);
  patch(newTab, { lastActiveAt: 5000 });
  return { w, ids, newTab };
}

test("the New Tab page offers this window's most recently used tabs, newest first, three at most, never itself", () => {
  const { w, ids, newTab } = windowWith(["https://a.com/", "https://b.com/", "https://c.com/", "https://d.com/", "https://e.com/"]);
  assert.equal(NEW_TAB_RECENTS, 3);
  assert.deepEqual(newTabRecentTabIds(S(), w, newTab), [ids[4], ids[3], ids[2]]);
  patch(ids[0], { lastActiveAt: 9000 });
  assert.deepEqual(newTabRecentTabIds(S(), w, newTab), [ids[0], ids[4], ids[3]], "using a tab again moves it to the front");
  assert.deepEqual(newTabRecentTabIds(S(), w, newTab, 5), [ids[0], ids[4], ids[3], ids[2], ids[1]]);
});

test("other New Tab pages, tabs never looked at and other windows' tabs are left out", () => {
  const { w, ids, newTab } = windowWith(["https://a.com/", "https://b.com/", "https://c.com/"]);
  const blank = S().newTab(w);
  patch(blank, { lastActiveAt: 4000 });
  patch(ids[2], { unseen: true });
  const other = S().createWindow({ url: "https://elsewhere.com/" });
  patch(S().windows[other].tabIds[0], { lastActiveAt: 8000 });
  assert.deepEqual(newTabRecentTabIds(S(), w, newTab), [ids[1], ids[0]]);
});

test("a pinned tab back on its sleeping pinned address still counts by that address", () => {
  const { w, ids, newTab } = windowWith(["https://a.com/", "https://b.com/"]);
  patch(ids[0], { url: "", pin: { as: "row" }, pinnedUrl: "https://a.com/", lastActiveAt: 7000 });
  assert.deepEqual(newTabRecentTabIds(S(), w, newTab), [ids[0], ids[1]]);
});

test("a private window shows no recent tabs", () => {
  const { w, newTab } = windowWith(["https://a.com/", "https://b.com/"], "private");
  assert.equal(S().windows[w].kind, "private");
  assert.deepEqual(newTabRecentTabIds(S(), w, newTab), []);
});

test("an incognito profile's tabs are never offered", () => {
  const { w, ids, newTab } = windowWith(["https://a.com/", "https://b.com/"]);
  patch(ids[1], { profileId: "incognito:x@default" });
  assert.deepEqual(newTabRecentTabIds(S(), w, newTab), [ids[0]]);
  assert.deepEqual(newTabRecentTabIds(S(), "no-such-window", newTab), []);
});
