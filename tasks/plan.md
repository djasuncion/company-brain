# Implementation Plan: Company Brain V1

Source spec: [docs/SPEC.md](../docs/SPEC.md). Tasks: [todo.md](todo.md).

## Overview

Build the data contract and record checks first, then test the Claude Code call early because it is the biggest unknown. Next build a thin path from a source to the gap screen, then the full pipeline, the rest of the demo, the freeze and the single holdout run.

## Architecture decisions

- **Frozen code is isolated.** The pipeline hash covers `src/pipeline/`, `src/shared/` and `package-lock.json`. The prompt hash covers `prompts/`. Site-only code stays in `src/site/`, so UI work can continue after the freeze. `src/score/` imports from `shared`, never the reverse.
- **One AI adapter.** Every AI step goes through one function taking prompt, input and schema, with a Claude Code version and a fake version. Candidate flags seen in `claude --help` on 2026-11-29: `--tools`, `--safe-mode`, `--restricted`, `--strict-mcp-config`, `--no-session-persistence`, `--json-schema`, `--output-format`, `--model`. None has been tried. Task 4 finds a working set.
- **A model is fixed per run** and recorded. No fallback model.
- **The site reads one export per run.** `runs/dev/` becomes static JSON at build time. The site never imports pipeline code or `expected.json`.
- **The scorer uses maximum one-to-one matching**, not first match.
- **Hidden holdout.** `.ignore` excludes `eval/holdout/` from ripgrep searches, and tests, lint and formatting exclude it. Before the final run only these may read it: the owner's holdout session, and the CI score step, which reads it only if a holdout run exists.
- **Expected answers come before prompts.** The dev gaps and look-alikes are committed before the first prompt is written.

## Order

```
1 scaffold -> 2 schemas -> 3 checks ---+
                  |                    |
                  +-> 4 AI adapter     |
                  +-> 5 dev sources -> 6 dev records -> 7 gap rules
                                                         |
     8 scorer <------------------------------------------+
                                                         |
     9 statements -> 10 choose checks -> 11 gaps -> 12 questions
                                                         |
     13 site shell -> 14 gap + sources -> 15 decisions -> 16 brain -> 17 remaining screens
                                                         |
     18 tune and save dev -> 19 freeze -> 20 holdout run -> 21 report -> 22 finish
```

Tasks 13 to 16 can start on a hand-made fixture after task 8, labeled as a fixture and never published. At most two subagents at a time.

## Git

- `main` requires the `verify` check, and that needs `package.json`, so the first pull request is task 1. Its branch starts from `docs/spec`, so it also carries the spec and this plan.
- Then one branch and pull request per task, with the checks in `F:/dev/showcase/AGENTS.md`, including a fresh reviewer before each merge.
- Check each diff for private paths and personal details before pushing.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| `claude -p` cannot run without tools and repo context, or uses the project's instructions | High | Task 4 tests it with a planted marker before anything depends on it |
| Usage limit, shared with nine other projects | High | Save each call and resume. Small inputs. Tune with few runs. |
| The holdout is malformed, since its author sees only the spec | High | The owner runs `npm run check-data -- --set holdout`, which prints counts and error locations but no contents |
| Pass mark not met on dev | High | Tune prompts on dev only. After 3 failed attempts at one cause, log it and continue with other work. |
| Overfitting to dev | High | Holdout is a different company, hidden and run once |
| Prompt or pipeline changes after the freeze | Medium | `npm run score` compares hashes. Task 19 is the last change. |
| A real but unplanted gap counts as a false alarm | Medium | Reported as it is. Wrong expected answers are logged, not edited. |
| `node:sqlite` differs between Node 24 and 26 | Medium | CI runs 24. Task 3 tests it early. |
| Holdout not ready | Medium | Tasks 1 to 19 do not need it. Otherwise stop after 19, report the block, and finish what is left in 21. |

## Owner steps

1. None for the holdout: a fresh subagent writes it in its own worktree and a second one checks it (see DECISIONS.md, 2026-11-29).
2. When the demo is ready: connect the repo to Vercel (free Hobby plan).

## Open questions

None for the build.
