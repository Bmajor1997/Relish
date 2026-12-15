const fs = require("node:fs");
const path = require("node:path");

function high_findings(report) {
  if (report.version !== "2.1.0" || !Array.isArray(report.runs) || report.runs.length === 0)
    throw new Error("Missing CodeQL SARIF runs.");
  const findings = [];
  for (const run of report.runs) {
    if (run.tool?.driver?.name !== "CodeQL" || !Array.isArray(run.results))
      throw new Error("Incomplete CodeQL analysis.");
    if (run.invocations?.some((invocation) => invocation.executionSuccessful === false))
      throw new Error("CodeQL analysis did not complete.");
    const components = [run.tool.driver, ...(run.tool.extensions ?? [])];
    const rules = new Map(components.flatMap((tool) => (tool.rules ?? []).map((rule) => [rule.id, rule])));
    for (const result of run.results) {
      if (result.suppressions?.some((item) => item.status === "accepted")) continue;
      const id = result.ruleId ?? result.rule?.id;
      const rule = rules.get(id) ?? run.tool.driver.rules?.[result.ruleIndex];
      if (!rule) throw new Error("A CodeQL finding is missing its rule metadata.");
      const severity = rule.properties?.["security-severity"];
      if (severity === undefined) continue;
      const score = Number(severity);
      if (!Number.isFinite(score) || score < 0 || score > 10) throw new Error("Invalid CodeQL security severity.");
      if (score >= 7) findings.push({ rule: rule.id, score });
    }
  }
  return findings;
}

module.exports = { high_findings };

if (require.main === module) {
  const directory = process.argv[2];
  const files = fs.readdirSync(directory).filter((file) => file.endsWith(".sarif"));
  if (files.length === 0) throw new Error("CodeQL produced no SARIF reports.");
  const findings = files.flatMap((file) => high_findings(JSON.parse(fs.readFileSync(path.join(directory, file), "utf8"))));
  for (const { rule, score } of findings) console.error(`CodeQL rule ${rule} has security severity ${score}.`);
  if (findings.length > 0) process.exitCode = 1;
  else console.log("CodeQL completed without unsuppressed high or critical security findings.");
}
