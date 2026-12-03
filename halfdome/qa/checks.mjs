import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { centredOver, centreX, clearAbove, overlapShare, rect, rowCentredUnder, rowSpan, sameColumn, TUCK, tuckedBehind, within } from "./geometry.mjs";

const MARK = { width: 132, height: 68 };
const APP_ICONS = ["Default", "Midnight", "Daylight", "Plum", "Ocean", "Mono", "Noir"];
const RECENT_PAGES = ["https://example.com/", "https://en.wikipedia.org/wiki/Half_Dome", "https://news.ycombinator.com/"];

export const HARNESS = `
globalThis.qa = {
  S: () => ac.store.getState(),
  window: () => qa.S().windowOrder[0],
  activeTab: (w) => {
    const win = qa.S().windows[w];
    return win.activeTabIds[win.profileId] ?? Object.values(win.activeTabIds)[0] ?? null;
  },
  frames: (n = 3) => new Promise((r) => {
    let k = n;
    const step = () => (k-- > 0 ? requestAnimationFrame(step) : r());
    step();
  }),
  until: (test, ms = 8000) => new Promise((r) => {
    const end = Date.now() + ms;
    const poll = () => {
      let v = false;
      try { v = test(); } catch (e) {}
      if (v) r(v);
      else if (Date.now() > end) r(false);
      else setTimeout(poll, 50);
    };
    poll();
  }),
  fibers: (name) => acPerf.findFibers(name, 50),
  host: (fiber) => {
    for (let f = fiber; f; f = f.child) {
      const s = f.stateNode;
      const h = s && s.canonical ? s.canonical.publicInstance : s;
      if (h && typeof h.measureInWindow === "function") return h;
    }
    return null;
  },
  measure: (fiber) => new Promise((r) => {
    const h = fiber ? qa.host(fiber) : null;
    if (!h) return r(null);
    h.measureInWindow((x, y, width, height) => r({ x, y, width, height }));
  }),
  find: (root, test) => {
    const stack = root ? [root.child] : [];
    while (stack.length) {
      const f = stack.pop();
      if (!f) continue;
      if (test(f)) return f;
      stack.push(f.sibling, f.child);
    }
    return null;
  },
  style: (f) => Object.assign({}, ...[f && f.memoizedProps ? f.memoizedProps.style : null].flat(Infinity).filter((s) => s && typeof s === "object")),
  newTabPage: (w) => {
    const tabId = qa.activeTab(w);
    const page = qa.fibers("NewTabPage").find((f) => f.memoizedProps.tabId === tabId) || null;
    if (!page) return Promise.resolve({ tabId, page: null, mark: null, bar: null });
    const mark = qa.find(page, (f) => {
      const s = qa.style(f);
      return !!f.memoizedProps && f.memoizedProps.source != null && s.width === ${MARK.width} && s.height === ${MARK.height};
    });
    const bar = qa.find(page, (f) => {
      const s = qa.style(f);
      return !!f.memoizedProps && typeof f.memoizedProps.onLayout === "function" && s.position === "absolute" && typeof s.left === "number" && s.width > 300;
    });
    return Promise.all([qa.measure(page), qa.measure(mark), qa.measure(bar)])
      .then(([pageRect, markRect, barRect]) => ({ tabId, page: pageRect, mark: markRect, bar: barRect }));
  },
  inside: (fiber, test) => {
    for (let f = fiber; f; f = f.return) if (test(f)) return true;
    return false;
  },
  openPages: (w, urls) => urls.reduce((chain, url) => chain.then((ids) => {
    const id = qa.S().newTab(w, { url });
    return qa.until(() => {
      const tab = qa.S().tabs[id];
      return !!tab && tab.page.kind === "loaded" && !!tab.title && tab.title !== url;
    }, 20000).then(() => new Promise((r) => setTimeout(r, 2500))).then(() => [...ids, id]);
  }), Promise.resolve([])),
  recentTabs: (w) => qa.newTabPage(w).then((page) => {
    const cards = qa.fibers("RecentTabCard").filter((f) => qa.inside(f, (p) => p.memoizedProps && p.memoizedProps.tabId === page.tabId && p.memoizedProps.toolbar !== undefined));
    const pictured = (f) => !!qa.find(f, (c) => {
      const source = c.memoizedProps && c.memoizedProps.source;
      return !!source && typeof source.uri === "string" && source.uri.startsWith("data:image/jpeg") && qa.style(c).width > 64;
    });
    const fallback = (f) => !!qa.find(f, (c) => !!c.memoizedProps && c.memoizedProps.size === 32 && typeof c.memoizedProps.url === "string");
    return Promise.all(cards.map((f) => qa.measure(f).then((rect) => ({ rect, tabId: f.memoizedProps.tabId, picture: pictured(f), fallback: fallback(f) }))))
      .then((list) => ({ ...page, cards: list.sort((a, b) => a.rect.x - b.rect.x) }));
  }),
  pressRecentTab: (tabId) => {
    const card = qa.fibers("RecentTabCard").find((f) => f.memoizedProps.tabId === tabId);
    const press = card && qa.find(card, (c) => !!c.memoizedProps && typeof c.memoizedProps.onPress === "function");
    if (!press) return false;
    press.memoizedProps.onPress();
    return true;
  },
  commandBarOpen: () => qa.fibers("PanelBox").length > 0,
  commandBar: () => {
    const box = qa.fibers("PanelBox")[0] || null;
    return box ? qa.measure(box).then((r) => ({ frame: box.memoizedProps.frame, rect: r })) : Promise.resolve(null);
  },
  commandBarInput: () => {
    const id = ac.omnibox.ids().find((i) => !i.endsWith(":hero"));
    return id ? ac.omnibox.get(id) : null;
  },
  closeCommandBar: () => {
    const input = qa.commandBarInput();
    if (input && qa.commandBarOpen()) input.key("Escape");
    return qa.until(() => !qa.commandBarOpen(), 3000).then(() => qa.frames(3)).then(() => !qa.commandBarOpen());
  },
  settle: (read, ok, ms = 4000) => new Promise((resolve) => {
    const end = Date.now() + ms;
    const step = () => read().then((v) => (ok(v) || Date.now() > end ? resolve(v) : setTimeout(step, 100)));
    step();
  }),
  openCommandBar: (w) => {
    ac.runCommand({ command: "newTab", windowId: w });
    return qa.until(qa.commandBarOpen, 8000).then(() => qa.frames(6)).then(() => qa.commandBarOpen());
  },
};
return true;`;

const tucked = (mark, bar) => `${(overlapShare(mark, bar) * 100).toFixed(0)}% of the mark (${rect(mark)}) is behind the bar (${rect(bar)}), expected about ${TUCK.share * 100}%`;

const UNDER_MARK = (t, page, bar) => {
  t.expect(bar && bar.rect, "⌘T opened no command bar");
  t.expect(page && page.bar && page.mark, `no New Tab page behind the command bar (${JSON.stringify(page)})`);
  t.expect(sameColumn(bar.rect, page.bar), `the command bar (${rect(bar.rect)}) isn't where the page's bar was (${rect(page.bar)})`);
  t.expect(centredOver(page.mark, bar.rect), `the command bar's centre ${centreX(bar.rect).toFixed(1)} isn't under the mark's ${centreX(page.mark).toFixed(1)}`);
  t.expect(tuckedBehind(page.mark, bar.rect), `command bar: ${tucked(page.mark, bar.rect)}`);
};

export const CHECKS = [
  {
    name: "starts-on-new-tab-page",
    title: "Starts on the New Tab page",
    async run(t) {
      const r = await t.ac(`return qa.until(() => qa.fibers("NewTabPage").length > 0, 30000).then((shown) => ({ shown: !!shown, windows: qa.S().windowOrder.length, tabs: Object.keys(qa.S().tabs).length }));`, 40_000);
      await t.shot("start");
      t.expect(r.windows === 1, `${r.windows} windows open, expected 1`);
      t.expect(r.shown, "no New Tab page within 30 s");
      return `${r.windows} window, ${r.tabs} tab, New Tab page shown`;
    },
  },
  {
    name: "half-dome-defaults",
    title: "Half Dome's layout defaults are in force",
    async run(t) {
      const s = await t.ac(`const s = qa.S().settings; return { addressBar: s.addressBar, sidebarSide: s.sidebarSide, newTabOpens: s.newTabOpens };`);
      t.expect(s.addressBar === "sidebar", `the address bar is "${s.addressBar}", expected "sidebar"`);
      t.expect(s.sidebarSide === "left", `the sidebar is on the ${s.sidebarSide}, expected left`);
      t.expect(s.newTabOpens === "pageAndCommandBar", `⌘T opens "${s.newTabOpens}", expected "pageAndCommandBar"`);
      return `address bar ${s.addressBar}, sidebar ${s.sidebarSide}, ⌘T ${s.newTabOpens}`;
    },
  },
  {
    name: "mark-tucked-behind-bar",
    title: "The Half Dome mark rises from behind the page's bar, centred, with its bottom eighth tucked under it",
    async run(t) {
      const g = await t.ac(`return qa.newTabPage(qa.window());`);
      t.expect(g.page && g.mark && g.bar, `couldn't measure the New Tab page (${JSON.stringify(g)})`);
      t.expect(centredOver(g.mark, g.bar), `the mark's centre ${centreX(g.mark).toFixed(1)} isn't over the bar's ${centreX(g.bar).toFixed(1)}`);
      t.expect(tuckedBehind(g.mark, g.bar), tucked(g.mark, g.bar));
      return `mark ${rect(g.mark)} · bar ${rect(g.bar)} · ${(overlapShare(g.mark, g.bar) * 100).toFixed(0)}% tucked`;
    },
  },
  {
    name: "cmd-t-under-mark",
    title: "⌘T opens the command bar in place of the page's bar, tucked over the mark like the bar",
    async run(t) {
      const r = await t.ac(`const w = qa.window();
        return qa.openCommandBar(w).then(() => Promise.all([qa.newTabPage(w), qa.commandBar()])).then(([page, bar]) => ({ page, bar }));`);
      await t.shot("open");
      UNDER_MARK(t, r.page, r.bar);
      return `command bar ${rect(r.bar.rect)} · page bar ${rect(r.page.bar)}`;
    },
  },
  {
    name: "typing-shows-results",
    title: "Typing lists results inside the window, and Escape closes the command bar",
    async run(t) {
      const typed = await t.ac(`const w = qa.window();
        return qa.openCommandBar(w).then(() => {
          const input = qa.commandBarInput();
          if (!input) return { error: "no command bar input among " + ac.omnibox.ids().join(", ") };
          input.type("half dome");
          return qa.until(() => qa.fibers("SuggestionRow").length > 0, 8000).then(() => qa.frames(6)).then(() => qa.commandBar())
            .then((bar) => ({ rows: qa.fibers("SuggestionRow").length, bar, frame: qa.S().windows[w].frame }));
        });`);
      await t.shot("typed");
      t.expect(!typed.error, typed.error);
      t.expect(typed.rows > 0, "typing \"half dome\" listed no results");
      const windowRect = { x: 0, y: 0, width: typed.frame[2], height: typed.frame[3] };
      t.expect(within(typed.bar.rect, windowRect), `the results (${rect(typed.bar.rect)}) run outside the ${typed.frame[2]}×${typed.frame[3]} window`);
      const closed = await t.ac(`return qa.closeCommandBar();`);
      t.expect(closed, "Escape left the command bar open");
      return `${typed.rows} results, command bar ${rect(typed.bar.rect)}, Escape closed it`;
    },
  },
  {
    name: "sidebar-hidden-cmd-t",
    title: "With the sidebar hidden, ⌘T still opens under the mark",
    async run(t) {
      const r = await t.ac(`const w = qa.window();
        return qa.newTabPage(w).then((before) => {
          ac.runCommand({ command: "toggleSidebar", windowId: w });
          return qa.settle(() => qa.newTabPage(w), (p) => !!p.page && p.page.width > before.page.width + 100)
            .then((after) => qa.openCommandBar(w).then(() => Promise.all([qa.newTabPage(w), qa.commandBar()]))
              .then(([page, bar]) => ({ before: before.page, after: after.page, page, bar })));
        });`);
      await t.shot("open");
      const restored = await t.ac(`const w = qa.window();
        return qa.closeCommandBar().then(() => qa.newTabPage(w)).then((hidden) => {
          ac.runCommand({ command: "toggleSidebar", windowId: w });
          return qa.settle(() => qa.newTabPage(w), (p) => !!p.page && p.page.width < hidden.page.width - 100).then((p) => !!p.page && p.page.width < hidden.page.width - 100);
        });`);
      t.expect(r.before && r.after && r.after.width > r.before.width + 100, `hiding the sidebar didn't widen the page (${rect(r.before)} → ${rect(r.after)})`);
      UNDER_MARK(t, r.page, r.bar);
      t.expect(restored, "showing the sidebar again didn't narrow the page back");
      return `page ${r.before.width.toFixed(0)} → ${r.after.width.toFixed(0)} pt wide · command bar ${rect(r.bar.rect)} · page bar ${rect(r.page.bar)}`;
    },
  },
  {
    name: "dark-appearance",
    title: "Dark appearance still shows the mark rising from behind the bar",
    async run(t) {
      const g = await t.ac(`qa.S().updateSettings({ appearance: "dark" });
        return qa.frames(12).then(() => qa.newTabPage(qa.window()));`);
      await t.shot("dark");
      await t.ac(`qa.S().updateSettings({ appearance: "auto" }); return qa.frames(4).then(() => true);`);
      t.expect(g.mark && g.bar, `couldn't measure the dark New Tab page (${JSON.stringify(g)})`);
      t.expect(centredOver(g.mark, g.bar) && tuckedBehind(g.mark, g.bar), `dark: ${tucked(g.mark, g.bar)}`);
      return `mark ${rect(g.mark)} · bar ${rect(g.bar)}`;
    },
  },
  {
    name: "recent-tabs-under-bar",
    title: "A New Tab page shows this window's three most recent tabs as cards in a row under the bar, centred and clear of it",
    async run(t) {
      const r = await t.ac(`const w = qa.window();
        return qa.openPages(w, ${JSON.stringify(RECENT_PAGES)}).then((ids) => {
          qa.S().newTab(w);
          return qa.until(() => qa.fibers("RecentTabCard").length >= 3, 10000).then(() => qa.frames(12)).then(() => qa.recentTabs(w)).then((page) => ({ ids, page }));
        });`, 120_000);
      await t.shot("light");
      const cards = r.page.cards;
      t.expect(cards.length === 3, `${cards.length} recent tab cards, expected 3 (${JSON.stringify(r.page)})`);
      t.expect(r.page.bar, "couldn't measure the New Tab page's bar");
      const resting = { ...r.page.bar, height: 112 };
      t.expect(rowCentredUnder(cards.map((c) => c.rect), resting), `the cards (${cards.map((c) => rect(c.rect)).join(" | ")}) aren't one row centred under the bar (${rect(resting)}) and clear of it`);
      const newestFirst = [...r.ids].reverse();
      t.expect(cards.map((c) => c.tabId).join() === newestFirst.join(), `cards show ${cards.map((c) => c.tabId).join(", ")}, expected the newest first: ${newestFirst.join(", ")}`);
      const empty = cards.filter((c) => !c.picture && !c.fallback);
      t.expect(!empty.length, `${empty.length} cards show neither a picture nor the tab's icon`);
      const dark = await t.ac(`qa.S().updateSettings({ appearance: "dark" });
        return qa.frames(12).then(() => qa.recentTabs(qa.window()));`);
      await t.shot("dark");
      await t.ac(`qa.S().updateSettings({ appearance: "auto" }); return qa.frames(4).then(() => true);`);
      t.expect(dark.cards.length === 3 && rowCentredUnder(dark.cards.map((c) => c.rect), { ...dark.bar, height: 112 }), `dark: ${dark.cards.map((c) => rect(c.rect)).join(" | ")}`);
      return `${cards.length} cards ${rect(rowSpan(cards.map((c) => c.rect)))} under bar ${rect(resting)} · ${cards.filter((c) => c.picture).length} with a page picture, ${cards.filter((c) => !c.picture).length} with the tab's icon`;
    },
  },
  {
    name: "recent-tabs-typing-covers",
    title: "Typing in the bar drops the results over the recent tabs without moving them",
    async run(t) {
      const r = await t.ac(`const w = qa.window();
        return qa.recentTabs(w).then((before) => {
          const input = ac.omnibox.get(w + ":hero");
          if (!input) return { error: "no hero bar among " + ac.omnibox.ids().join(", ") };
          input.type("wiki");
          return qa.settle(() => qa.recentTabs(w), (p) => !!p.bar && p.bar.height > 112 + 30, 8000).then((after) => qa.frames(6).then(() => ({ before, after })));
        });`);
      await t.shot("typed");
      const closed = await t.ac(`const w = qa.window();
        const input = ac.omnibox.get(w + ":hero");
        input.key("Escape");
        input.clear();
        return qa.settle(() => qa.recentTabs(w), (p) => !!p.bar && p.bar.height <= 113, 4000).then((p) => p.bar.height);`);
      t.expect(!r.error, r.error);
      t.expect(r.after.bar.height > 112 + 30, `typing "wiki" didn't open the results (the bar is ${r.after.bar.height.toFixed(0)} pt tall)`);
      const moved = r.before.cards.some((c, i) => !r.after.cards[i] || Math.abs(c.rect.y - r.after.cards[i].rect.y) > 0.5 || Math.abs(c.rect.x - r.after.cards[i].rect.x) > 0.5);
      t.expect(!moved, `the cards moved while typing: ${r.before.cards.map((c) => rect(c.rect)).join(" | ")} → ${r.after.cards.map((c) => rect(c.rect)).join(" | ")}`);
      t.expect(Math.abs(r.after.bar.y - r.before.bar.y) <= 0.5, `the bar moved from y ${r.before.bar.y} to ${r.after.bar.y}`);
      t.expect(!clearAbove(r.after.bar, rowSpan(r.after.cards.map((c) => c.rect))), "the results stopped above the cards instead of dropping over them");
      return `results open: bar ${rect(r.after.bar)} over cards ${rect(rowSpan(r.after.cards.map((c) => c.rect)))}, which stayed put · Escape: bar back to ${closed.toFixed(0)} pt`;
    },
  },
  {
    name: "recent-tabs-fit-window",
    title: "A narrow window shows only the recent tabs that fit, a short one none, and a card switches to its tab",
    async run(t) {
      const [x, y, fullWidth, fullHeight] = await t.ac(`return qa.S().windows[qa.window()].frame;`);
      const sized = (width, height) => t.ac(`const w = qa.window();
        return ac.shell.setWindowFrame(w, ${JSON.stringify([x, y, width, height])}).then(() => qa.frames(20)).then(() => qa.recentTabs(w));`);
      const narrow = await sized(640, fullHeight);
      await t.shot("narrow");
      const short = await sized(fullWidth, 520);
      await t.shot("short");
      const back = await sized(fullWidth, fullHeight);
      await t.shot("restored");
      const r = { narrow, short, back };
      t.expect(r.narrow.cards.length >= 1 && r.narrow.cards.length < 3, `a 640 pt window shows ${r.narrow.cards.length} cards (page ${rect(r.narrow.page)}), expected fewer than three`);
      t.expect(rowCentredUnder(r.narrow.cards.map((c) => c.rect), { ...r.narrow.bar, height: 112 }), `narrow: ${r.narrow.cards.map((c) => rect(c.rect)).join(" | ")} under ${rect(r.narrow.bar)}`);
      t.expect(r.short.cards.length === 0, `a 520 pt tall window still shows ${r.short.cards.length} cards (page ${rect(r.short.page)})`);
      t.expect(r.back.cards.length === 3, `back at full size ${r.back.cards.length} cards show`);
      const target = r.back.cards[1].tabId;
      const switched = await t.ac(`const w = qa.window();
        if (!qa.pressRecentTab(${JSON.stringify(target)})) return { pressed: false };
        return qa.until(() => qa.activeTab(w) === ${JSON.stringify(target)}, 5000).then((ok) => ({ pressed: true, active: qa.activeTab(w), ok: !!ok }));`);
      t.expect(switched.pressed, "couldn't press the middle card");
      t.expect(switched.ok, `pressing the middle card left ${switched.active} in front, expected ${target}`);
      return `narrow ${r.narrow.cards.length} card(s) · short none · full ${r.back.cards.length} · pressing a card switched to its tab`;
    },
  },
  {
    name: "settings-app-icons",
    title: "Settings › Appearance offers Half Dome's seven app icons",
    async run(t) {
      const icons = await t.ac(`ac.openSettings("appearance");
        const intoView = () => {
          const anchor = qa.fibers("Anchor").find((f) => f.memoizedProps.id === "appearance.appIcon");
          let scroller = anchor;
          while (scroller && !(scroller.stateNode && typeof scroller.stateNode.scrollTo === "function")) scroller = scroller.return;
          if (!anchor || !scroller) return Promise.resolve(false);
          return Promise.all([qa.measure(anchor), qa.measure(scroller)]).then(([a, view]) => {
            if (a && view) scroller.stateNode.scrollTo({ y: Math.max(0, a.y - view.y - 24), animated: false });
            return qa.frames(8);
          });
        };
        return qa.until(() => qa.fibers("IconChoice").length >= ${APP_ICONS.length}, 15000).then(() => qa.frames(12)).then(intoView)
          .then(() => qa.fibers("IconChoice").map((f) => ({ name: f.memoizedProps.icon.name, preview: !!f.memoizedProps.icon.preview, selected: !!f.memoizedProps.selected })));`, 25_000);
      await t.shot("appearance", "settings");
      const names = icons.map((icon) => icon.name);
      const missing = APP_ICONS.filter((name) => !names.includes(name));
      t.expect(!missing.length, `missing app icons: ${missing.join(", ")} (found ${names.join(", ") || "none"})`);
      const blank = icons.filter((icon) => !icon.preview).map((icon) => icon.name);
      t.expect(!blank.length, `no picture for ${blank.join(", ")}`);
      t.expect(icons.find((icon) => icon.name === "Default")?.selected, "Default isn't the selected icon on a fresh profile");
      return `${icons.length} icons, each with a picture: ${names.join(", ")}`;
    },
  },
  {
    name: "no-console-errors",
    title: "No JavaScript errors during the run",
    async run(t) {
      const log = join(t.data, "dev-console.log");
      const lines = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : [];
      const errors = lines.filter((l) => / error /.test(l.slice(0, 40)));
      const warnings = lines.filter((l) => / warn /.test(l.slice(0, 40)));
      t.expect(!errors.length, `${errors.length} console errors, first: ${errors[0]?.slice(25, 400)}`);
      return `${warnings.length} warnings, no errors`;
    },
  },
];
