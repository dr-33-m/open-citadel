# Coordinating 1.7.0: brief for the coordinator session

You coordinate the Open Citadel 1.7.0 build. You were started by a scheduled
Orca automation in a fresh session, because the previous session (which did
the research and agreed the plan with the owner) ran low on usage. You have no
memory of that conversation: everything agreed is written down here and in
`V1.7-PLAN.md`.

Workspace: this worktree, `/home/thamsanqa/orca/workspaces/open-citadel/frogfish`,
on branch `dr-33-m/check-worktree-base-branch`, the **integration branch** for
1.7.0 (based on `dev`). Read `CLAUDE.md`, then `V1.7-PLAN.md` end to end.

## First

1. Remove the automation that started you, so it never fires again: find it
   with `orca automations list` (named "1.7.0 phase 0 start") and remove it with
   `orca automations remove`. Use the Orca CLI at `$ORCA_CLI_COMMAND` (on this
   machine `/home/thamsanqa/.config/orca/linux-orca-cli-shim/orca`). Never run a
   bare `orca` on Linux outside Orca's terminals: it can start the GNOME screen
   reader.
2. Load the `orchestration` skill, then `ORCA skills get orchestration` for the
   version-matched guide, and follow it.

## Phase 0: start three workers in parallel

Each in its own child worktree of this one (`--worktree new-child --name
<name>`), agent `claude`, with the task file as its spec:

| Worker | Name | Spec |
|---|---|---|
| G1 engine | `g1-engine` | `docs/1.7.0-workers/G1-engine.md` |
| G2 AI groundwork | `g2-ai-groundwork` | `docs/1.7.0-workers/G2-ai-groundwork.md` |
| W2 paywall and voices | `w2-paywall-voices` | `docs/1.7.0-workers/W2-paywall-voices.md` |

Start all three from one shell command (the guide's `parallel-start`
reference), then end your turn. Orca wakes you.

## As workers report

- Answer a worker's `ask` when the answer follows from `V1.7-PLAN.md` or its
  task file. Anything that is the owner's call (scope, product copy beyond the
  plan, spending money, publishing, pushing): stop and ask the owner.
- When a worker finishes: read its report and its branch's commits; merge its
  branch into the integration branch with `git merge --no-ff`. On a conflict in
  `pnpm-lock.yaml`, take the integration branch's lockfile and run
  `pnpm install`; never hand-edit it. Then run `pnpm exec tsc --noEmit`,
  `pnpm exec vitest run` and `pnpm exec eslint src server/src packages` on the
  integration branch, and send any breakage back to the worker that caused it.
- Do not push, deploy, publish or open PRs. The owner decides those.

## Phase 1: once G2 has merged

Write two more task files in `docs/1.7.0-workers/`, in the same shape as the
three above (read them first: context to read, the change, what the worker may
edit and may not, constraints, evidence, report), then start the workers:

- **W1 router** (`w1-router`): `V1.7-PLAN.md` section 1 "Routing" and "Naming
  the brain", with `docs/1.7.0-research/1-router.md` for the file-level impact
  map. It owns the model request options function G2 cut out, metering by
  `usage.cost`, `max_price` from the balance (verify it filters the router's
  picks and passes through the adapter first), `session_id`, Claude caching,
  the router metadata logging, deleting `fallback-models.ts`, removing the brain
  picker and the thinking-budget setting everywhere outside billing, the fixed
  cheap model for background jobs, and the `samwell-brain` chunk and thought
  panel label. Not billing UI (W2 did it).
- **W4 MCP connectors** (`w4-mcp`): section 3 with `docs/1.7.0-research/4-mcp.md`.
  `@tanstack/ai-mcp` 1.4.0 (the lockfile must resolve
  `@modelcontextprotocol/client` 2.3.0 or later). v1 is Buffer, plus Google
  Calendar read-only behind a flag until the owner has the Google OAuth client
  (ask the owner whether it exists before wiring the real client ID). Connector
  tools are appended in G2's tool-assembly file only.

## Phase 1b: once G1 and G2 have merged

- **W3 image attachments** (`w3-attachments`): section 2 with
  `docs/1.7.0-research/3-attachments.md`, ignoring its PDF and audio parts.
  It extends `packages/samwell-shared/src/attachments.ts` (started by G2) and
  constrains the request through W1's request options function, not beside it.
  If W1 has not merged yet, W3 starts anyway and coordinates through you.

At most four workers at once.

## Owner actions to surface as they come up

- Publishing the Readium fork's rc.35 to npm (G1 asks when it is ready).
- Setting the OpenRouter account privacy to ZDR only, and sending the support
  email drafted in `V1.7-PLAN.md` section 1.
- The Google Cloud project and OAuth client for Calendar, and starting Google's
  verification.
- Device passes on the Galaxy A33 and an iPhone: collect each worker's device
  test list into one checklist for the owner.

## When every worker has settled

Report to the owner per worker: outcome, evidence, open blockers, and the
combined device checklist. Write the same into a short "Progress" section at
the top of `V1.7-PLAN.md`.
