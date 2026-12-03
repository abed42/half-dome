import assert from "node:assert/strict";
import test from "node:test";
import { utf8Locale } from "./build-cache.mjs";

test("a shell with no locale gets UTF-8, so CocoaPods can run", () => {
  assert.deepEqual(utf8Locale({}), { LANG: "en_US.UTF-8", LC_CTYPE: "en_US.UTF-8" });
});

test("a UTF-8 locale is left as it is", () => {
  assert.deepEqual(utf8Locale({ LANG: "en_GB.UTF-8" }), {});
  assert.deepEqual(utf8Locale({ LC_CTYPE: "UTF-8" }), {});
  assert.deepEqual(utf8Locale({ LC_ALL: "de_DE.utf8" }), {});
});

test("a non-UTF-8 setting that would win is overridden", () => {
  assert.deepEqual(utf8Locale({ LC_ALL: "C" }), { LC_ALL: "en_US.UTF-8" });
  assert.deepEqual(utf8Locale({ LANG: "en_GB.UTF-8", LC_CTYPE: "C" }), { LANG: "en_GB.UTF-8", LC_CTYPE: "en_US.UTF-8" });
});
