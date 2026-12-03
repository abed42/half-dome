import assert from "node:assert/strict";
import { test } from "node:test";
const { enableHalfDomeDefaults } = await import("../settings/halfDomeDefaults.ts");
enableHalfDomeDefaults();
const { useBrowser } = await import("../browser/store.ts");
const model = await import("../browser/model.ts");
const { closeNewTabBar, openFromNewTabBar, openNewTabOrBar, toggleNewTabBar } = await import("./newTabBar.ts");
const { hiddenEmptyCard, newTabOpensBar, newTabSkipsPage } = await import("./newTabBarPolicy.ts");
const { sidebarEntries } = await import("../sidebar/entries.ts");
const { forgetListSpots } = await import("../sidebar/movePinned.ts");
const { settingsSnapshot } = await import("../telemetry/settingsSnapshot.ts");
const { DEFAULT_SETTINGS } = await import("../settings/settings.ts");

const S = () => useBrowser.getState();
const reset = (newTabOpens) => {
  S().hydrate({});
  S().updateSettings({ newTabOpens, newTabPosition: "bottom", cmdClickCreatesTabGroup: false, minimalismMode: false });
  forgetListSpots();
};
const urlOf = (id) => S().tabs[id]?.url;
const panel = (w) => S().windowUi[w]?.panel ?? { open: false };
const showsTab = (w, id) => sidebarEntries(S(), w).list.includes(`t:${id}`);

function windowWith(...hosts) {
  const w = S().createWindow({ url: `https://${hosts[0]}.com/` });
  const ids = [S().windows[w].tabIds[0]];
  for (const h of hosts.slice(1)) ids.push(S().newTab(w, { url: `https://${h}.com/` }));
  S().activate(ids[0]);
  return { w, ids };
}

test("Half Dome's default opens the New Tab page and the command bar", () => {
  assert.equal(DEFAULT_SETTINGS.newTabOpens, "pageAndCommandBar");
  stubHydrate();
  assert.equal(S().settings.newTabOpens, "pageAndCommandBar");
  assert.ok(newTabOpensBar(S()));
  assert.ok(!newTabSkipsPage(S()));
});

function stubHydrate() {
  S().hydrate({});
}

test("New Tab page: ⌘T creates a visible empty tab and never opens the bar", () => {
  reset("page");
  const { w, ids } = windowWith("a");
  assert.ok(!newTabOpensBar(S()));
  assert.ok(!newTabSkipsPage(S()));
  assert.equal(toggleNewTabBar(w), false);
  const id = openNewTabOrBar(w);
  assert.equal(typeof id, "string");
  assert.equal(urlOf(id), "");
  assert.equal(panel(w).open, false);
  assert.ok(showsTab(w, id), "the New Tab page tab stays in the sidebar");
  assert.ok(!hiddenEmptyCard(S(), S().tabs[id]));
  assert.equal(S().windows[w].tabIds.length, ids.length + 1);
});

test("Command bar: ⌘T opens the bar over the current page and hides empty cards", () => {
  reset("commandBar");
  const { w, ids: [a] } = windowWith("a", "b");
  assert.ok(newTabOpensBar(S()));
  assert.ok(newTabSkipsPage(S()));
  const before = S().windows[w].tabIds.length;
  assert.equal(openNewTabOrBar(w), true);
  assert.deepEqual(panel(w), { open: true, initialText: "", newTab: { kind: "list" } });
  assert.equal(S().windows[w].tabIds.length, before);
  assert.equal(model.activeTabId(S(), w), a);
  const blank = S().newTab(w);
  assert.ok(hiddenEmptyCard(S(), S().tabs[blank]));
  assert.ok(!showsTab(w, blank), "empty cards stay out of the sidebar");
  closeNewTabBar(w);
  assert.equal(panel(w).open, false);
});

test("New Tab page and command bar: ⌘T creates a page tab, opens the bar into it, and keeps it in the sidebar", () => {
  reset("pageAndCommandBar");
  const { w } = windowWith("a", "b");
  assert.ok(newTabOpensBar(S()));
  assert.ok(!newTabSkipsPage(S()));
  assert.equal(toggleNewTabBar(w), false, "command-bar-only toggle stays off");
  const id = openNewTabOrBar(w);
  assert.equal(typeof id, "string");
  assert.equal(urlOf(id), "");
  assert.equal(model.activeTabId(S(), w), id);
  assert.deepEqual(panel(w), { open: true, initialText: "", newTab: { kind: "into", tabId: id } });
  assert.ok(showsTab(w, id));
  assert.ok(!hiddenEmptyCard(S(), S().tabs[id]));
  openFromNewTabBar(w, panel(w).newTab, "https://typed.com/");
  assert.equal(urlOf(id), "https://typed.com/");
  assert.equal(panel(w).open, false);
  assert.equal(model.activeTabId(S(), w), id);
});

test("New Tab page and command bar: Esc closes the bar and leaves the empty New Tab page", () => {
  reset("pageAndCommandBar");
  const { w } = windowWith("a");
  const id = openNewTabOrBar(w);
  assert.equal(panel(w).open, true);
  closeNewTabBar(w);
  assert.equal(panel(w).open, false);
  assert.equal(urlOf(id), "");
  assert.equal(model.activeTabId(S(), w), id);
  assert.ok(showsTab(w, id));
});

test("minimalism mode still forces Command bar over every choice", () => {
  for (const choice of ["page", "commandBar", "pageAndCommandBar"]) {
    reset(choice);
    S().updateSettings({ minimalismMode: true });
    assert.ok(newTabSkipsPage(S()), choice);
    assert.ok(newTabOpensBar(S()), choice);
    const { w } = windowWith("a");
    assert.equal(openNewTabOrBar(w), true);
    assert.equal(panel(w).open, true);
    assert.equal(S().settings.newTabOpens, choice);
  }
});

test("the daily settings snapshot sends all three newTabOpens values", () => {
  for (const value of ["page", "commandBar", "pageAndCommandBar"]) {
    const snap = settingsSnapshot({ ...DEFAULT_SETTINGS, newTabOpens: value });
    assert.equal(snap.setting_newTabOpens, value);
  }
  assert.equal(settingsSnapshot(DEFAULT_SETTINGS).setting_newTabOpens, "pageAndCommandBar");
  assert.equal(settingsSnapshot(DEFAULT_SETTINGS).default_newTabOpens, "page");
});
