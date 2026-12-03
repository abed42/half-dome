import assert from "node:assert/strict";
import { after, test } from "node:test";

globalThis.__DEV__ = false;
const stub = await import("../../test-native/index.ts");
globalThis.fetch = async () => ({ status: 200 });

const client = await import("./client.ts");
const usage = await import("./usage.ts");
const { consentToken } = await import("./choice.ts");
const { useBrowser } = await import("../browser/store.ts");
const { runCommand } = await import("../commands/commands.ts");
after(() => client.setSharing(false, "settings"));

async function usageCounts() {
  await client.saveQueueNow();
  const queue = stub.docs.get("telemetry-queue.json");
  return queue ? JSON.parse(queue).events.filter((e) => e.event === "usage_counts").map((e) => e.properties) : [];
}

test("⌘T and ⌘L pressed while Settings is key, which bring the browser window forward, are counted in usage_counts", async () => {
  client.setSharing(true, "onboarding");
  const S = useBrowser.getState;
  S().hydrate({});
  const w = S().createWindow({ url: "https://a.com/" });
  S().setFocusedWindow(w);
  const user = { consent: consentToken() };
  runCommand({ command: "newTab", arg: null, windowId: "settings" }, { user });
  runCommand({ command: "focusCommandBar", arg: null, windowId: "settings" }, { user });
  runCommand({ command: "newTab", arg: null, windowId: w }, { user });
  usage.sessionEnding();
  const sent = await usageCounts();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].command_key_window_raises, 2);
});
