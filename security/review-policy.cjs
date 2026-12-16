const BOT_ID = 199175422;
const ACTIONS_BOT_ID = 41898282;

function evaluate_review({ head, comments, reviews, threads, trusted_runs = [] }) {
  const summaries = comments.filter(item => item.user?.id === BOT_ID && item.user?.type === "Bot" && item.body?.startsWith("<!-- codex-pull-request-review-summary -->"))
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  let state;
  for (const item of summaries) {
    const match = item.body?.match(/<!-- codex-review-state:v1 ([\s\S]*?) -->/);
    if (match) { state = JSON.parse(match[1]).code_review; break; }
  }
  const current = state?.commit_sha === head && state?.status === "completed";
  const receipt = reviews.some(item => item.user?.id === BOT_ID && item.user?.type === "Bot" && item.commit_id === head && item.state !== "DISMISSED");
  // A review that finds nothing new is posted as a receipt comment naming the commit it reviewed, not as a formal
  // review, so a pull request that had findings earlier needs it to count too.
  const clean_receipt = comments.some(item => {
    if (item.user?.id !== BOT_ID || item.user?.type !== "Bot" || !item.body?.startsWith("<!-- codex-review-receipt:v1 -->")) return false;
    const reviewed = item.body.match(/\*\*Reviewed commit:\*\* `([0-9a-f]{7,40})`/)?.[1];
    return /Didn't find any major issues/.test(item.body) && Boolean(reviewed) && head.startsWith(reviewed);
  });
  // A Claude Code review counts too, so a pull request isn't stuck when Codex is unavailable. Its receipt is a comment
  // that only the repository owner can post (Claude Code posts under the owner's login), naming the exact head commit
  // in full and saying nothing is left unresolved. Anyone else's comment, a short commit or another commit never counts.
  const claude_receipt = comments.some(item => {
    if (item.user?.type !== "User" || item.author_association !== "OWNER" || !item.body?.startsWith("<!-- claude-code-review-receipt:v1 -->")) return false;
    const reviewed = item.body.match(/\*\*Reviewed commit:\*\* `([0-9a-f]{40})`/)?.[1];
    return reviewed === head && /\*\*Result:\*\* No unresolved findings/.test(item.body);
  });
  // The automatic Claude review, used only when Codex is unavailable, posts its receipt from this repository's own
  // workflow (github-actions[bot]). It counts only when the workflow run it names was checked first: a run of
  // claude-fallback-review.yml from main for this pull request and this exact commit (passed in as trusted_runs).
  const fallback_receipt = comments.some(item => {
    if (item.user?.id !== ACTIONS_BOT_ID || item.user?.type !== "Bot" || item.user?.login !== "github-actions[bot]" || !item.body?.startsWith("<!-- claude-fallback-review-receipt:v1 -->")) return false;
    const reviewed = item.body.match(/\*\*Reviewed commit:\*\* `([0-9a-f]{40})`/)?.[1];
    const run = item.body.match(/\*\*Workflow run:\*\* `([0-9]+)`/)?.[1];
    return reviewed === head && Boolean(run) && trusted_runs.map(String).includes(run) && /\*\*Result:\*\* No unresolved findings/.test(item.body);
  });
  const unresolved = threads.filter(thread => !thread.isResolved);
  // A no-findings review can have a summary/👍 without a formal review receipt.
  const codex_completed = current && (receipt || (clean_receipt && state.has_unresolved_findings !== true) || state.has_any_findings === false);
  const claude_completed = claude_receipt || fallback_receipt;
  const completed = codex_completed || claude_completed;
  const reasons = [];
  if (!completed) reasons.push("Codex or Claude Code must complete a review of the current PR head. After a push, Codex reviews it automatically; if Codex is unavailable, the automatic Claude review runs.");
  if (unresolved.length) reasons.push(`${unresolved.length} review conversation(s) still need resolution.`);
  const reviewer = codex_completed ? "Codex" : claude_receipt ? "Claude Code" : fallback_receipt ? "Claude (automatic)" : null;
  return { completed, ready: completed && unresolved.length === 0, reasons, reviewed: codex_completed ? state.commit_sha : claude_completed ? head : state?.commit_sha || null, reviewer, unresolved: unresolved.length };
}
module.exports = { evaluate_review };
