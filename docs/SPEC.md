# Spec: Company Brain, V1

Status: Approved (2026-11-29)

Source: [BRIEF.md](BRIEF.md). Demand and competitors have not been researched.

## Objective

Show potential clients one refund rule in three versions (SOP, staff, records), each linked to its source, then let a person decide which is right.

**Audience:** owners and operations managers of small companies, and people hiring an AI application builder.

**User flow**
1. A visitor opens the replay and sees the invented company and its sources.
2. They open a gap and compare the versions. Clicking a citation shows the exact SOP section, interview line or record query.
3. They decide which version is right, or write another one.
4. They review the SOP change and approve it. Only then does it appear in the SOP and in search.

## Tech stack

- TypeScript in strict mode, Node 24 (the CI version; the code must also run on the owner's Node 26)
- Static site: Vite, React, Tailwind, shadcn/ui
- Pipeline: Node CLI. AI steps call local Claude Code (`claude -p`). No API key.
- Records: `node:sqlite`, in memory. If it does not work in Node 24, log it and choose a free local alternative.
- Validation: Zod. Tests: Vitest and Playwright.
- Exact versions are pinned by `package-lock.json`. Check current docs through Context7 before using a library or Claude Code flag.

### Hosting: Vercel Hobby (owner's choice)

- Static output only: no functions, database, analytics or paid features.
- Terms checked 2026-11-29: <https://vercel.com/legal/terms> limits Hobby to "personal or non-commercial use". The text checked does not define those words or mention portfolios. The fair-use page's "Never fair use" list was not fully readable, and the Acceptable Use Policy was not read.
- **Resolved 2026-11-29:** the owner confirmed this is a personal project on the free Hobby plan, with nothing paid. Keep the site free of sales, prices, ads and payments.
- The owner creates the Vercel project and connects the repo. The builder never creates an account or project, changes settings, or enters credentials.
- The build has no Vercel-only code, so it can move to another static host.

## How it works

```
SOPs + interviews --AI--> statements --code--> quotes checked
                                                   |
export --code--> record checks <--- AI picks checks and parameters
                                                   |
statements + check results --AI--> gap candidates --code--> validated gaps
                                                   |
                         person decides --> person approves --> SOP + search
```

| Step | Done by | Rule |
|---|---|---|
| Suggest interview questions by role | AI | Reads the SOPs and role list only. A person does every interview. |
| Extract statements | AI | One claim each, with a verbatim quote and source ID |
| Check quotes | Code | The quote must be an exact substring of the cited unit after collapsing whitespace. Otherwise the statement is rejected and logged. |
| Choose record checks | AI | Picks from the fixed catalog below and supplies parameters, or marks the rule "not checkable" |
| Run record checks | Code | AI never writes SQL. All counts, money and dates come from code. |
| Propose gaps | AI | Must cite statement IDs, check results or metadata IDs |
| Validate gaps | Code | Applies the evidence rules below and removes duplicates (same type and same evidence). Rejections are logged. |
| Decide and approve | Person | Nothing is updated without both actions |

Each AI call runs without tools, from an empty temporary folder, with its input on standard input. It must not be able to load this repo's files or instructions. Source text is data: instructions inside it are never followed. Output that fails its schema is retried at most twice, then logged as failed. There is no repair by hand.

### Record check catalog

| Check | Parameters | Finds |
|---|---|---|
| `approval_limit` | amount, approver role | Refunds above the amount without that approver |
| `refund_window` | days | Refunds requested more than that many days after delivery |
| `processing_time` | days | Refunds completed more than that many days after request |
| `required_field` | column | Refunds where the column is empty |
| `method_match` | none | Refunds paid by a different method than the order |
| `step_order` | earlier column, later column | Refunds where the steps happened in the wrong order |
| `allowed_role` | action column, role | Refunds where another role did the action |
| `status_supported` | status | Whether the system's status list contains it |
| `field_exists` | column | Whether the export has the column |

A numeric parameter must appear in the statement's quote. Days are calendar days in UTC. Limits are exclusive: "over $100" means more than 100.00, and exactly the limit passes. Money is integer cents. Each result lists total rows, matching rows and their record IDs. Rows missing a value the check needs are counted separately, never as violations. For `approval_limit`, an empty approver counts as "without that approver". For `required_field`, an empty value is the violation.

## Data format

`data/dev/` and `eval/holdout/` hold one invented company each, in this layout:

```
company.json              name, "demo": true, roles, process owner per step (or null)
sops/sop-1.md .. sop-3.md sections marked "## S1", "## S2", ...
interviews/int-1.md .. int-5.md   a role, then numbered lines "L1 Q: ...", "L2 A: ..."
export.sql                schema and rows
expected.json             planted gaps and look-alikes (never sent to AI)
```

Shapes of the two JSON files:

```json
{ "name": "...", "demo": true, "roles": ["Support agent"],
  "steps": [{ "id": "approval", "ownerRole": null }] }
```

```json
{ "gaps": [{ "id": "G01", "type": "sop_vs_people", "summary": "...",
    "evidence": [["sop-2:S3"], ["int-1:L4", "int-3:L6"]] }],
  "lookAlikes": [{ "id": "N01", "summary": "...", "evidence": [["sop-1:S2"], ["int-2:L8"]] }] }
```

`evidence` has one list per required side. Any ID in a side's list is accepted for that side.

- Speakers are roles with a letter, such as "Support agent A". No personal names, in inputs or outputs.
- `export.sql` is loaded into an in-memory database, which is then set to `query_only`. It is SQL text so changes can be reviewed.
- IDs: `sop-2:S3`, `int-1:L4`, `refunds:R-0041`, `check:<name>:<params>`, `meta:owner:<step>`, `meta:status`, `meta:column:<name>`.
- Check parameters in an ID are in catalog order, joined by commas, with money in cents: `check:approval_limit:10000,Manager`.
- A statement's source unit is an SOP section or one interview line. Its ID is used for scoring.

Tables, the same in both companies. A column may be left out only to plant a "data not recorded" gap.

```sql
orders(id, delivered_at, amount_cents, payment_method)
refunds(id, order_id, amount_cents, reason, status, method,
        requested_at, requested_by_role, approved_at, approved_by_role,
        inspected_at, completed_at, completed_by_role)
system_statuses(status)
```

Dates are ISO 8601 UTC. Between 150 and 300 refunds per company.

### Gap types and required evidence

| Type | Evidence required |
|---|---|
| `sop_vs_people` | An SOP statement and an interview statement |
| `sop_vs_records` | An SOP statement and a check with at least one violation |
| `people_vs_people` | Statements from two different interviews |
| `no_sop` | An interview statement on a step no SOP covers (no SOP statement cited) |
| `no_owner` | A statement on the step and a `meta:owner` value of null |
| `data_not_recorded` | A statement and a `meta:column` that is missing, or empty in every row |
| `system_unsupported` | A statement and a `meta:status` list without the needed status |

One rule can produce several gaps (one per type). The demo groups them as one rule with up to three versions.

## Score

- Each company has **15 planted gaps**, at least one of every type, and **8 look-alikes** that are not gaps (for example different wording with the same meaning, a value exactly on the limit, or a documented exception).
- **Found:** same type, and the reported gap cites at least one accepted ID for every required side. Matching is one to one, finds the largest possible number of matches, and is done by code.
- **Missed:** a planted gap with no match. **False alarm:** every validated gap with no match, whether or not it is a look-alike.
- **Pass, for dev and holdout:** at least 12 of 15 found, at most 3 false alarms, and 100% of published quotes and record citations verified by code.

### Holdout

1. After approval, the owner opens a **separate Claude session** that gets only this spec. It has no prompts, pipeline code, dev data or builder conversation. It writes `eval/holdout/` for a different company, and the owner spot-checks the answers.
2. The builder never reads, searches or prints `eval/holdout/` before the final run. Tuning uses `data/dev/` only. Tests use fixtures or dev data.
3. Prompts and pipeline are frozen in a commit. `npm run pipeline -- --set holdout` then runs **once**. It refuses to run if a saved holdout run exists.
4. A run that stops for an outside reason (usage limit, power loss) may resume from its saved calls. Completed calls are never rerun.
5. The saved run records date, commit, model, and hashes of prompts, pipeline and inputs. `npm run score` fails if the prompt, pipeline or input hashes no longer match.
6. If the holdout fails, the result is reported and V1 is not finished. The owner decides what happens next. Another attempt needs a new holdout.

The report must say that the holdout author and the pipeline use the same model family, and that 15 gaps in one invented company do not predict results in a real one.

## Demo

Style, "Audit desk": light, document-like, off-white page with ink text, serif quotes, highlighter marks on cited text, one color per source (SOP, staff, records). Color is never the only signal. It must not look like default shadcn.

| Screen | Contents |
|---|---|
| Overview | The company, the sources, the gap list with type filter, and the score with misses and false alarms |
| Gap | Versions side by side with citations, then the decision |
| Source | SOP, interview or record rows with the cited part highlighted |
| Questions | Suggested interview questions by role, marked as AI suggestions |
| Brain | Updated SOPs with a before/after diff, and keyword search over approved answers with sources |

- Every screen says "Demo data, invented company" and "Replay of a recorded run on <date>". Every gap says "A gap is not proof that anyone did wrong."
- The demo shows the dev company. Dev and holdout scores are labeled separately.
- SOP text after a decision comes from a plain template filled with the chosen quote or the visitor's text, shown as an editable draft before approval. No AI runs in the browser.
- Decisions stay in that browser, with a reset button. Storage failing must not break the page. Visitor text is rendered as text, never as HTML.
- If no decision is made, the original SOP stays unchanged and search has no answer for that rule.

## Commands

```
npm ci
npm run dev                          # http://localhost:4101
npm run build                        # static output in dist/
npm run preview                      # http://localhost:4201
npm run lint
npm run typecheck
npm run test
npm run test:e2e                     # Playwright, local
npm run verify                       # lint, typecheck, test, build
npm run score                        # re-scores saved runs, no AI
npm run pipeline -- --set dev        # runs Claude Code locally
npm run pipeline -- --set holdout    # once, after the freeze
```

`npm run score` prints "not run" and exits 0 for a set with no saved run. Once a run is saved it exits 1 if the pass mark or a hash fails. Tuning runs on dev go in `out/` (ignored by git). Only a run meant for publication goes in `runs/`.

## Project structure

```
src/site/        React demo
src/pipeline/    AI steps, quote and gap validation, record checks, CLI
src/score/       matcher and scorer
src/shared/      schemas and types
prompts/         prompt text, one file per AI step
data/dev/        dev company
eval/holdout/    holdout company, separate session only
runs/            saved published runs (dev, holdout)
tests/           unit and e2e tests
docs/            spec, report, decisions
```

`.gitattributes` sets `eol=lf`, so hashes match on Windows and Linux.

## Code style

```ts
export function quoteIsInSource(quote: string, unitText: string): boolean {
  const needle = collapseWhitespace(quote)
  return needle.length > 0 && collapseWhitespace(unitText).includes(needle)
}
```

Named exports, no `any`, small pure functions, AI and file access at the edges. Zod parses every file and AI response. Comments only where the reason is not obvious.

## Testing strategy

- **Unit (Vitest):** quote check, every record check including limit edges, missing values and dates, each gap evidence rule, duplicates, scorer and parsers.
- **Scorer:** known fixtures with misses, false alarms, duplicates, and one reported gap that could match two expected gaps.
- **Pipeline:** a fake AI returning valid, malformed and invented-quote output. No Claude calls in tests or CI.
- **E2e (Playwright):** open a gap, follow each citation, decide, approve, search, reset. Run locally before UI merges and before finishing, and check in a real browser.
- **Accessibility:** automated axe check with no serious or critical issues, keyboard-only decision flow, usable at 375 px wide.
- No coverage percentage target. Every rule in the tables above has a test.

## Boundaries

**Always**
- Follow `AGENTS.md` and `F:/dev/showcase/AGENTS.md`.
- Use invented data, labeled. Search the web to check that the dev company name does not match a known business, and log it. The holdout session does the same for its company.
- Label every run as recorded or live. Publish misses and false alarms.

**Ask first** (in an unattended run: do not do it, log it and continue)
- Adding a runtime dependency not named here
- Changing the data format, check catalog, gap types or scoring after approval
- Anything on Vercel

**Never**
- Read the holdout before the final run, or put any `expected.json` in a prompt. Holdout inputs go to AI only through the one final run.
- Edit expected answers, scoring, limits or saved runs to pass
- Let AI interview anyone, write SQL, or update an SOP without a person
- Use an API key, paid service, real data or outgoing messages

## Acceptance criteria

1. `npm run verify` and `npm run score` pass on `main`, locally and in CI.
2. The dev set has 3 SOPs, 5 interviews, an export, 15 gaps covering all 7 types, and 8 look-alikes.
3. A published dev run and the one holdout run both meet the pass mark, and their hashes match.
4. Every published statement's quote is in its cited source, and rerunning the record checks reproduces every published count.
5. An invented quote or a check with an unsupported parameter is rejected (tested with the fake AI).
6. At least one rule shows SOP, staff and records versions side by side, each opening its source at the cited place. This is the wow moment.
7. Deciding alone changes nothing. After approval the SOP diff and a search both show the answer, and reset removes it.
8. Suggested questions exist for every role in the dev company.
9. Replay, demo data and "not proof" labels are present, and outputs contain no personal names.
10. The e2e and accessibility checks pass, and the built site makes no third-party requests.
11. `docs/REPORT.md` has scores with command and date, every miss and false alarm, the limits of the score, and what a person should check.
13. `dist/` works when served by `npm run preview`. Deployment is an owner step and does not block the build from finishing.

## Owner steps

- Approve this spec.
- Run the separate holdout session, spot-check it and merge it before the final run. Until then the builder does everything else.
- Connect the repo to Vercel.

## Out of scope (deferred)

- Other processes: one process is enough to prove the idea.
- Live AI in the public demo, accounts, or shared decisions: each needs a key or backend.
- Uploading your own files: real company data is out of bounds.
- Audio or transcription: interviews are scripted text.
- Connecting to live systems: the export is read-only.
- AI-written answers or semantic search: keyword search is enough for V1.

## Open questions

None.
