function assurance_passed(results, platform) {
  if (!results || typeof results !== "object" || Array.isArray(results)) return false;
  if (!["none", "android", "ios", "both"].includes(platform)) return false;
  const expected = ["changes", "security", "app", "native", "functional-report"];
  if (Object.keys(results).length !== expected.length) return false;
  return expected.every(name => {
    const result = results[name]?.result;
    return name === "native" && platform === "none" ? result === "skipped" : result === "success";
  });
}
module.exports = { assurance_passed };
