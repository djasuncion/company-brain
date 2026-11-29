# Company Brain

Finds the gaps between how a company should work, how staff say it works, and what its records show.

**Status:** in progress, no results yet.

## Problem
Written procedures go out of date, staff work around them, and records show something else. Nobody compares all three.

## Solution
Compare SOPs, human-led interviews and record exports, list the gaps with sources, and keep the approved answers as a searchable company brain.

## Tech stack

| Part | Choice |
|---|---|
| Demo | Vite, React, TypeScript (static) |
| Pipeline | Node CLI and local Claude Code |
| Tests | Vitest |

## Versioning policy
[Semantic Versioning](https://semver.org/), with changes in [CHANGELOG.md](CHANGELOG.md).

## Project Guidelines for AI Contributors
Follow [AGENTS.md](AGENTS.md). Scope and architecture limits are in [docs/BRIEF.md](docs/BRIEF.md). Primary goal: One rule, three versions: the SOP, the staff and the records disagree, each with its source.
