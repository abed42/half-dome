---
name: qa
description: Run Half Dome's QA flow. It launches a hidden Half Dome on a throwaway profile, drives the New Tab page and the ⌘T command bar through the dev harness, and checks layout invariants (the command bar opens under the mark, results stay inside the window, Half Dome's defaults hold, no console errors). It snapshots every state and writes an HTML report. Use it before landing any UI change in Half Dome, after fixing a UI bug (add a check that fails without the fix), and whenever the owner asks to QA, test, check or verify the app or a screen.
---

# Half Dome QA

`halfdome/qa/run.mjs` launches a hidden instance on its own scratch profile, never the owner's. It runs the checks in `halfdome/qa/checks.mjs` and writes `report.html`, with a snapshot of each state, plus `results.json`.

## Run it

```bash
node halfdome/qa/run.mjs
```

That runs every check against this tree's JS and the newest Debug build. Other forms:

```bash
node halfdome/qa/run.mjs --list
```

```bash
node halfdome/qa/run.mjs --only cmd-t-under-mark,typing-shows-results
```

- **A JS-only change:** just run it. The default, `--js auto`, serves this tree's JS: through the shared Metro on :8081 when that serves this tree, otherwise through a Metro the run starts and stops.
- **A native change** (Swift, Objective-C, pods, assets): build first with `scripts/agent/build-app --as <you> --adhoc --prebuilt-engine`, then pass `--app <the path it printed>`.
- **Results:** it exits 0 when every check passes and 1 when one fails. The report path is printed last. Open it, look at the snapshots, and put the result in your summary.
- **When:** a run takes about a minute. Run it once before and once after a UI fix.

## Add a check

Every UI bug fix lands with a check that fails without the fix. Add an entry to `CHECKS` in `halfdome/qa/checks.mjs`.

- `t.ac(body)` runs JS in the app. That JS has the dev harness (`ac.store`, `ac.runCommand`, `ac.omnibox` and the rest) plus the `qa` helpers from `HARNESS`:
  - `qa.newTabPage(w)` measures the on-screen frames of the page, the mark and the page's bar.
  - `qa.commandBar()`, `qa.openCommandBar(w)` and `qa.closeCommandBar()` read, open and close the command bar.
  - `qa.openPages(w, urls)` opens real pages one after another and waits for each to load and be pictured; `qa.recentTabs(w)` measures the New Tab page's recent tab cards (with each card's tab and whether it shows a page picture or the tab's icon); `qa.pressRecentTab(tabId)` presses one.
  - `qa.measure(fiber)`, `qa.fibers(name)`, `qa.until`, `qa.settle` and `qa.frames` are the building blocks.
- The app's eval is Hermes, so there's no `async` or `await`: chain promises.
- `t.shot(label)` snapshots the browser window into the report; `t.shot(label, "settings")` snapshots the Settings window.
- `t.expect(ok, message)` fails the check. Make the message say what was wrong, with the numbers.
- Geometry helpers live in `halfdome/qa/geometry.mjs` (`sameColumn`, `centredOver`, `clearAbove`, `tuckedBehind`, `within`, and for a row of cards `rowCentredUnder`, `inOneRow`, `noneOverlap`, `rowSpan`). The mark rises from behind the page's bar: `tuckedBehind` checks the bar covers about its bottom quarter. Test them with `node --test halfdome/qa/geometry.test.mjs`.

Prove each new check: serve the JS of a tree without your fix (`--js host:port`) and watch the check fail.

## Rules

- Never point it at the owner's running app or at `~/Library/Application Support/Half Dome Dev`.
- Snapshots are taken in-process, so they work with the screen locked.
- Reports go to `~/ardia-scratch/halfdome-qa/<time>`. Don't commit them.
