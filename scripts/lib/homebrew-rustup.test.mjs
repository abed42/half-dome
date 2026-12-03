import assert from "node:assert/strict";
import test from "node:test";
import { withHomebrewRustup } from "./build-cache.mjs";

const only = (...present) => (dir) => present.includes(dir);

test("Homebrew's rustup proxies join the PATH when rustup came from Homebrew", () => {
  assert.equal(withHomebrewRustup("/usr/bin:/bin", only("/opt/homebrew/opt/rustup/bin")), "/opt/homebrew/opt/rustup/bin:/usr/bin:/bin");
  assert.equal(withHomebrewRustup("/usr/bin", only("/usr/local/opt/rustup/bin")), "/usr/local/opt/rustup/bin:/usr/bin");
});

test("the PATH is left alone without Homebrew's rustup, and nothing is added twice", () => {
  assert.equal(withHomebrewRustup("/usr/bin:/bin", only()), "/usr/bin:/bin");
  assert.equal(withHomebrewRustup("/opt/homebrew/opt/rustup/bin:/usr/bin", only("/opt/homebrew/opt/rustup/bin")), "/opt/homebrew/opt/rustup/bin:/usr/bin");
  assert.equal(withHomebrewRustup(undefined, only()), "");
});
