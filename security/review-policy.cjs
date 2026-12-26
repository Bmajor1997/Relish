const BOT_ID = 199175422;

function evaluate_review({ head, comments, reviews, threads, claude_approved }) {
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
  // Claude counts only while Codex itself says it is out of usage and has not reviewed this
  // head. claude_approved comes from find_claude_approval, never from comment text alone.
  const unavailable = comments.some(item => item.user?.id === BOT_ID && item.user?.type === "Bot" && item.body?.startsWith("You have reached your Codex usage limits for code reviews"));
  const claude_receipt = claude_approved === true && unavailable && !current;
  const unresolved = threads.filter(thread => !thread.isResolved);
  // A no-findings review can have a summary/👍 without a formal review receipt.
  const blocking_review = reviews.filter(item => item.user?.id === BOT_ID && item.user?.type === "Bot" && item.commit_id === head)
    .sort((a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at))[0]?.state === "CHANGES_REQUESTED";
  const codex_completed = current && state.has_unresolved_findings !== true && !blocking_review &&
    (receipt || clean_receipt || state.has_any_findings === false);
  const completed = codex_completed || (claude_receipt && !blocking_review);
  const reasons = [];
  if (!completed) reasons.push("Codex must explicitly approve the current PR head with no unresolved findings. Request @codex review. If Codex reports its usage limit, the Claude fallback review must approve the exact head (docs/REVIEW_FALLBACK.md).");
  if (unresolved.length) reasons.push(`${unresolved.length} review conversation(s) still need resolution.`);
  const reviewer = codex_completed ? "Codex" : claude_receipt ? "Claude Code" : null;
  return { completed, ready: completed && unresolved.length === 0, reasons, reviewed: codex_completed ? state.commit_sha : claude_receipt ? head : state?.commit_sha || null, reviewer, unresolved: unresolved.length };
}

// A Codex review covers the difference from the base branch. After the base changes, its earlier results describe
// another change, so an approval counts only if it is later. Findings always count. Claude reviews only against main.
function current_evidence({ comments, reviews, events }) {
  const changes = events.filter(item => ["base_ref_changed", "automatic_base_change_succeeded"].includes(item.event));
  // An unreadable date counts as a change after every review.
  const changed = Math.max(0, ...changes.map(item => Date.parse(item.created_at) || Infinity));
  const outdated = (item, date) => changed > 0 && item.user?.id === BOT_ID && !(Date.parse(date) > changed);
  const approves = body => body.startsWith("<!-- codex-review-receipt:v1 -->") ? /Didn't find any major issues/.test(body)
    : body.startsWith("<!-- codex-pull-request-review-summary -->") && /"has_any_findings"\s*:\s*false/.test(body) && !/"has_unresolved_findings"\s*:\s*true/.test(body);
  return {
    comments: comments.filter(item => !(approves(item.body || "") && outdated(item, item.updated_at))),
    reviews: reviews.filter(item => !(item.state === "APPROVED" && outdated(item, item.submitted_at))),
  };
}
// Any workflow in this repository can comment as github-actions[bot], so the review text only
// points to a run. GitHub's own record of that run is the evidence: this workflow file, on the
// default branch, with an approval job named for this exact commit.
async function find_claude_approval({ head, reviews, repository, default_branch, get_run, list_jobs }) {
  const latest = reviews.filter(item => item.user?.login === "github-actions[bot]" && item.user?.type === "Bot" && item.commit_id === head && item.body?.startsWith("<!-- claude-fallback-review:v1 "))
    .sort((a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at))[0];
  const run_id = Number(latest?.body.match(/^<!-- claude-fallback-review:v1 run=(\d+) head=[0-9a-f]{40} -->/)?.[1]);
  if (!run_id) return false;
  const run = await get_run(run_id);
  if (run.path?.split("@")[0] !== ".github/workflows/claude-review.yml" || run.head_branch !== default_branch ||
    run.head_repository?.full_name !== repository || !["workflow_run", "issue_comment", "workflow_dispatch"].includes(run.event) ||
    run.status !== "completed" || run.conclusion !== "success") return false;
  return (await list_jobs(run_id)).some(job => job.name === `Claude approval ${head}` && job.conclusion === "success");
}
module.exports = { evaluate_review, current_evidence, find_claude_approval };
