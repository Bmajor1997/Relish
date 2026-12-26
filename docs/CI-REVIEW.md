# Checks and review before merging

`Assurance` is the entry point for pull requests, main-branch pushes and weekly scans. It always runs security checks; Relish also always runs backend, recipe and mobile checks. Native/build suites run when their input paths change. `Required assurance` fails for any failed/cancelled suite and for missing mandatory jobs. A skipped optional suite means its inputs did not change.

Protect `main` with required pull requests, `Required assurance`, `Review readiness`, resolved conversations, and up-to-date checks. Do not permit force pushes, branch deletion or administrator bypass. These are repository settings, not something a YAML file enforces. A solo owner cannot supply their own independent approval; add a second reviewer before requiring a human approval count.

Codex must review the **current PR head**, and all review conversations must be resolved. When Codex is out of usage, the [Claude fallback](REVIEW_FALLBACK.md) reviews it instead. After a substantive push, request `@codex review`. For each finding, fix it and test the failure, or explain why it is accepted before resolving the conversation. A completed old review does not approve new commits. The review workflow verifies the bot identity and exact commit through GitHub APIs; it never checks out PR code with its write token.

The **Final commit review** workflow maintains one review/check report per PR. GitHub sends its ordinary notification when the report is first posted to subscribers; existing Codex notifications remain controlled by GitHub notification settings. This does not create a separate SMTP service or disable existing mail. The report includes repository, PR, commit, severity links, unresolved threads and next actions. Test/build enforcement remains the separate required assurance check.

After resolving threads, run **Actions > Final commit review > Run workflow**, entering the PR number. It also refreshes when a PR changes, when Codex posts or updates its summary comment, and every 30 minutes.

### Migrating from check runs to a commit status

Keep the required check named `Review readiness`. The workflow publishes its decision as a commit status so it is not tied to a GitHub Actions check suite. GitHub requires both results to pass if a head commit has an old check run and a new status with that name. For an existing PR with a blocking legacy check, update the PR branch **after** the new workflow is on `main` and request Codex review on the new head. Rerunning on the old head will not retire its check run. If GitHub still shows `Expected` on an old head despite a successful status, use a fresh head as well.

Before deployment, confirm the required context accepts the GitHub Actions status source and that all required checks and the final Codex review pass on the rollout PR. After deployment, verify the required status is recognized on a fresh PR head. Do not disable branch protection as a migration step. [GitHub's required-status troubleshooting guide](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks) explains both behaviors.

Coverage thresholds are explicitly scoped to the files listed in test configuration. They are not a whole-product coverage score. Native smoke builds use public debug signing for verification only; store signing and real purchases remain separate manual release/testing activities.

## Recipe and allergen changes

Recipes are rebuilt from source and checked for consistency. Allergen findings now fail CI, including warnings found in cocktail garnishes. Explicitly named substitutes are evaluated for each allergen independently, so coconut milk does not hide peanuts and vegan butter does not hide separate milk.

Correct the source recipe and regenerate its data when a warning is valid. For a reviewed false positive, add its exact fingerprint, explanation, reviewer and expiry date to `data/recipes/allergen-review.json`. Ingredient changes invalidate the exception. Never bulk-accept warnings. Run `python scripts/check_allergens.py` and the recipe checker tests before requesting review. A passing keyword check cannot establish allergy safety or eliminate cross-contact.

Backend coverage gates all measured server files at 90% lines, 80% branches and 85% functions. Mobile coverage gates the explicitly listed API, recipe and purchase logic at 80% lines/statements/functions and 75% branches.
