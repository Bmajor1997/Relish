import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assurance_passed } from "../security/assurance-policy.cjs";

const results = () => Object.fromEntries(["changes", "security", "app", "native", "functional-report"].map(name => [name, { result: "success" }]));

test("assurance requires every applicable suite and accepts only an intentional native skip", () => {
  for (const platform of ["android", "ios", "both"]) {
    assert.equal(assurance_passed(results(), platform), true);
    for (const name of Object.keys(results())) {
      for (const result of ["failure", "cancelled", "timed_out", "skipped", "", undefined]) {
        const data = results(); data[name].result = result;
        assert.equal(assurance_passed(data, platform), false, `${platform}: ${name}: ${result}`);
      }
      const missing = results(); delete missing[name];
      assert.equal(assurance_passed(missing, platform), false);
    }
  }
  const docs = results(); docs.native.result = "skipped";
  assert.equal(assurance_passed(docs, "none"), true);
  for (const invalid of ["", undefined, "Android", "false", "none\nandroid"])
    assert.equal(assurance_passed(docs, invalid), false);
  assert.equal(assurance_passed({ ...docs, unexpected: { result: "success" } }, "none"), false);
  for (const invalid of [null, [], {}, "success"]) assert.equal(assurance_passed(invalid, "none"), false);
});

test("the required job executes the tested fail-closed policy", () => {
  const source = readFileSync(new URL("../security/assurance-policy.cjs", import.meta.url), "utf8")
    .replaceAll("\r\n", "\n").replace("module.exports = { assurance_passed };", "").trim();
  const workflow = readFileSync(new URL("../.github/workflows/assurance.yml", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const inline = workflow.split("          node <<'NODE'\n")[1].split("\n").map(line => line.slice(10)).join("\n");
  assert.ok(inline.includes(source));
  assert.match(inline, /assurance_passed\(results, process.env.NATIVE_PLATFORM\)/);
  assert.match(workflow, /name: Required assurance/);
  assert.match(workflow, /if: always\(\)/);
});
