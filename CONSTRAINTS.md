# Constraints

What "good enough to merge" means for this repo, with the command behind each number. An agent reads this before writing code and never weakens it to make a change pass: fix the code, or add a dated exception below and say so in the PR. Tightening a number needs no discussion; loosening one does (`docs/DECISIONS.md` → D-12).

Last reviewed: 2026-11-21 by @ankit-tiwari-dev

## Floor (always enforced, blocks from day one)

Checked by `npm run check:floor` (`scripts/floor-guard.ts`) on the diff against `origin/main`: after every agent edit and in CI.

- No new suppression comments: `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, `eslint-disable`, `istanbul`/`c8`/`v8 ignore`, `nosemgrep`, `gitleaks:allow`
- No unfinished work: a "not implemented" throw, an empty `catch {}`, a new `TODO` or `FIXME`
- No easier tests: no `.skip`, `.todo` or `.only`, no `{ skip: true }`, no deleted test file, no assertion removed from a test that stays
- No secrets in source: gitleaks over the full history (`.github/workflows/security.yml`)
- This file is not weakened: no threshold loosened, rule removed, exception added or extended, or path added to `.constraintsignore`

## Enforced with numbers

| Dimension                 | Rule                                                                                                                              | Checked by                                      | Runs at      | Blocking        |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------ | --------------- |
| Types                     | Zero type errors                                                                                                                  | `npm run typecheck`, `npm run build` (`.tsx`)   | task end, CI | yes             |
| Lint                      | Zero ESLint errors                                                                                                                | `npm run lint`                                  | task end, CI | yes             |
| Format                    | Prettier reports no file                                                                                                          | `npm run format:check`                          | task end, CI | yes             |
| Repo rules                | `scripts/hygiene.ts` reports nothing                                                                                              | `npm run hygiene`                               | CI           | yes             |
| Tests                     | Every test passes on Linux, Windows and macOS with Node 22 and 24                                                                 | `npm test`                                      | CI           | yes             |
| Container                 | The image builds and serves the dashboard read-only (D-4)                                                                         | `npm run docker:smoke`                          | CI           | yes             |
| Security: code            | No CodeQL alert                                                                                                                   | CodeQL (`security.yml`)                         | CI           | yes             |
| Security: dependencies    | No known vulnerability without a dated exception in `osv-scanner.toml`                                                            | osv-scanner, dependency review (`security.yml`) | CI           | yes             |
| Coverage of changed lines | >= 80% of added executable lines covered                                                                                          | `npm run check:coverage`                        | task end, CI | from 2026-12-05 |
| Architecture              | backend and frontend never import each other; the backend imports no npm package (D-15); no import cycle; src never imports tests | `npm run check:arch` (dependency-cruiser)       | task end, CI | from 2026-12-05 |
| CLI copies                | Every file in `scripts/cli-copies.ts` matches agentdock-cli `main`; update a copy only with `--sync`                              | `npm run check:cli-copies`                      | CI           | from 2026-12-05 |
| Page LCP                  | at most 1600 ms on every dashboard page                                                                                           | `npm run check:pages` (Lighthouse, desktop)     | CI           | from 2026-12-05 |
| Page CLS                  | at most 0.12 on every dashboard page                                                                                              | `npm run check:pages`                           | CI           | from 2026-12-05 |
| Accessibility             | at most 0 failing serious or critical audits on any dashboard page                                                                | `npm run check:pages` (axe-core via Lighthouse) | CI           | from 2026-12-05 |

Why these numbers:

- **80% of changed lines:** high enough that new code comes with a test, low enough to allow a line no test can reach. The gate counts only lines the coverage report marks executable, in files a test loads; `.tsx` components are not loaded by the tests and are not counted.
- **Pages, measured and held.** On 2026-11-21 the worst page measured LCP 1289 ms, CLS 0.182 and one serious accessibility audit (`label-content-name-mismatch`). After the fixes of 2026-11-22 (self-hosted fonts, a stable first layout, accessible names) the worst desktop page measured CLS 0.094 (Settings) and no serious or critical audit on any page (Windows, Chrome, the seven pages on a seeded throwaway project). LCP is the first measurement plus 25% for run-to-run noise; CLS is the new worst page plus room for CI variance, short of the 0.1 "good" line it should reach next; accessibility is now zero. Re-measure from the CI `constraints` job before 2026-12-05, since CI runs on Linux.
- **2026-12-05:** two weeks of warnings to tune the new gates before they block. `scripts/warn-window.ts` holds the date; after it a failure fails the run.

## Ratchets

Today's value, held. The value moves up when the code improves and never down.

| Metric                  | Today  | Direction                           | Checked by               |
| ----------------------- | ------ | ----------------------------------- | ------------------------ |
| Project line coverage   | 94.81% | must not fall (0.5 point tolerance) | `npm run check:coverage` |
| Project branch coverage | 90.42% | must not fall                       | measured only            |

Measured 2026-11-21 with `npm run test:coverage` (Node 26.13, Windows). The 0.5 point tolerance absorbs a moved unrelated file.

## Exceptions

A row whose Rule names a floor-guard rule (`assertion-removed`, `test-deleted`, …) and whose Path holds backticked globs makes `scripts/floor-guard.ts` accept those findings until the Expires date. Adding a row is itself a floor finding once this file is on `main`, so every exception reaches a reviewer.

A new row passes CI only with the developer's sign-off (D-16):

1. Add the row in the same pull request as the change it covers, with every cell filled: ID (`E<n>` or `W<n>`), the floor rule, at least one backticked path, a reason a reviewer can judge, an `@owner`, and an expiry in the future and at most a year away.
2. The developer reads the row in the diff and adds the `exception-approved` label to the pull request. CI re-runs, and `check:floor` lets complete new rows pass, printing each signed-off ID.
3. The label signs off new rows and nothing else. A deleted test, a removed assertion, a skipped test or a weakened rule that no row covers still fails, and so does an incomplete row. Locally and without the label, a new row always fails.
4. The label stays on through later pushes, so remove and re-add it when the rows change. Agents cannot add it: agentdock-cli's always-on `RULE-BLOCK-SELF-SIGNOFF` denies a `gh` command that does.

| ID  | Rule              | Path                            | Reason                                                                                                                                                                   | Owner             | Expires    |
| --- | ----------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- | ---------- |
| E1  | assertion-removed | `backend/tests/backend.test.ts` | The loop-check and cost tests covered `/api/supervisor/loop-check` and `/api/cost/calculate`, which were deleted with their code (L1); nothing is left for them to test. | @ankit-tiwari-dev | 2027-02-20 |

Exceptions for the removal of the model-provider stack (D-15):

| ID  | Rule              | Path                                                                                                                                                                                                                                                                                                                                                                                                                              | Reason                                                                                                                                                                               | Owner             | Expires    |
| --- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- | ---------- |
| E2  | test-deleted      | `backend/tests/claude-adapter.test.ts` `backend/tests/codex-*.test.ts` `backend/tests/context-builder.test.ts` `backend/tests/error-classifier.test.ts` `backend/tests/keychain-reader.test.ts` `backend/tests/openai-compatible-adapter.test.ts` `backend/tests/provider-resolver.test.ts` `backend/tests/supervisor-*.ts` `backend/tests/validate-result.test.ts` `frontend/tests/settings.test.ts` `extension/tests/*.test.ts` | These tested only the model-provider stack, the Settings page and the editor extension, which D-15 removed with their code (#33, #30).                                               | @ankit-tiwari-dev | 2027-02-28 |
| E3  | assertion-removed | `backend/tests/cross-site-get.test.ts` `backend/tests/multi-project.test.ts` `backend/tests/security.test.ts` `frontend/tests/security.test.ts`                                                                                                                                                                                                                                                                                   | The removed assertions targeted the deleted supervisor routes, keychain and Settings page; each test now asserts the same gate on a kept route, or that the API is read-only (D-15). | @ankit-tiwari-dev | 2027-02-28 |

## Known gaps

- A pull request's CI runs that pull request's own workflow and `floor-guard.ts`, so a change to either could set the sign-off without the label. The label is a signal for an honest change, not a guard against a hostile one; changes to `.github/workflows/` and `scripts/floor-guard.ts` need a careful read.
- The page check runs the built dashboard against the real backend, but only in CI: it needs `npm run build` and a Chrome install, and takes over two minutes.
- Coverage does not see the React components (`frontend/src/components/*.tsx`): the tests run under Node, which does not load `.tsx`. The build and the page check are what exercise them.

## When each check runs

| Stage                                          | What runs                                                                      | Budget        |
| ---------------------------------------------- | ------------------------------------------------------------------------------ | ------------- |
| After each agent edit (PostToolUse)            | floor                                                                          | a few seconds |
| Task end (Stop hook, `npm run check:task`)     | lint, format, typecheck, floor, tests with coverage, architecture, in parallel | under 90 s    |
| CI (`make constraints`, the `constraints` job) | all of the above plus the page check, and every existing gate                  | no limit      |

The hooks live in `.claude/settings.json` and call `scripts/agent-check.ts`. The Stop hook runs only when the working tree has uncommitted code changes.
