import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync(new URL("./Favicon.tsx", import.meta.url), "utf8");
const pngSize = (name) => {
  const png = readFileSync(new URL(`../../../assets/${name}`, import.meta.url));
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

test("the sidebar's New Tab row draws Half Dome's mark, not Ardia's hills", () => {
  assert.match(source, /assets\/new-tab-halfdome-mark\.png/);
  assert.doesNotMatch(source, /assets\/new-tab-mark\.png/);
  assert.deepEqual(pngSize("new-tab-halfdome-mark.png"), [16, 16]);
  assert.deepEqual(pngSize("new-tab-halfdome-mark@2x.png"), [32, 32]);
});
