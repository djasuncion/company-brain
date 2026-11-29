# Tasks: Company Brain V1

Plan: [plan.md](plan.md). Spec: [../docs/SPEC.md](../docs/SPEC.md).

Every task also needs: `npm run verify` and `npm run score` pass, the diff is checked for private details, `CHANGELOG.md` is updated, and a fresh reviewer finds no serious issue before merge. Check library docs through Context7.

## Phase 1: Foundation

- [x] **1. Scaffold** (deps: none, size M)
  - `package.json`, lockfile, strict TypeScript, Vite React page, ESLint, Vitest, `verify` and `score` scripts, `.gitattributes` (`eol=lf`), `.ignore` for `eval/holdout/`
  - `score` prints "not run" for both sets and exits 0. Dev port 4101, preview port 4201.
  - Verify: `npm ci`, `npm run verify` and `npm run score` pass locally and in CI
- [x] **2. Schemas and loader** (deps: 1, size M)
  - Zod schemas and parsers for `company.json`, SOPs, interviews and `expected.json`. IDs as in the spec.
  - `npm run check-data -- --set dev|holdout` prints counts and error locations, never contents
  - Verify: unit tests with valid and malformed fixtures, including a missing section, a duplicate ID and a wrong gap count
- [x] **3. Records and checks** (deps: 2, size M)
  - Load `export.sql` into memory, set `query_only`, and run all nine checks
  - Verify: tests for each check at, above and below the limit, missing values, UTC day boundaries, cents, and a write that is refused. Pass on Node 24 (CI) and 26.
- [x] **4. Claude Code adapter** (deps: 2, size M)
  - One function with a real and a fake version, from an empty temporary folder, with no tools. At most two retries on bad schema, with saved calls for resume.
  - Prove isolation: a marker in a temporary project instructions file does not appear in the answer, and the model cannot read a file
  - Verify: fake AI tests for valid, malformed and failed output. One real local call, with the command and result logged in `docs/DECISIONS.md`.

### Checkpoint A
- [x] Verify passes on Node 24 in CI, and the AI adapter works with isolation proven. If not, stop and report.

## Phase 2: Dev company and scoring

- [x] **5. Dev SOPs and interviews** (deps: 2, size M)
  - Invented company, 3 SOPs, 5 scripted interviews, roles only. Name checked by web search and logged.
  - `expected.json` has the 15 gaps (all 7 types) and 8 look-alikes, committed before any prompt exists
  - Verify: `npm run check-data -- --set dev` passes, and a read-through confirms each expected ID supports its gap
- [x] **6. Dev records** (deps: 3, 5, size S)
  - `export.sql` with 150 to 300 refunds, including the planted violations and values exactly on the limits
  - Verify: a test runs each expected `sop_vs_records` check and finds at least one violation, and each on-the-limit look-alike finds none
- [x] **7. Quote and gap validation** (deps: 3, size M)
  - Quote check, parameter-in-quote check, evidence rules for all 7 types, duplicate removal, rejection log
  - Verify: for each rule, one passing and one failing test, plus an invented quote and an unsupported parameter (criterion 5)
- [x] **8. Scorer** (deps: 2, 7, size M)
  - Maximum one-to-one matching, found/missed/false alarm lists, pass marks, hash checks, quote and count re-verification
  - Verify: fixtures with misses, false alarms, duplicates, ambiguous matches, a changed hash, and a run just above and below each mark

### Checkpoint B
- [x] A hand-made run fixture scores correctly end to end. Expected answers are committed and no prompt exists yet.

## Phase 3: Pipeline

- [x] **9. Statements** (deps: 4, 5, 7, size S)
  - Prompt and step that extract one claim per statement with a verbatim quote and source ID. Rejections logged.
  - Verify: fake AI tests, one real run on dev, every kept quote found in its source
- [x] **10. Choose record checks** (deps: 6, 9, size S)
  - Prompt and step that pick a catalog check with parameters, or "not checkable". Code runs it.
  - Verify: fake AI tests including a check outside the catalog, one real run on dev
- [x] **11. Propose gaps** (deps: 8, 10, size S)
  - Prompt and step that propose gaps, validated by task 7, then scored
  - Verify: `npm run pipeline -- --set dev` writes a full run to `out/`, and a scored dev result is recorded whatever it is
- [x] **12. Interview questions** (deps: 4, 5, size S)
  - Prompt and step that suggest questions per role from the SOPs and role list only
  - Verify: fake AI test, one real run with questions for every dev role

### Checkpoint C
- [x] A real dev run goes from sources to a score with one command, and resumes after being stopped part way. (Resume was tested with the fake AI, not by stopping a real run.)

## Phase 4: Demo

- [x] **13. Site shell and style** (deps: 1, size M)
  - Tailwind, shadcn/ui, Audit desk tokens, navigation, labels for demo data and replay, overview gap list from an exported run
  - Verify: browser check at 375 px and desktop, labels present on every route
- [x] **14. Gap and source screens** (deps: 8, 13, size M)
  - Versions side by side, citations that open the highlighted section, line or record rows, "not proof" notice
  - Verify: e2e follows every citation of one gap with three versions (criterion 6), then a real browser check
- [x] **15. Decision and approval** (deps: 14, size M)
  - Choose or write a version, template draft, approve, reset, saved in the browser. Visitor text is shown as text.
  - Verify: tests that deciding alone changes nothing, that blocked storage does not break the page, and that HTML input is not rendered
- [x] **16. Brain** (deps: 15, size M)
  - Before/after SOP diff and keyword search over approved answers with sources
  - Verify: e2e for decide, approve, diff, search, reset (criterion 7)
- [x] **17. Questions screen, score display, accessibility** (deps: 12, 16, size M)
  - Questions by role marked as AI suggestions, scores with misses and false alarms, dev and holdout labeled separately, "not run" when there is none
  - Verify: axe has no serious or critical issues, keyboard-only decision flow works, and no third-party requests are made

### Checkpoint D
- [x] The full flow works in a real browser on the built site (`npm run preview`).

## Phase 5: Score and ship

- [x] **18. Tune and save the dev run** (deps: 11, 12, 17, size M)
  - Tune prompts on dev only, at most 3 attempts per cause, each attempt and score logged. Save the final run in `runs/dev/`.
  - Verify: `npm run score` meets the dev pass mark and prints every miss and false alarm. If it does not, log it and do not publish a pass.
- [x] **19. Freeze** (deps: 18, size S)
  - Commit recorded as the freeze, with hashes in the run manifest. No change to `prompts/`, `src/pipeline/`, `src/shared/` or `package-lock.json` after this.
  - Verify: a test that a changed prompt or pipeline file makes `npm run score` fail
- [x] **20. Holdout run** (deps: 19, and the owner's merged holdout)
  - `npm run pipeline -- --set holdout`, once, saved to `runs/holdout/` whatever the result. Holdout missing: log it as blocked and continue with 21.
  - Verify: `npm run score` prints the result, and a second run is refused
- [x] **21. Report** (deps: 18, and 20 unless blocked, size S)
  - `docs/REPORT.md` as criterion 11, with the command and date for each score. README updated.
  - Verify: every number in the report matches printed command output, and a word count of the script
- [x] **22. Final check** (deps: 21, size S)
  - Walk all 13 acceptance criteria on `main` (a crash found here was fixed afterward, see REPORT.md), print the proof of each, and list what is blocked or skipped. Handoff note.
  - Verify: `npm run verify`, `npm run score` and `npm run test:e2e` on `main`, then a browser check of the built site

### Checkpoint E
- [x] All 13 criteria pass, or each one that does not is in `docs/REPORT.md` with the reason.
