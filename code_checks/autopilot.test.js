import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/autopilot.yml", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const script = workflow.split("          script: |\n")[1].split("\n").map(line => line.slice(12)).join("\n");
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const HEAD = "4f6c2a9e0b1d3c5e7f8091a2b3c4d5e6f7a8b9c0";
const CODEX = { id: 199175422, type: "Bot", login: "chatgpt-codex-connector[bot]" };
const ACTIONS = { id: 41898282, type: "Bot", login: "github-actions[bot]" };
const minutes_ago = n => new Date(Date.now() - n * 60 * 1000).toISOString();

function harness({ pr = {}, checks = [{ name: "Required assurance", status: "completed", conclusion: "success", started_at: minutes_ago(5) }], statuses = [], comments = [], reviews = [], runs = [] } = {}) {
  const calls = { merged: [], updated: [], dispatched: [], comments: [] };
  const full = { number: 7, draft: false, labels: [], user: { login: "Bmajor1997" }, mergeable_state: "blocked", head: { sha: HEAD, ref: "feature", repo: { full_name: "o/r" } }, ...pr };
  const rest = {
    actions: {
      listWorkflowRuns: async () => ({ data: { workflow_runs: runs } }),
      createWorkflowDispatch: async ({ workflow_id, ref, inputs }) => { calls.dispatched.push({ workflow_id, ref, inputs }); },
    },
    pulls: {
      list: async () => [full], get: async () => ({ data: full }), listReviews: async () => reviews,
      merge: async ({ pull_number, sha }) => { calls.merged.push({ pull_number, sha }); },
      updateBranch: async ({ pull_number, expected_head_sha }) => { calls.updated.push({ pull_number, expected_head_sha }); },
    },
    issues: {
      listComments: async () => comments,
      createComment: async ({ issue_number, body }) => { calls.comments.push({ issue_number, body }); comments.push({ user: ACTIONS, body }); },
    },
    checks: { listForRef: async () => checks },
    repos: { getCombinedStatusForRef: async () => ({ data: { statuses } }) },
  };
  const github = { rest, paginate: async (fn, query) => fn(query) };
  const context = { repo: { owner: "o", repo: "r" }, payload: { repository: { default_branch: "main" } }, serverUrl: "https://github.com" };
  const warnings = [];
  const core = { info: () => {}, warning: message => warnings.push(message) };
  process.env.CODEX_WAIT_MINUTES = "30";
  const run = new AsyncFunction("github", "context", "core", script);
  return { calls, warnings, execute: () => run(github, context, core) };
}

test("the autopilot only ever runs from main, without checking out pull request code", () => {
  assert.match(workflow, /github\.ref == format\('refs\/heads\/\{0\}', github\.event\.repository\.default_branch\)/);
  assert.doesNotMatch(workflow, /actions\/checkout/);
});

test("a pull request with every check passed merges, and one test APK builds afterwards", async () => {
  const { calls, execute } = harness({ pr: { mergeable_state: "clean" } });
  await execute();
  assert.deepEqual(calls.merged, [{ pull_number: 7, sha: HEAD }]);
  assert.deepEqual(calls.dispatched.map(item => `${item.workflow_id}@${item.ref}`), ["android-test-apk.yml@main", "assurance.yml@main"]);
  assert.match(calls.comments[0].body, /test APK/);
});

test("drafts, forks, Dependabot and held pull requests are left alone", async () => {
  for (const pr of [
    { mergeable_state: "clean", draft: true },
    { mergeable_state: "clean", head: { sha: HEAD, ref: "x", repo: { full_name: "fork/r" } } },
    { mergeable_state: "clean", user: { login: "dependabot[bot]" } },
    { mergeable_state: "clean", labels: [{ name: "hold" }] },
  ]) {
    const { calls, execute } = harness({ pr });
    await execute();
    assert.deepEqual(calls.merged, []);
    assert.deepEqual(calls.dispatched, []);
  }
});

test("a branch behind main is updated and its checks are started on the new commit", async () => {
  const { calls, execute } = harness({ pr: { mergeable_state: "behind" } });
  await execute();
  assert.deepEqual(calls.updated, [{ pull_number: 7, expected_head_sha: HEAD }]);
  assert.deepEqual(calls.dispatched, [{ workflow_id: "assurance.yml", ref: "feature", inputs: undefined }]);
  assert.deepEqual(calls.merged, []);
});

test("a conflicted branch tells the owner once", async () => {
  const { calls, execute } = harness({ pr: { mergeable_state: "dirty" } });
  await execute();
  await execute();
  assert.equal(calls.comments.length, 1);
  assert.match(calls.comments[0].body, /@o this branch has merge conflicts/);
});

test("Codex gets the first chance; Claude reviews only after the wait or when Codex says it can't", async () => {
  // Pushed five minutes ago and Codex hasn't answered yet: keep waiting.
  let { calls, execute } = harness();
  await execute();
  assert.deepEqual(calls.dispatched, []);

  // Forty minutes and still nothing from Codex: the Claude review starts, for this exact commit.
  ({ calls, execute } = harness({ checks: [{ name: "Required assurance", status: "completed", conclusion: "success", started_at: minutes_ago(40) }] }));
  await execute();
  assert.deepEqual(calls.dispatched, [{ workflow_id: "claude-fallback-review.yml", ref: "main", inputs: { pr_number: "7", head_sha: HEAD } }]);

  // Codex says it has hit its limit: no need to wait.
  ({ calls, execute } = harness({ comments: [{ user: CODEX, created_at: new Date().toISOString(), body: "You have reached your Codex usage limits for code reviews." }] }));
  await execute();
  assert.equal(calls.dispatched[0]?.workflow_id, "claude-fallback-review.yml");

  // A Claude review already running or done for this commit isn't started twice.
  ({ calls, execute } = harness({
    checks: [{ name: "Required assurance", status: "completed", conclusion: "success", started_at: minutes_ago(40) }],
    runs: [{ display_title: `Claude fallback review of PR #7 at ${HEAD}`, status: "in_progress", conclusion: null }],
  }));
  await execute();
  assert.deepEqual(calls.dispatched, []);
});

test("a Codex review of the head means no Claude review, however long it took", async () => {
  const { calls, execute } = harness({
    checks: [{ name: "Required assurance", status: "completed", conclusion: "success", started_at: minutes_ago(90) }],
    reviews: [{ user: CODEX, commit_id: HEAD, state: "COMMENTED" }],
    statuses: [{ context: "Review readiness", state: "success" }],
  });
  await execute();
  assert.deepEqual(calls.dispatched, []);
});

test("review findings and failed checks stop the merge and tell the owner once per commit", async () => {
  let { calls, execute } = harness({
    reviews: [{ user: CODEX, commit_id: HEAD, state: "COMMENTED" }],
    statuses: [{ context: "Review readiness", state: "failure", description: "Review needs attention" }],
  });
  await execute();
  await execute();
  assert.equal(calls.comments.length, 1);
  assert.match(calls.comments[0].body, /left conversations to resolve/);
  assert.deepEqual(calls.merged, []);

  ({ calls, execute } = harness({
    comments: [{ user: ACTIONS, body: `<!-- claude-fallback-review-receipt:v1 -->\n**Reviewed commit:** \`${HEAD}\`\n\n**Result:** 2 finding(s) need attention` }],
    statuses: [{ context: "Review readiness", state: "failure", description: "Review needs attention" }],
  }));
  await execute();
  assert.match(calls.comments.at(-1).body, /automatic Claude review found problems/);

  ({ calls, execute } = harness({ checks: [
    { name: "Required assurance", status: "completed", conclusion: "failure", started_at: minutes_ago(5) },
    { name: "App checks", status: "completed", conclusion: "failure", started_at: minutes_ago(5) },
  ] }));
  await execute();
  assert.match(calls.comments[0].body, /checks failed on `4f6c2a9`: Required assurance, App checks/);
  assert.deepEqual(calls.dispatched, []);
});
