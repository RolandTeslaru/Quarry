# Quarry

Read [AGENTS.md](./AGENTS.md) before writing or changing code. It is the canonical
source for this repository's code-writing guidelines, below the user's instructions
and PretzelGraph (`~/Desktop/Pretzel/PretzelGraph`): a pattern PretzelGraph uses
overrides any rule in AGENTS.md or in memory.

Architecture and domain design documents live in [docs/design/](./docs/design/).

## How to work here

- Stay in the assigned Quarry checkout. Follow [local review](.agents/reviewers/README.md).
  Use the three `quarry-*` reviewers only at PR opening and before merging a PR,
  unless explicitly requested. Reviewers never delegate.
- A question gets an answer, and an offer if a change would follow. Only an
  instruction gets edits.
- Fix verified regressions caused by the task within its scope. If a fix requires
  broader changes or a product decision, explain the impact and ask first.
- While the user is still asking for changes, typecheck only. Run tests only when
  they say they're done, and then only the touched files or workspace.
- Stage `.md` files, tests, `*.module.ts` and every mechanical change (renames,
  imports, aliases, spacing, comments, configs), by hunk. Only logic stays unstaged,
  for the user to review.
- Commit and open PRs only when told, on a branch. Then wait for the pz-quality[bot]
  review and address its findings; fixes are committed on the user's word.
- Update `docs/` only when asked, never alongside a code change.
- No diagrams in chat. A diagram goes into `docs/design/*.md`, render-checked, and
  the reply points to it.
- UI work:
  - Load the `human-interface-guidelines` skill.
  - Create test data through the UI, like a user. Report failures; don't debug
    them unasked.
  - After every change, open it at http://127.0.0.1:5173/ in Chrome and look at
    close-ups before reporting.
- After a change to Forge jobs, an API or a protocol, rebuild the IDE and runtime
  images (`npm run build:*`) and restart IDE sessions: they bake shared code.
- Postgres, Redis, GoTrue and SeaweedFS run on overlord (`~/quarry-infra`). The dev
  server, jobs and the IDE run on the Mac.
