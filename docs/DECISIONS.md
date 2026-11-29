# Decisions

One line each, newest last: `YYYY-MM-DD: decision. Why.`
2026-11-29: deploy on the Vercel free Hobby plan, nothing paid. The owner confirmed this is a personal project.
2026-11-29: a fresh subagent writes the holdout instead of a separate owner session, and a second one checks it. The shared rules changed and win over the spec. The report must say so.
2026-11-29: TypeScript 6.0 instead of 7. typescript-eslint 8.74 supports versions below 6.1 only.
2026-11-29: record checks live in `src/shared/`, not `src/pipeline/`, because the scorer reruns them. Still frozen by the pipeline hash.
2026-11-29: `status_supported` and `field_exists` describe the system, not refunds, so they do not count as the violation in `sop_vs_records`. The holdout author raised this spec ambiguity in general terms, without any data. Decided from the spec text alone.
2026-11-29: Claude Code calls use `-p --safe-mode --tools "" --strict-mcp-config --disable-slash-commands --no-session-persistence` with `CLAUDE_CODE_DISABLE_ADVISOR_TOOL=1`, from an empty folder, with any API key removed from the environment. `npm run check-isolation` (Claude Code 2.1.332, claude-opus-5-5) returned `{"marker": null, "note": null, "tools": []}`. A control call without these flags did return the planted marker. Without the variable the `advisor` tool stayed available.
2026-11-29: model for every run: claude-opus-5-5, no fallback.
2026-11-29: the dev company is Quillbarrow Home (one web search, no business found by that name). Tasks 5 and 6 share one branch, since the answers and the rows depend on each other.
2026-11-29: review fixes. ATTACH and VACUUM are blocked by a SQLite authorizer (needs Node 24.10). Blank text counts as missing. A column the export lacks makes every row missing, never a violation. Roles, methods and statuses are compared without letter case. Evidence shape is checked per gap type from the spec table.
2026-11-29: tasks 2 to 11 go in one pull request instead of one each, to use fewer review runs. The owner asked to save usage.
2026-11-29: dev tuning run 1 (first prompts, commit of feat/pipeline): 14 of 15 found, 0 false alarms, missed G09 (two staff versions of who inspects, absorbed by the no-owner gap). The prompt for gaps now says both can be reported.
2026-11-29: dev tuning run 2: 15 of 15 found, 0 false alarms, 0 unverified. Tuning stops here. The dev company was written by the same model that reads it, so this score says little about a real company.
2026-11-29: after review, `npm run score` rebuilds each saved run from its saved AI replies and fails if anything differs. Any error except an outside one uses up the holdout attempt.
2026-11-29: the demo branch is feat/demo, built in the holdout author's worktree after switching it to a branch without eval/holdout. Tasks 13 to 17 share one pull request.
2026-11-29: added @base-ui/react, class-variance-authority and cn. They are what shadcn/ui components import.
2026-11-29: demo review fixes. A rule can cite several SOP sections, so each gets an editable draft, and the template changes only the disputed one. An approval stays live until a newer draft is approved.
2026-11-29: mistake: a `git add -A` on the pipeline branch committed src/site/generated/replay.json (demo data built from the dev tuning run and invented dev data, nothing from the holdout), and pull request 3 published it. It is now untracked and ignored. It stays in history.
2026-11-29: published dev run recorded from commit fc2ad53 with claude-opus-5-5: 15 of 15 found, 0 false alarms. This is the freeze: no change to prompts/, src/pipeline/, src/shared/ or package-lock.json after it.
2026-11-29: holdout run once from commit 8262f0f: 15 of 15 found, 1 false alarm. Nothing frozen changed after it.
2026-11-29: the label bar focus test was flaky on the phone size. Cause: the test pressed End, and that animated scroll kept moving while it tabbed (a link was measured at top=-16). With the key press, 7 of 20 measured runs had an overlap; without it, 0 of 20. Removed the press. The test still fails 20 of 20 runs without the CSS fix and passed 40 of 40 with it.
2026-11-29: the owner set the purpose to personal practice: non-commercial, not for sale, may be used in a YouTube video (shared rules, relayed by the coordinator session). Reworded the approved spec's objective line and audience, which had named potential clients and people hiring, and dropped "or mention portfolios" from its Vercel note. Matching wording changed in the README and brief. No scores, runs, prompts, checks, scorer or holdout changed. Vercel's terms remain an owner check.
