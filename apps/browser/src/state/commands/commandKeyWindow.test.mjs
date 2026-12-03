import assert from "node:assert/strict";
import { test } from "node:test";
const { useBrowser } = await import("../browser/store.ts");
const { runCommand } = await import("./commands.ts");
const { commandTarget } = await import("./commandTarget.ts");
const { windows } = await import("../../test-native/shell.ts");

const S = () => useBrowser.getState();
const user = { consent: null };
const NOT_ASKED = "nothing asked";

function mainWindow() {
  S().hydrate({});
  const w = S().createWindow({ url: "https://example.com/" });
  S().setFocusedWindow(w);
  windows.focused = NOT_ASKED;
  return w;
}

test("⌘T pressed while Settings is key opens the tab in the browser window and makes that window key", () => {
  const w = mainWindow();
  const tabsBefore = S().windows[w].tabIds.length;
  runCommand({ command: "newTab", arg: null, windowId: "settings" }, { user });
  assert.equal(windows.focused, w);
  const panel = S().windowUi[w]?.panel;
  assert.ok(S().windows[w].tabIds.length > tabsBefore || panel?.newTab, "a new tab or the new-tab bar opened in the browser window");
});

test("⌘L pressed while Settings or Import is key opens the command bar in the browser window and makes it key", () => {
  for (const utility of ["settings", "import"]) {
    const w = mainWindow();
    runCommand({ command: "focusCommandBar", arg: null, windowId: utility }, { user });
    assert.equal(windows.focused, w, `from ${utility}`);
    assert.equal(S().windowUi[w]?.panel.open, true, `from ${utility}`);
  }
});

for (const [command, opens] of [
  ["newTabInGroup", "a new tab in the group"],
  ["openSplitPane", "a split pane with a New Tab"],
  ["searchTabs", "the sidebar's search field"],
  ["renameTab", "the tab's rename field"],
  ["clearBrowsingData", "History's Clear Browsing Data dialog"],
]) {
  test(`${command} pressed while Settings is key opens ${opens} in the browser window and makes that window key`, () => {
    const w = mainWindow();
    assert.equal(commandTarget(S(), command, "settings").needsKeyWindow, true);
    assert.equal(commandTarget(S(), command, "settings").fromOtherWindow, true);
    runCommand({ command, arg: null, windowId: "settings" }, { user });
    assert.equal(windows.focused, w);
    windows.focused = NOT_ASKED;
    runCommand({ command, arg: null, windowId: w }, { user });
    assert.equal(windows.focused, w);
  });
}

test("a focus-moving command with no key window of ours makes the target browser window key", () => {
  const w = mainWindow();
  runCommand({ command: "newTab", arg: null, windowId: null }, { user });
  assert.equal(windows.focused, w);
});

test("⌘T in the browser window itself still makes that window key, since a window we don't track can hold the keyboard", () => {
  const w = mainWindow();
  assert.equal(commandTarget(S(), "newTab", w).fromOtherWindow, false);
  runCommand({ command: "newTab", arg: null, windowId: w }, { user });
  assert.equal(windows.focused, w);
});

test("⌘F in Settings stays in Settings' own search", () => {
  mainWindow();
  runCommand({ command: "findInPage", arg: null, windowId: "settings" }, { user });
  assert.equal(windows.focused, NOT_ASKED);
});

test("commands that leave keyboard focus alone never change the key window from Settings", () => {
  const w = mainWindow();
  assert.equal(commandTarget(S(), "reload", "settings").needsKeyWindow, false);
  runCommand({ command: "toggleSidebar", arg: null, windowId: "settings" }, { user });
  assert.equal(windows.focused, NOT_ASKED);
  assert.equal(commandTarget(S(), "newTab", w).needsKeyWindow, true);
});

test("automations and the control socket open tabs without taking the key window", () => {
  const w = mainWindow();
  runCommand({ command: "newTab", arg: null, windowId: null });
  runCommand({ command: "focusCommandBar", arg: null, windowId: "settings" }, { mayWrite: () => true });
  assert.equal(windows.focused, NOT_ASKED);
  assert.equal(S().windowUi[w]?.panel.open, true);
});
