const BOT_ID = 199175422;

function evaluate_review({ head, comments, reviews, threads }) {
  const summaries = comments.filter(item => item.user?.id === BOT_ID && item.user?.type === "Bot" && item.body?.startsWith("<!-- codex-pull-request-review-summary -->"))
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  let state;
  for (const item of summaries) {
    const match = item.body?.match(/<!-- codex-review-state:v1 ([\s\S]*?) -->/);
    if (match) { state = JSON.parse(match[1]).code_review; break; }
  }
  const current = state?.commit_sha === head && state?.status === "completed";
  const receipt = reviews.some(item => item.user?.id === BOT_ID && item.user?.type === "Bot" && item.commit_id === head && item.state === "APPROVED");
  // A review that finds nothing new is posted as a receipt comment naming the commit it reviewed, not as a formal
  // review, so a pull request that had findings earlier needs it to count too.
  const clean_receipt = comments.some(item => {
    if (item.user?.id !== BOT_ID || item.user?.type !== "Bot" || !item.body?.startsWith("<!-- codex-review-receipt:v1 -->")) return false;
    const reviewed = item.body.match(/\*\*Reviewed commit:\*\* `([0-9a-f]{7,40})`/)?.[1];
    return /Didn't find any major issues/.test(item.body) && Boolean(reviewed) && head.startsWith(reviewed);
  });
  // Owner-authored text does not prove an independent Claude review or Codex
  // unavailability. Keep the fallback closed until both can be authenticated.
  const claude_receipt = false;
  const unresolved = threads.filter(thread => !thread.isResolved);
  // A no-findings review can have a summary/👍 without a formal review receipt.
  const blocking_review = reviews.filter(item => item.user?.id === BOT_ID && item.user?.type === "Bot" && item.commit_id === head)
    .sort((a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at))[0]?.state === "CHANGES_REQUESTED";
  const codex_completed = current && state.has_unresolved_findings !== true && !blocking_review &&
    (receipt || clean_receipt || state.has_any_findings === false);
  const completed = codex_completed || claude_receipt;
  const reasons = [];
  if (!completed) reasons.push("Codex must explicitly approve the current PR head with no unresolved findings. Request @codex review. Claude fallback remains blocked until independent reviewer identity and Codex unavailability can be verified.");
  if (unresolved.length) reasons.push(`${unresolved.length} review conversation(s) still need resolution.`);
  const reviewer = codex_completed ? "Codex" : claude_receipt ? "Claude Code" : null;
  return { completed, ready: completed && unresolved.length === 0, reasons, reviewed: codex_completed ? state.commit_sha : claude_receipt ? head : state?.commit_sha || null, reviewer, unresolved: unresolved.length };
}
module.exports = { evaluate_review };
