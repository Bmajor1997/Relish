// Installed dependencies are never committed: a clean checkout installs them from the lockfiles. Two node_modules links
// to another computer's folders were once committed by mistake (2026-12-07 audit F8); this keeps that from returning.
// The intentional vendored package (apps/mobile/vendor/minimatch-compat) is source, not an install, and stays.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

test("no node_modules folder or link is tracked by Git", () => {
  const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0").filter(Boolean);
  const installs = tracked.filter((path) => path.split("/").includes("node_modules"));
  assert.deepEqual(installs, []);
  assert.ok(tracked.some((path) => path.startsWith("apps/mobile/vendor/minimatch-compat/")), "the vendored minimatch adapter is still tracked");
});
