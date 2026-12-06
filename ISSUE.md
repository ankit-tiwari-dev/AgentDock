# Issues

Status flow: FOUND → IN PROGRESS → FIXED. Each entry: symptoms, root cause, fix, verification.

## I-1 · FIXED · Any website could drive the backend API

- **Symptoms:** a page on any site, open in the developer's browser, could post events, run the interview and lock a specification on `127.0.0.1:45820`. The forged event then reached the dashboard.
- **Root cause:** `backend/src/server.ts` sent `Access-Control-Allow-Origin: *`, never checked `Origin` or `Host`, and parsed any body as JSON whatever its `Content-Type`. A `text/plain` POST needs no browser preflight, so even without CORS a plain form could reach the API.
- **Fix:** no CORS headers. Every request needs a `Host` of this machine on the server's port (stops DNS rebinding). A POST needs either no `Origin` (a non-browser client) or the dashboard's own origin, and `Content-Type: application/json`.
- **Verification:** `backend/tests/security.test.ts`, the `regression:` tests for the CORS header, the cross-site POST (403), the `text/plain` POST (415) and the foreign `Host` (403). On the old code they got `*`, 200, 200 and 200.
- **Since D-15:** the API is read-only, so a `text/plain` POST now gets 405 instead of 415; the cross-site POST is still 403.

## I-2 · FIXED · The WebSocket accepted any site, refused a query string, and blocked shutdown

- **Symptoms:** an upgrade with `Origin: https://evil.example` got `101`. `/ws/events?x=1` was refused. `stop()` never returned while a client was connected.
- **Root cause:** the upgrade handler compared the raw `req.url` and did no `Origin` or `Host` check. `server.close()` waits for every socket, and upgraded sockets were never closed.
- **Fix:** the upgrade handler parses the path and applies the same `Host` and `Origin` rules as the API, answering 403 otherwise. `stop()` closes every WebSocket client first (`WebSocketBroadcaster.closeAll`).
- **Verification:** `regression: a WebSocket upgrade from another site is refused` (hung on the old code) and `regression: a WebSocket path with a query string is accepted` (old code: `closed`, expected `101`).

## I-3 · FIXED · Request bodies had no size limit and could be corrupted

- **Symptoms:** a body of any size was buffered in memory. `café` split across two network chunks arrived as `caf��`. Invalid JSON returned "Missing required 'prompt'".
- **Root cause:** `readJsonBody` decoded each chunk to a string on its own and turned every parse error into a `null` body. An exception in a route handler could also call the callback twice.
- **Fix:** collect raw `Buffer` chunks, decode once at the end, reject over 1 MB with 413, answer `400 Invalid JSON body`, and answer 500 at most once if a handler throws.
- **Verification:** `regression: a body over 1 MB is rejected with 413`, `regression: a character split across two chunks arrives intact`, `regression: invalid JSON gets a 400 that says so`.
- **Since D-15:** no route reads a request body; `readJsonBody` and the three tests are removed, and an oversized POST gets 405 unread.

## I-4 · FIXED · The dashboard rendered event data as HTML

- **Symptoms:** an event whose `type` or `data` held markup was inserted into the page as HTML (cross-site scripting). Interview questions and answers were inserted the same way.
- **Root cause:** `frontend/public/index.html` built the timeline rows and the question list with `innerHTML` template strings.
- **Fix:** both are built with `createElement` and `textContent`. The radio-button selector escapes the question id with `CSS.escape`. The connection badge says "Backend connected", because the page cannot tell whether a daemon runs.
- **Verification:** `frontend/tests/security.test.ts` → `regression: the dashboard never builds HTML out of server or event data`. The dashboard is now a Next.js app; the same test scans its sources for `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML` and `insertAdjacentHTML`.

## I-5 · FIXED · The extension sidebar had no CSP and made up a locked spec when the backend was down

- **Symptoms:** the webview ran any inline script and inserted backend data with `innerHTML`. With the backend offline, "Lock Specification" showed a locked spec with `specHash: "sha256-mock-hash"` and criteria nobody chose. "Key saved" was shown before the save finished. The key field suggested an `sk-...` format.
- **Root cause:** `extension/src/sidebar-provider.ts` had no Content Security Policy, used inline `onclick` handlers and `innerHTML`, and its offline `catch` returned sample data.
- **Fix:** a CSP of `default-src 'none'` with a fresh script nonce per page. Click handlers are attached from the script. The questions are built with DOM calls. Offline, the extension posts `backend_offline` and the sidebar shows that message. The alert waits for `key_saved`.
- **Verification:** `extension/tests/security.test.ts`. All five tests failed on the old code (no CSP, `innerHTML` with data, `['interview_locked', 'interview_result']` instead of `['backend_offline', 'backend_offline']`, `(sk-...)` present).

## I-6 · FIXED · The editor extension cannot load

- **Symptoms:** installing the extension registers no command and no sidebar.
- **Root cause:** `extension/src/extension.ts` exports `activateExtension` but no `activate`/`deactivate`, and never calls `registerWebviewViewProvider` or `registerCommand`. `main` points at a `.ts` file with no build step, and `engines.vscode` is `^1.85`, whose runtime cannot strip types. The `run_verification` and `open_browser_dashboard` messages and the `modelProvider`, `modelName` and `backendPort` settings are declared but never handled.
- **Fix (proposed):** decide the extension's scope first, then add a build to JavaScript, an `activate` that registers the view and commands, and a packaging ignore list.
- **Closed:** `extension/` is removed (D-15, agentdock-cli D-17); editor work moves out of this repo.

## I-7 · FIXED · The dashboard showed sample data as if it were live

- **Symptoms:** the overview numbers, the seeded timeline, the verification board ("Verify" only showed an alert) and the diff view never changed.
- **Root cause:** they were fixed HTML, and nothing in `agentdock-cli` sent events to the backend.
- **Fix:** the Next.js dashboard shows only data from the backend. The backend reads the project's `.ctrlplane/audit.db` (the file the CLI daemon writes on every hook call) through a read-only connection, serves it at `/api/dashboard/state`, and streams new rows over `/ws/events` once a second. Panels with no backing data were removed.
- **Verification:** `backend/tests/audit-reader.test.ts` (mapping, counts, polling, read-only, a stopped daemon), `backend/tests/dashboard-api.test.ts` (the endpoint and the stream). By hand: the backend started with `--project` on a project with two recorded hook calls, opened in headless Edge, showed "2 events stored" and "Live stream connected".

## I-8 · FIXED · No license file

- **Symptoms:** the old README claimed MIT, but there is no `LICENSE`. Without one the code is not open source in practice.
- **Fix:** an MIT `LICENSE` file at the repo root (`docs/DECISIONS.md` → D-5). The README's License section names MIT and links to it.
- **Verification:** the README's link target `LICENSE` exists, and `make ci` passes.

## I-9 · FIXED · The dashboard loaded Tailwind from a CDN with no version pin or integrity hash

- **Symptoms:** the old `frontend/public/index.html` ran whatever `https://cdn.tailwindcss.com` served, with the page's full access to the local API.
- **Root cause:** the play-CDN script tag had no version and no `integrity` attribute, and its runtime styles ruled out a strict Content Security Policy.
- **Fix:** the dashboard is a Next.js static export whose scripts and styles are served by the backend. Every HTML response carries a CSP that allows only the page's own files and the inline scripts it shipped with, each by its SHA-256 hash (`backend/src/static-files.ts`).
- **Verification:** `backend/tests/static-serving.test.ts` → `the dashboard page is served with a policy that only runs its own scripts`. By hand: headless Edge reported no CSP violation and the page's scripts ran.

## I-10 · FIXED · `frontend/package.json` pointed at a file that does not exist

- **Symptoms:** `main`, `types` and `exports` named `./src/app.ts`.
- **Fix:** they named `./src/index.ts`. The Next.js frontend now has no `main` or `exports`; the test still checks every workspace.
- **Verification:** `regression: every entry point named in a workspace package.json exists` (old code: `frontend: ./src/app.ts`).

## I-11 · FIXED · One request for `/%` stopped the backend

- **Symptoms:** `GET /%` (or any path with a broken percent-escape) ended the backend process with `URIError: URI malformed`. Any web page could do this with an image tag pointing at `127.0.0.1:45820`.
- **Root cause:** the static-file branch of `backend/src/server.ts` called `decodeURIComponent` with no `try`, inside the request handler, so the exception was uncaught.
- **Fix:** `decodePath` in `backend/src/static-files.ts` returns nothing for a bad escape or a NUL byte, and the server answers 400.
- **Verification:** `backend/tests/static-serving.test.ts` → `regression: a malformed percent-escape gets 400 and the backend keeps running`. On the old code the request never got an answer and the process exited with code 1.

## I-12 · FIXED · The audit log did not store which rule decided a tool call

- **Symptoms:** the dashboard shows "Matched rule: Not recorded", and the Policies tab groups decisions by the first line of their message instead of by rule.
- **Root cause:** the `agentdock-cli` daemon computes `matchedRuleId` for its reply but does not write it to the `events` table, which has no column for it.
- **Fix:** agentdock-cli now writes a `rule_id` column (its own ISSUE.md → I-54). `backend/src/audit-reader.ts` reads it when the column exists and selects `NULL` otherwise, checking on every read because the CLI may add the column while the backend runs. The Policies tab groups by rule ID when there is one.
- **Verification:** `backend/tests/audit-reader.test.ts` → `the rule that decided a call is shown when the CLI stores it` (failed before the reader change); the older tests in that file use the table without the column and still pass. `frontend/tests/events.test.ts` → `when the audit log names the rule, decisions are grouped by rule ID`.

## I-13 · FIXED · Hook calls made while the daemon was stopped never reached the dashboard

- **Symptoms:** with the daemon stopped, the hooks still allow and deny (from local rules), but nothing appears on the dashboard.
- **Root cause:** only the daemon writes `audit.db`; the hook's local fallback records nothing.
- **Fix:** in agentdock-cli (its ISSUE.md → I-55): with no daemon running, the hook writes the call to `audit.db` itself, as the daemon would. Nothing changes here; the dashboard reads those rows like any other. It needs an agentdock-cli version with that fix.

## I-14 · FIXED · The dashboard loads its fonts from Google

- **Symptoms:** opening the dashboard requests `fonts.googleapis.com` and `fonts.gstatic.com`, which tells Google the dashboard is open, and the CSP has to allow both hosts. Lighthouse measured the request as render-blocking (about 350 ms) on every page.
- **Root cause:** `frontend/src/app/styles.css` starts with a Google Fonts `@import`.
- **Fix:** the latin Inter (400–700) and JetBrains Mono (400, 500) woff2 files from `@fontsource` 5.3.0 are committed under `frontend/src/app/fonts/` with their OFL licence and loaded by `@font-face` with `font-display: swap`; the CSP's `style-src` and `font-src` are `'self'` only.
- **Verification:** `regression:` tests in `backend/tests/static-serving.test.ts` and `frontend/tests/assets.test.ts`; Lighthouse shows no render-blocking third-party request.

## I-15 · FIXED · Every Dependabot pull request failed its checks

- **Symptoms:** the weekly dev-dependency PR failed at `npm ci` with `ERESOLVE ... peer typescript@">=4.8.4 <6.1.0" from typescript-eslint`. The CodeQL PRs failed with `Loaded a configuration file for version '4.39.3', but running version '4.39.1'`.
- **Root cause:** `.github/dependabot.yml` let one PR carry TypeScript 7 (typescript-eslint, even its latest release, accepts TypeScript below 6.1) and `@types/node` 26 (the packages support Node 22.18 and newer). It also opened one PR per action, so `github/codeql-action/init` and `/analyze`, which must be the same version, never moved together.
- **Fix:** Dependabot skips major versions of `typescript` and `@types/node`; move those by hand when the tools support them. All GitHub Actions updates come in one PR.
- **Verification:** Dependabot rebuilds its open PRs under the new rules. The dev-dependency PR then holds only the minor updates, and the CodeQL PR updates both steps; each must pass CI before it is merged.

## I-16 · FOUND · Dependabot alert: minimatch denial of service (GHSA-g3hv-75wg-m249)

- **Symptoms:** a moderate alert for `minimatch` 10.2.6. A crafted glob pattern can make matching take very long.
- **Root cause:** `eslint`, `@eslint/config-array` and `@typescript-eslint/typescript-estree` require `minimatch ^10`, even in their latest releases; the fix is in 11.0.1. It is a development dependency only: it runs inside the linter, on glob patterns this repo writes, and is not part of what ships.
- **Fix (waiting):** none yet. It clears when those packages move to minimatch 11, and Dependabot will propose that update. Forcing 11 with an npm `overrides` entry would run the linters on a major version they were not tested with. The alert stays open rather than dismissed, so it is not forgotten.

## I-17 · FIXED · `AGENTDOCK_HOST=0.0.0.0` outside Docker put the API on the network

- **Symptoms:** a request to the machine's LAN address with `Host: 127.0.0.1:<port>` returned the full audit log, and POSTs without an `Origin` started supervisor runs and wrote settings.
- **Root cause:** `parseListenAddress` in `backend/src/server.ts` accepted the wildcard addresses anywhere, and the `Host` check only stops browsers.
- **Fix:** `0.0.0.0` and `::` need `AGENTDOCK_IN_CONTAINER=1`, which the Dockerfile sets; otherwise the backend does not start. Outside a container a connection from anything but loopback is closed.
- **Verification:** `backend/tests/listen-address.test.ts`. `npm run docker:smoke` was not run locally.

## I-18 · FIXED · A waiting approval dropped out of "Needs you" after 500 newer events

- **Symptoms:** one `REQUIRE_MANUAL_APPROVAL` followed by 500 other calls showed nothing waiting, while the all-time count said 1.
- **Root cause:** the Overview card, the sidebar count and Waiting on you were worked out in the browser from the snapshot's newest 500 events (`SNAPSHOT_LIMIT` in `backend/src/audit-reader.ts`).
- **Fix:** `snapshot()` reads the 15-minute window with its own query into `approvals: { windowMs, events }`; `APPROVAL_WINDOW_MS` now lives in `audit-reader.ts` and reaches the browser as `approvals.windowMs`.
- **Verification:** `regression:` tests in `backend/tests/audit-reader.test.ts` and `frontend/tests/pages.test.ts`.

## I-19 · FIXED · An empty or relative `CTRLPLANE_HOME` let the project choose the supervisor and where the key goes

- **Symptoms:** with `CTRLPLANE_HOME` set to `""` or `.ctrlplane`, an agent-written `supervisor.json` turned the supervisor on and the saved key was sent to a URL the agent chose.
- **Root cause:** `backend/src/provider-resolver.ts` and the copied `supervisor-config.ts` used `??`, and nothing refused a relative path.
- **Fix:** `supervisorHome()` treats empty as `~/.ctrlplane` and refuses a relative home or one inside a `--project` folder (`CONFIG_INVALID`); `supervisor-config.ts` is synced from agentdock-cli.
- **Verification:** `backend/tests/supervisor-relative-home.test.ts`.
- **Since D-15:** the supervisor settings and keys are no longer read; `provider-resolver.ts`, `supervisor-config.ts` and the test are removed.

## I-20 · FIXED · A cross-site GET could spend the saved key

- **Symptoms:** a web page's no-cors `GET /api/supervisor/models` made the backend read the key and call the provider with it; each GET of `/api/supervisor/settings` read the keychain twice.
- **Root cause:** the `Origin` check in `backend/src/server.ts` ran only on POST.
- **Fix:** one gate for every method and the WebSocket upgrade: a foreign `Origin`, or `Sec-Fetch-Site` of `cross-site` or `same-site`, gets 403; a page navigation to a non-API path still opens the dashboard; the dev origin still passes.
- **Verification:** `backend/tests/cross-site-get.test.ts`.
- **Since D-15:** the supervisor routes are removed; `backend/tests/cross-site-get.test.ts` now covers the audit-log routes.

## I-21 · FIXED · An unreadable audit log showed as an empty, safe-looking dashboard

- **Symptoms:** with a required column missing, `GET /api/dashboard/state` answered 200 with no events; with the file locked the page said "No audit log found".
- **Root cause:** `snapshot()` in `backend/src/audit-reader.ts` used `query()`, which swallows SQL errors.
- **Fix:** the events, sessions and counts queries are strict and the route answers 503 `DB_UNAVAILABLE` or `SCHEMA_MISMATCH`; the page shows "Can't read the audit log". An older log without `rule_id` or `session_usage` still loads.
- **Verification:** `regression:` tests in `backend/tests/dashboard-api.test.ts` and `frontend/tests/events.test.ts`.

## I-22 · FIXED · `developerAnswers: {}` locked a spec with an API supervisor

- **Symptoms:** with a model provider the empty answers went out as a finalize request and a locked specification came back; with the supervisor off the same body asked questions.
- **Root cause:** `backend/src/server.ts` chose finalize for any truthy `developerAnswers`; the built-in interview treated `{}` as no answers.
- **Fix:** one `interviewMode()` in `supervisor-provider.ts`, used by every provider and the built-in interview, needs a non-blank answer; a body whose answers are not strings gets 400; the dashboard and the extension no longer send `{}`.
- **Verification:** `backend/tests/supervisor-interview-mode.test.ts`.
- **Since D-15:** the interview route and `supervisor-provider.ts` are removed, with the test.

## I-23 · FIXED · Three routes no client called, one of them pushing frames to every dashboard

- **Symptoms:** `POST /api/events/broadcast` let any local process push WebSocket frames to open dashboards; `/api/supervisor/loop-check` and `/api/cost/calculate` were used only by tests.
- **Root cause:** left over from earlier designs in `backend/src/server.ts`.
- **Fix:** the routes, the WebSocket message types no one read, `checkTrajectoryForLoops` and `backend/src/token-pricing.ts` are deleted. The removed assertions are `CONSTRAINTS.md` exception E1.
- **Verification:** `regression: the routes no client called answer 404` (`backend/tests/security.test.ts`).
- **Since D-15:** the test is `regression: the removed and never-called routes answer 404 to a GET and 405 to a POST`.

## I-24 · FIXED · The extension offered a key box whose keys nothing read

- **Symptoms:** the sidebar stored a key in VS Code SecretStorage and said "saved to the OS keychain"; the backend reads keys only from the keychain, through the CLI.
- **Root cause:** `extension/src/sidebar-provider.ts` and `secret-manager.ts` predate D-9 and agentdock-cli D-13.
- **Fix:** the key box, its message and `secret-manager.ts` are removed; the sidebar points to `ctrlplane supervisor set-key`. The extension still cannot load (I-6), so no key was ever stored.
- **Verification:** two `regression:` tests in `extension/tests/extension.test.ts`.

## I-25 · FIXED · The copied `token-pricing.ts` kept a quadratic regex the CLI had fixed

- **Symptoms:** `backend/src/token-pricing.ts` still had `.replace(/@.*$/, "")` after agentdock-cli replaced it (4d20642), reachable through `/api/cost/calculate` with a model name of up to 1 MB.
- **Root cause:** files copied from agentdock-cli were updated by hand when someone remembered.
- **Fix:** `scripts/cli-copies.ts` lists every copy, fails when one differs from agentdock-cli `main`, and `--sync` is the only way to update them. The file itself was later deleted with its route (I-23).
- **Verification:** `scripts/tests/cli-copies.test.ts`; `npm run check:cli-copies` in CI.

## I-26 · FIXED · Every new audit row started its own three-request refresh

- **Symptoms:** a burst of N audit rows started N overlapping refreshes, each fetching the state, then `/api/health`, then `/api/projects`, one after the other; an older answer could land after a newer one and replace it.
- **Root cause:** `frontend/src/components/dashboard.tsx` called `refresh()` for every WebSocket frame, and the backend sends one frame per row.
- **Fix:** `frontend/src/lib/refresh-queue.ts` runs one refresh at a time, coalesces every trigger during it into one more, and drops an answer older than the last one applied. Health and projects are fetched together on mount, on socket open, on a project switch and every 30 s. The first fetch already knows `?project=`.
- **Verification:** `frontend/tests/refresh-queue.test.ts` (51 triggers make 2 fetches; a stale answer is dropped).

## I-27 · FIXED · Pages redid work over every event on each tick

- **Symptoms:** Sessions filtered and sorted all events once per session, and "Ran afterwards" scanned all events for each request (O(n²)), on every 10 s tick and every refresh; the Overview's 1 s clock re-rendered every stream row.
- **Root cause:** derived data computed inside render, with no index, in `frontend/src/components/sessions.tsx`, `overview.tsx`, `waiting.tsx`, `rules.tsx` and `frontend/src/lib/events.ts`.
- **Fix:** `ranAfterwardsIndex()` reads each event's target once and answers by binary search; `sessionSummaries()` groups events once per snapshot; the clock lives in a small `<Ago>` component; derived lists are memoized on the snapshot, and a timeout moves a request out of "Needs you" when its 15 minutes end.
- **Verification:** `frontend/tests/derived.test.ts` checks the index against the old implementation on 400 random event sequences.

## I-28 · FIXED · Pages moved as the first snapshot arrived, and card names did not match their text

- **Symptoms:** Lighthouse measured layout shift above 0.1 on Overview (0.157), Rules (0.290) and Waiting on you (0.246), and a serious `label-content-name-mismatch` on Overview, Rules and Sessions: a card showing "Blocked 54" was named "Blocked: 54. Show blocked calls".
- **Root cause:** pages rendered their empty states before the first snapshot and replaced them when it arrived; buttons carried an `aria-label` that did not start with their visible text.
- **Fix:** pages show one loading box until the first snapshot (`snapshotLoaded()` in `frontend/src/components/page-parts.tsx`); buttons take their name from their visible text, with any hint after it. Long lists use `content-visibility: auto`. Worst desktop CLS is now 0.094 and no page fails a serious or critical audit; the `CONSTRAINTS.md` budgets are tightened to match.
- **Verification:** `frontend/tests/accessibility.test.ts`; `npm run check:pages`.

## I-29 · FIXED · Small page faults: no icon, hashed files not cached, Settings refetching

- **Symptoms:** every page logged a 404 for `/favicon.ico`. Hashed files under `/_next/static/` were served `no-cache`. Settings refetched the provider's model list after every save, and asked for it with no saved key, which the backend answers with 503.
- **Root cause:** no icon in the app; one `Cache-Control` value for every static file (`backend/src/server.ts`); the models effect in `frontend/src/components/settings.tsx` depended on the whole settings object.
- **Fix:** `frontend/src/app/icon.svg`; `public, max-age=31536000, immutable` for `/_next/static/` only; `modelListFor()` in `frontend/src/lib/settings.ts` decides from the picked provider and its key.
- **Verification:** `regression:` tests in `backend/tests/static-serving.test.ts`, `frontend/tests/assets.test.ts` and `frontend/tests/settings.test.ts`.
- **Since D-15:** the Settings page, `frontend/src/lib/settings.ts` and `frontend/tests/settings.test.ts` are removed; the icon and caching fixes stand.

## I-30 · FIXED · The image shipped six known OpenSSL and zlib vulnerabilities

- **Symptoms:** `osv-scanner scan image` on the built image reported 6 known vulnerabilities (1 critical, 4 high, 1 medium) in Alpine's `openssl` 3.5.9-r0 and `zlib` 1.3.2-r1, all with fixes available.
- **Root cause:** the digest-pinned `node:24-alpine` base in `Dockerfile` predates the Alpine fixes, and the newest `node:24-alpine` digest was the same one, so a digest update could not help. The lockfile scan in `security.yml` reads only `package-lock.json` and never saw the image's OS packages.
- **Fix:** the runtime stage runs `apk upgrade --no-cache`, and the release workflow scans the image before publishing it (D-14).
- **Verification:** after the change, `osv-scanner scan image --config osv-scanner.toml` on the built image: "No issues found"; `npm run docker:smoke` passed.

## I-31 · FIXED · The floor guard read a decision ID in a rule row as a changed threshold

- **Symptoms:** a CONSTRAINTS.md row that only moved its decision reference, such as "(D-10)" to "(D-15)" when a decision was superseded, failed `check:floor` with `threshold-changed`. No exception can cover that finding, so a pull request that tightened the row could not pass.
- **Root cause:** `thresholds()` in `scripts/floor-guard.ts:117` takes every number in a row as a threshold and compares them by position, decision, issue, pitfall and ticket numbers included.
- **Fix:** `thresholds()` skips a number that is part of a `D-`, `I-` or `P-` reference or a `#` ticket number. Real numbers in the same row are still compared.
- **Verification:** `regression: a decision, issue or pitfall reference in a rule row is an ID, not a threshold` in `scripts/tests/floor-guard.test.ts` failed with `threshold-changed` before the fix and passes after; a loosened percentage in the same row still fails.

## I-32 · FIXED · A call written in the backend's first second never reached the live stream

- **Symptoms:** a call the daemon wrote within about a second of the backend starting showed up only after a reload; the open dashboard never got it, and its totals stayed one short. The same happened to the first calls of a log the daemon created after the backend started.
- **Root cause:** `AuditReader.poll()` in `backend/src/models/audit-reader.ts` marks where the log ends on its first call, and `startPolling()` in `backend/src/app.ts` made that first call one tick (`POLL_INTERVAL_MS`) after start. A row written in between was taken as part of the log the backend started with. When the log did not exist yet, the first call left no mark, so the first poll after the file appeared marked its end past the rows already in it.
- **Fix:** `startPolling()` marks the end of each log as soon as the server listens, then starts the tick. A log that does not exist yet is marked as empty, so every row written once it appears is streamed.
- **Verification:** `regression: a row written in the first second after start is still streamed` in `backend/test/integration/dashboard-api.test.ts` streamed 0 rows before the fix and 1 after; so did `regression: the first rows of an audit log created after the dashboard started are streamed`. Found by `e2e/tests/overview/live-updates.spec.ts`.
