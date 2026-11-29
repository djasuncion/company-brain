# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Project folders, rules and brief.
- V1 spec, plan and build scaffold.
- Source parsers, schemas and `npm run check-data`.
- Record loading and nine record checks.
- Isolated Claude Code adapter with saved, resumable calls.
- Dev company with 15 planted gaps and 8 look-alikes.
- Quote and gap validation.
- Scorer with hash, quote and count checks.
- Pipeline: statements, record checks, gaps and interview questions.
- Demo: gaps, sources, decisions, searchable brain, interview questions and scores.
- Published dev run: 15 of 15 planted gaps found, 0 false alarms (invented company, tuned on).
- Single holdout run: 15 of 15 found, 1 false alarm (a documented exception counted as a violation).
- Case study report.

### Fixed
- Leaving the record query screen no longer blanks the demo. Labels stay on screen, and the record table shows the amount next to the record ID. The label bar no longer hides a focused link.
- A rule citing two SOP sections drafts both, and an approval stays live until a newer draft is approved.
