# Company Brain

Finds the gaps between how a company should work, how staff say it works, and what its records show.

**Purpose:** personal practice in using AI and building apps and automations. Non-commercial, not for sale, and may be shown in a YouTube video.

**Status:** V1 demo on invented data. Results and limits are in [docs/REPORT.md](docs/REPORT.md). Not deployed yet.

## Problem
Written procedures go out of date, staff work around them, and records show something else. Nobody compares all three.

## Solution
AI turns procedures (SOPs) and human-led interviews into statements linked to their source. Plain code checks every quote and counts the records. AI proposes gaps, code rejects those without the required evidence, and a person decides which version is right. Only approved answers reach the searchable brain.

The public demo replays a recorded run. No AI runs in the browser.

## Run it

```
npm ci
npm run dev       # http://localhost:4101
npm run verify    # lint, typecheck, tests, build
npm run score     # re-scores the saved runs, no AI
npm run test:e2e  # browser tests, needs: npx playwright install chromium
```

`npm run pipeline -- --set dev` makes a new local run with your own Claude Code login. The project needs Node 24.10 or later. Set `CLAUDE_BIN` if Claude Code is not found.

## Tech stack

| Part | Choice |
|---|---|
| Demo | Vite, React, TypeScript, Tailwind, shadcn/ui (static files) |
| Pipeline | Node CLI and local Claude Code, no API key |
| Records | `node:sqlite` in memory, read-only |
| Tests | Vitest, Playwright, axe |

## Versioning policy
[Semantic Versioning](https://semver.org/), with changes in [CHANGELOG.md](CHANGELOG.md).

## Project Guidelines for AI Contributors
Follow [AGENTS.md](AGENTS.md). Primary goal: one rule, three versions: the SOP, the staff and the records disagree, each with its source. Scope is in [docs/SPEC.md](docs/SPEC.md).

- AI never writes SQL, never interviews anyone, and never updates an SOP without a person.
- `prompts/`, `src/pipeline/`, `src/shared/`, `package-lock.json` and the data are hashed into each saved run. Changing any of them makes `npm run score` fail for the published runs.
- `eval/holdout/` has had its one run. Do not tune on it.
