#!/usr/bin/env node
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { freePort, launch, listenerPids, session, sleep } from "../../scripts/lib/instance.mjs";
import { CHECKS, HARNESS } from "./checks.mjs";
import { writeReport } from "./report.mjs";

const HELP = `Half Dome QA: launches a hidden Half Dome on a throwaway profile, runs the checks in halfdome/qa/checks.mjs
through the dev harness, snapshots each state and writes an HTML report.

  node halfdome/qa/run.mjs [--app <Debug .app>] [--js auto|pinned|<host:port>] [--only a,b] [--out <dir>] [--keep]
  node halfdome/qa/run.mjs --list

--app    the build to run. Default: the newest Debug app under apps/browser/build-* in this tree, else the main
         checkout's. A native change needs its own build first (scripts/agent/build-app).
--js     where the JS comes from. auto (default): this tree's JS, through the shared Metro on :8081 when it serves this
         tree, else a Metro this run starts and stops. pinned: the shared Metro. <host:port>: that Metro.
--only   run just these checks (names from --list).
--out    the report folder. Default: ~/ardia-scratch/halfdome-qa/<time>.
--keep   leave the instance (and a Metro this run started) running afterwards.

Exits 0 when every check passes, 1 when one fails or the app doesn't start, 2 on bad arguments.`;

const tree = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const real = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

let flags;
try {
  ({ values: flags } = parseArgs({
    options: {
      app: { type: "string" },
      js: { type: "string", default: "auto" },
      only: { type: "string" },
      out: { type: "string" },
      keep: { type: "boolean" },
      list: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  }));
} catch (e) {
  console.error(`${e.message}\n\n${HELP}`);
  process.exit(2);
}
if (flags.help) {
  console.log(HELP);
  process.exit(0);
}
if (flags.list) {
  for (const check of CHECKS) console.log(`${check.name.padEnd(26)} ${check.title}`);
  process.exit(0);
}

const wanted = flags.only?.split(",").map((s) => s.trim()).filter(Boolean) ?? null;
const unknown = wanted?.filter((name) => !CHECKS.some((c) => c.name === name)) ?? [];
if (unknown.length) {
  console.error(`unknown check: ${unknown.join(", ")} (see --list)`);
  process.exit(2);
}
const checks = wanted ? CHECKS.filter((c) => wanted.includes(c.name)) : CHECKS;

const git = (...args) => {
  try {
    return execFileSync("git", ["-C", tree, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};
const mainCheckout = dirname(resolve(tree, git("rev-parse", "--git-common-dir") || ".git"));

function newestDebugApp(root) {
  const base = join(root, "apps/browser");
  const apps = [];
  for (const dir of existsSync(base) ? readdirSync(base) : []) {
    if (!dir.startsWith("build")) continue;
    for (const products of [join(base, dir, "Build/Products/Debug"), join(base, dir, "Prebuilt/Debug")]) {
      if (!existsSync(products)) continue;
      for (const name of readdirSync(products)) if (name.endsWith(".app")) apps.push(join(products, name));
    }
  }
  return apps.map((app) => ({ app, time: statSync(app).mtimeMs })).sort((a, b) => b.time - a.time)[0]?.app ?? null;
}

const app = flags.app ? resolve(flags.app) : newestDebugApp(tree) ?? newestDebugApp(mainCheckout);
if (!app || !existsSync(app)) {
  console.error(`no Debug build found${flags.app ? ` at ${flags.app}` : ""}: run scripts/agent/build-app first, or pass --app`);
  process.exit(2);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const out = resolve(flags.out ?? join(homedir(), "ardia-scratch/halfdome-qa", stamp));
mkdirSync(join(out, "shots"), { recursive: true });

function metroTree(port) {
  const pid = listenerPids(port)[0];
  if (!pid) return null;
  try {
    const cwd = execFileSync("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], { encoding: "utf8" })
      .split("\n")
      .find((line) => line.startsWith("n"));
    return cwd ? real(cwd.slice(1)) : null;
  } catch {
    return null;
  }
}

async function startMetro() {
  const cli = [join(tree, "apps/browser/node_modules/react-native/cli.js"), join(tree, "node_modules/react-native/cli.js")].find(existsSync);
  if (!cli) throw new Error("this tree has no react-native CLI: run scripts/agent/worktree-setup <tree> first");
  const port = await freePort();
  const log = join(out, "metro.log");
  const fd = openSync(log, "a");
  const child = spawn(process.execPath, [cli, "start", "--port", String(port)], { cwd: join(tree, "apps/browser"), stdio: ["ignore", fd, fd] });
  for (const end = Date.now() + 90_000; Date.now() < end; await sleep(500)) {
    if (child.exitCode !== null) throw new Error(`Metro exited with ${child.exitCode} (log: ${log})`);
    try {
      const status = await (await fetch(`http://127.0.0.1:${port}/status`)).text();
      if (status.includes("running")) return { child, port };
    } catch {}
  }
  child.kill();
  throw new Error(`Metro didn't start within 90 s (log: ${log})`);
}

let metro = null;
let js = flags.js;
try {
  if (js === "auto") {
    if (metroTree(8081) === real(join(tree, "apps/browser"))) js = "pinned";
    else {
      metro = await startMetro();
      js = `localhost:${metro.port}`;
    }
  }
} catch (e) {
  console.error(`couldn't serve this tree's JS: ${e.message}`);
  process.exit(1);
}
const jsSource = js === "pinned" ? "the shared Metro on :8081" : js === "live" ? "the shared Metro on :8081, live" : `Metro on ${js}`;
console.log(`app  ${app}\nJS   ${jsSource} (${tree})\nout  ${out}`);

const results = [];
const run = { started: new Date().toISOString(), commit: git("log", "-1", "--format=%h %s"), tree, app, js: jsSource, results };
let instance = null;
try {
  instance = await launch(app, {
    data: join(out, "data"),
    fresh: true,
    onboarded: true,
    probe: true,
    js,
    session: session({
      windows: [{ id: "w1", frame: [80, 60, 1360, 860] }],
      tabs: [{ id: "t1", url: "", title: "New Tab" }],
      settings: { searchSuggestions: false, warnBeforeClosingLastTab: false, warnBeforeClosingWindow: false },
    }),
    ready: { timeout: 180_000, test: "return !!ac.store.getState().windows.w1;" },
  });
  await instance.eval(HARNESS, { timeout: 30_000 });
  for (const check of checks) {
    const shots = [];
    const started = Date.now();
    const t = {
      data: instance.data,
      ac: (body, timeout = 30_000) => instance.eval(body, { timeout }),
      expect: (ok, message) => {
        if (!ok) throw new Error(message);
      },
      shot: async (label, windowId = null) => {
        const path = join(out, "shots", `${check.name}-${label}.png`);
        const target = windowId ? JSON.stringify(windowId) : "qa.window()";
        const saved = await instance.eval(`return qa.frames(4).then(() => ac.shell.devSnapshotWindow(${target}, ${JSON.stringify(path)}));`, { timeout: 20_000 });
        if (saved !== false && existsSync(path)) shots.push(path);
      },
    };
    try {
      await t.ac("return qa.closeCommandBar();", 10_000);
      const evidence = await check.run(t);
      results.push({ name: check.name, title: check.title, status: "pass", ms: Date.now() - started, evidence, shots });
      console.log(`PASS ${check.name}  ${evidence ?? ""}`);
    } catch (error) {
      if (!shots.length) await t.shot("failed").catch(() => {});
      const message = String(error?.message ?? error);
      results.push({ name: check.name, title: check.title, status: "fail", ms: Date.now() - started, error: message, shots });
      console.log(`FAIL ${check.name}  ${message.split("\n")[0]}`);
    }
  }
} catch (error) {
  const message = String(error?.message ?? error);
  results.push({ name: "launch", title: "The app starts and the harness answers", status: "fail", ms: 0, error: message, shots: [] });
  console.log(`FAIL launch  ${message.split("\n")[0]}`);
} finally {
  console.log(`report  ${writeReport(out, run)}`);
  if (flags.keep && instance) console.log(`kept  scripts/agent/ac eval ${instance.data} '<body>'${metro ? ` · Metro pid ${metro.child.pid} on :${metro.port}` : ""}`);
  else {
    await instance?.quit().catch(() => {});
    metro?.child.kill();
  }
}
const failed = results.filter((r) => r.status === "fail").length;
console.log(failed ? `${failed} of ${results.length} checks failed` : `all ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
