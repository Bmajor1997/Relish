import { test } from "node:test";
import assert from "node:assert/strict";
import policy from "../security/review-policy.cjs";
const bot = { id: 199175422, type: "Bot" };
const summary = (sha, findings = false, user = bot) => ({ user, updated_at: "2026-11-22T12:00:00Z", body: `<!-- codex-pull-request-review-summary -->\n<!-- codex-review-state:v1 ${JSON.stringify({ code_review: { commit_sha: sha, status: "completed", has_any_findings: findings } })} -->` });
test("review gate rejects stale, missing and spoofed reviews and unresolved threads", () => {
  const data = { head: "new", comments: [summary("new")], reviews: [], threads: [] };
  assert.equal(policy.evaluate_review(data).ready, true);
  for (const comments of [[], [summary("old")], [summary("new", false, { id: 1, type: "User" })]])
    assert.equal(policy.evaluate_review({ ...data, comments }).ready, false);
  assert.equal(policy.evaluate_review({ ...data, threads: [{ isResolved: false }] }).ready, false);
  const with_findings = { ...data, comments: [summary("new", true)], reviews: [{ user: bot, commit_id: "new", state: "COMMENTED" }], threads: [{ isResolved: true }] };
  assert.equal(policy.evaluate_review(with_findings).ready, true);
  assert.equal(policy.evaluate_review({ ...with_findings, reviews: [] }).ready, false);
  assert.equal(policy.evaluate_review({ ...with_findings, reviews: [{ user: bot, commit_id: "old", state: "COMMENTED" }] }).ready, false);
});

test("a no-findings receipt for the exact head counts after earlier findings, and nothing else does", () => {
  const head = "dad04b4b13ae041cbf8a6abdf17bcabb57cf0105";
  const receipt = (sha, text = "Didn't find any major issues. Keep it up!", user = bot) =>
    ({ user, body: `<!-- codex-review-receipt:v1 -->\n\nCodex Review: ${text}\n\n**Reviewed commit:** \`${sha}\`` });
  const state = (extra = {}) => ({ user: bot, updated_at: "2026-11-24T19:34:00Z", body: `<!-- codex-pull-request-review-summary -->\n<!-- codex-review-state:v1 ${JSON.stringify({ code_review: { commit_sha: head, status: "completed", has_any_findings: true, has_unresolved_findings: false, ...extra } })} -->` });
  const data = { head, comments: [state(), receipt("dad04b4b13")], reviews: [], threads: [{ isResolved: true }] };
  assert.equal(policy.evaluate_review(data).ready, true);
  // Another commit, findings, a spoofed author, unresolved findings or an open thread: not ready.
  for (const comments of [
    [state(), receipt("0123456789")],
    [state(), receipt("dad04b4b13", "Here are some automated review suggestions")],
    [state(), receipt("dad04b4b13", undefined, { id: 1, type: "User" })],
    [state({ has_unresolved_findings: true }), receipt("dad04b4b13")],
    [receipt("dad04b4b13")],
  ])
    assert.equal(policy.evaluate_review({ ...data, comments }).ready, false);
  assert.equal(policy.evaluate_review({ ...data, threads: [{ isResolved: false }] }).ready, false);
});

test("the trusted workflow runs the same policy covered by these tests", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../security/review-policy.cjs", import.meta.url), "utf8").replaceAll("\r\n", "\n").replace("module.exports = { evaluate_review };", "").trim();
  const workflow = readFileSync(new URL("../.github/workflows/review-readiness.yml", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const inline = workflow.split("          script: |\n")[1].split("\n").map(line => line.slice(12)).join("\n");
  assert.ok(inline.includes(source));
  assert.doesNotMatch(workflow, /uses: actions\/checkout/);
});

async function workflow_harness() {
  const { readFileSync } = await import("node:fs");
  const workflow = readFileSync(new URL("../.github/workflows/review-readiness.yml", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const script = workflow.split("          script: |\n")[1].split("\n").map((line) => line.slice(12)).join("\n");
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const run = new AsyncFunction("github", "context", "core", script);
  const head = "abc123";
  const statuses = [], messages = [], lookups = [];
  const pr = { number: 7, state: "open", draft: false, head: { sha: head } };
  const evidence = { current_pr: pr, comments: [summary(head)], threads: [], legacy_checks: [], commit_statuses: [] };
  const rest = {
    pulls: { get: async () => ({ data: evidence.current_pr }), listReviews: async () => [], listCommentsForReview: async () => [] },
    issues: { listComments: async () => [], createComment: async ({ body }) => { messages.push(body); }, updateComment: async () => {} },
    checks: { listForRef: async () => ({ data: { check_runs: [] } }) },
    repos: { listCommitStatusesForRef: async () => [], createCommitStatus: async (data) => { statuses.push(data); } },
  };
  const github = {
    rest,
    paginate: async (fn, query) => {
      if (fn === rest.issues.listComments) return evidence.comments;
      if (fn === rest.checks.listForRef) {
        lookups.push(query);
        return query.filter === "latest" ? evidence.legacy_checks.filter(item => !item.superseded) : evidence.legacy_checks;
      }
      return [];
    },
    graphql: async () => ({ repository: { pullRequest: { reviewThreads: { nodes: evidence.threads, pageInfo: { hasNextPage: false } } } } }),
  };
  github.paginate.iterator = async function* (fn, query) {
    assert.equal(fn, rest.repos.listCommitStatusesForRef);
    assert.equal(query.ref, evidence.current_pr.head.sha);
    yield { data: [{ context: "Unrelated check" }] };
    yield { data: evidence.commit_statuses };
  };
  const context = { repo: { owner: "a", repo: "b" }, payload: { pull_request: { number: 7 } }, serverUrl: "https://github.com", runId: 9 };
  const core = { error: () => {}, summary: { addHeading() { return this; }, addRaw() { return this; }, async write() {} } };
  return { workflow, head, statuses, messages, lookups, evidence, github, context, execute: () => run(github, context, core) };
}

test("workflow publishes a commit status only from trusted refs and fails closed on API errors", async () => {
  const { workflow, head, statuses, github, execute } = await workflow_harness();
  assert.match(workflow, /statuses: write/);
  assert.match(workflow, /github.ref == format\('refs\/heads\/\{0\}', github.event.repository.default_branch\)/);
  assert.doesNotMatch(workflow, /^  pull_request(?:_review)?:/m);
  assert.doesNotMatch(workflow, /github\.rest\.checks\.(create|update)/);
  await execute();
  assert.deepEqual(statuses.map((status) => status.state), ["pending", "success"]);
  assert.ok(statuses.every((status) => status.sha === head && status.context === "Review readiness"));

  statuses.length = 0;
  github.graphql = async () => { throw new Error("API unavailable"); };
  await assert.rejects(execute(), /API unavailable/);
  assert.deepEqual(statuses.map((status) => status.state), ["pending", "failure"]);
});

test("a blocking legacy check requires a fresh PR head even after a clean review", async () => {
  for (const legacy of [{ status: "in_progress", conclusion: null }, { status: "completed", conclusion: "failure" }]) {
    const { head, statuses, evidence, lookups, messages, execute } = await workflow_harness();
    evidence.legacy_checks = [{ name: "Review readiness", app: { slug: "github-actions" }, ...legacy }];
    await execute();
    assert.deepEqual(lookups, [{ owner: "a", repo: "b", ref: head, check_name: "Review readiness", filter: "latest", per_page: 100 }]);
    assert.deepEqual(statuses.map((status) => status.state), ["pending", "failure"]);
    assert.match(messages[0], /Update the PR branch after the new workflow is on main/);

    statuses.length = 0;
    const new_head = "def456";
    evidence.current_pr = { ...evidence.current_pr, head: { sha: new_head } };
    evidence.legacy_checks = [];
    await execute();
    assert.equal(statuses.at(-1).state, "failure", "the old clean review cannot approve the new head");
    statuses.length = 0;
    evidence.comments = [summary(new_head)];
    await execute();
    assert.equal(statuses.at(-1).state, "success");
    assert.equal(statuses.at(-1).sha, new_head);
  }
});

test("passing or unrelated checks do not prevent a verified commit status", async () => {
  const { statuses, evidence, execute } = await workflow_harness();
  evidence.legacy_checks = [
    { name: "Review readiness", app: { slug: "github-actions" }, status: "completed", conclusion: "success" },
    { name: "Review readiness", app: { slug: "another-app" }, status: "completed", conclusion: "failure" },
    { name: "Required assurance", app: { slug: "github-actions" }, status: "completed", conclusion: "failure" },
  ];
  await execute();
  assert.deepEqual(statuses.map((status) => status.state), ["pending", "success"]);
});


test("scheduled refresh reuses an unchanged recent status without hiding a new blocker", async () => {
  const { statuses, evidence, context, execute } = await workflow_harness();
  context.eventName = "schedule";
  const previous = {
    context: "Review readiness", state: "success", description: "Final commit reviewed; conversations resolved",
    updated_at: new Date().toISOString(), creator: { login: "github-actions[bot]" },
  };
  evidence.commit_statuses = [previous];
  await execute();
  assert.deepEqual(statuses, []);

  evidence.threads = [{ isResolved: false }];
  await execute();
  assert.deepEqual(statuses.map((status) => status.state), ["failure"]);

  statuses.length = 0;
  evidence.threads = [];
  previous.updated_at = "2000-01-01T00:00:00Z";
  await execute();
  assert.deepEqual(statuses.map((status) => status.state), ["success"]);
});

test("a superseded legacy failure does not block the latest successful check", async () => {
  const { statuses, evidence, execute } = await workflow_harness();
  const legacy = { name: "Review readiness", app: { slug: "github-actions" }, status: "completed" };
  evidence.legacy_checks = [
    { ...legacy, conclusion: "success" },
    { ...legacy, conclusion: "failure", superseded: true },
  ];
  await execute();
  assert.deepEqual(statuses.map((status) => status.state), ["pending", "success"]);
});


test("an event-driven recheck clears a previous success before reading fresh evidence", async () => {
  const { evidence, github, statuses, context, execute } = await workflow_harness();
  context.eventName = "issue_comment";
  evidence.commit_statuses = [{
    context: "Review readiness", state: "success", description: "Final commit reviewed; conversations resolved",
    updated_at: new Date().toISOString(), creator: { login: "github-actions[bot]" },
  }];
  github.graphql = async () => {
    assert.deepEqual(statuses.map(({ state }) => state), ["pending"]);
    throw new Error("Review evidence is unavailable");
  };
  const publish = github.rest.repos.createCommitStatus;
  github.rest.repos.createCommitStatus = async (status) => {
    if (status.state === "failure") throw new Error("Status API is unavailable");
    return publish(status);
  };
  await assert.rejects(execute(), /Review evidence is unavailable/);
  assert.deepEqual(statuses.map(({ state }) => state), ["pending"]);
});
