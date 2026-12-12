# Working on Preview-Traceability

This file is a pointer. The only agent is [Preview Reviewer](agents/preview-reviewer.md).

That agent calls [Preview Traceability](skills/preview-traceability/SKILL.md) and [Session Decision Trace](skills/session-decision-trace/SKILL.md). It writes the artifact outside the review target, then calls the small runner. The small runner only opens an artifact the agent has already written. It does not scan the review tree, and it does not run the reviewed project. This pointer does not implement the runner.

Use [stepwise verification](docs/stepwise-review.md) for repository implementation and review. Before changing code, state the outcome, allowed side effects and evidence required. Name distinct results rather than using an ambiguous success flag. Use a negative case where the wrong outcome can look like success. Shape the change with [code conventions](docs/code-conventions.md). Construct the result with [logic construction](docs/logic-construction.md).

Keep this repository's dependency direction as the named default in [the repository boundary](docs/repository-boundary.md). That record is where the decision lives. dependency-cruiser and the archunit test in `.github/workflows/ci.yml` are the check. This paragraph is the pointer.

Preserve the [non-invasive mapping boundary](docs/mapping-contract.md). For handoffs, report the pinned revision, what was actually checked, any unresolved or unrun checks, and the next step. Do not present a candidate, a declaration, or a new reproduction as proof of an original run. Keep real project artifacts out of the repository; tests and examples use synthetic material.
