# AgentDock Platform

> The local web dashboard and its read-only backend for [AgentDock](https://github.com/ankit-tiwari-dev/agentdock-cli).

[![CI](https://github.com/ankit-tiwari-dev/AgentDock/actions/workflows/ci.yml/badge.svg)](https://github.com/ankit-tiwari-dev/AgentDock/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%3E%3D22.18-blue)](https://nodejs.org)

The supervisor itself (hooks, policy engine, audit trail, context packs) lives in `agentdock-cli`. This repo holds the surfaces a developer looks at.

## What is here

| Workspace   | What it is                                                                                                                                                                                                                       |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/`  | A plain `node:http` server on `127.0.0.1:45820`. It reads a project's audit log, serves it as JSON and as a live WebSocket stream (`/ws/events`), and serves the built dashboard. It answers only GET and calls no model (D-15). |
| `frontend/` | The dashboard, a Next.js app exported to static files in `frontend/out`: Overview, Waiting on you, Sessions, Rules and Project (`docs/DECISIONS.md` → D-7, D-15).                                                                |

### Where the data comes from

The backend reads `<project>/.ctrlplane/audit.db`, the file `agentdock-cli` writes on every hook call (the daemon, or the hook itself while the daemon is stopped). It opens it read-only and checks for new rows once a second. Inputs and outputs were redacted by the CLI before they were stored. The rule that decided each call is shown when the CLI stores it; audit logs from older CLI versions show "Not recorded". Why this design: [`docs/DECISIONS.md`](docs/DECISIONS.md) → D-1.

## Quickstart

Requires Node 22.18 or newer (Node 24 recommended). Node runs the TypeScript sources directly.

```bash
npm ci
npm run build                                   # builds the dashboard into frontend/out
node backend/server.ts --project /path/to/your/project
```

Then open <http://127.0.0.1:45820>. In the project you point at, install and start the supervisor first:

```bash
ctrlplane init --agent claude    # or codex, opencode, all
ctrlplane start
```

If the project has no audit log yet, the dashboard says so and shows the path it reads.

### Settings

| Variable                                 | Default        | Effect                                                                                                                                                                             |
| ---------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--project <path>` / `AGENTDOCK_PROJECT` | current folder | The project whose `.ctrlplane/audit.db` is shown. Repeat `--project` to watch several; the sidebar then has a project picker (`docs/DECISIONS.md` → D-8).                          |
| `AGENTDOCK_DEV_ORIGIN`                   | off            | Lets the Next.js dev server call the API, for example `http://localhost:3000`. Only a localhost or 127.0.0.1 address is accepted.                                                  |
| `AGENTDOCK_HOST`                         | `127.0.0.1`    | The address to listen on: `127.0.0.1`, `::1`, or `0.0.0.0` / `::` only in the container image, which sets `AGENTDOCK_IN_CONTAINER=1` (see below). Anything else stops the backend. |
| `AGENTDOCK_PORT`                         | `45820`        | The port to listen on.                                                                                                                                                             |

## Run with Docker

Needs only Docker. Each release publishes a signed image (D-14). Check where it came from, then run it:

```bash
gh attestation verify oci://ghcr.io/ankit-tiwari-dev/agentdock:<version> -R ankit-tiwari-dev/AgentDock
docker run --rm -p 127.0.0.1:45820:45820 -v /path/to/your/project:/project:ro ghcr.io/ankit-tiwari-dev/agentdock:<version>
```

Or build it yourself from a clone of this repo:

```bash
AGENTDOCK_PROJECT_DIR=/path/to/your/project docker compose up --build
```

Then open <http://127.0.0.1:45820>. Without Compose:

```bash
docker build -t agentdock .
docker run --rm -p 127.0.0.1:45820:45820 -v /path/to/your/project:/project:ro agentdock
```

On Windows, give the project as a Windows path, for example `-v "C:\code\my-app:/project:ro"`. Run the supervisor (`ctrlplane`) on the machine as usual; the container only reads the audit log it writes.

On Linux the server runs as user ID 1000, so it needs read access to the project folder and its `.ctrlplane` files. Files the CLI creates are readable by everyone by default. If your folder is private, run the container as yourself: `docker run --user "$(id -u):$(id -g)" ...`, or add `user: "1001:1001"` (your IDs) to the service in `compose.yaml`.

Keep these two parts of the command as they are:

- **`127.0.0.1:` in front of the port.** Inside the container the backend has to listen on every address so Docker can forward the port. Without `127.0.0.1:`, Docker publishes the port on every network your machine is on, and the `Host` check below does not stop a client on the network, which can send any `Host` header.
- **`:ro` on the project folder.** The container cannot change your project, and the audit log can only be read this way: on Docker Desktop a writable mount of a live `audit.db` fails with `disk I/O error`.

To use another port, set it once, so both sides match: `AGENTDOCK_PORT=45900 docker compose up`. With `docker run`, use `-e AGENTDOCK_PORT=45900 -p 127.0.0.1:45900:45900`. A published port that differs from the container's own is refused by the `Host` check.

The image holds Node, the backend and the built dashboard, and runs as a non-root user. Compose also makes its filesystem read-only and drops all Linux capabilities. Why it works this way: [`docs/DECISIONS.md`](docs/DECISIONS.md) → D-4.

## Security model

The backend binds to `127.0.0.1` by default and has no login. Outside the container it closes any connection that does not come from this machine. It accepts a request only when:

- the `Host` header is this machine (`127.0.0.1`, `localhost` or `[::1]` on the server's port), which stops DNS rebinding;
- a browser request comes from the dashboard's own origin, so other websites cannot read the API;
- the method is GET. Anything else gets 405 and its body is never read: the dashboard only reads (D-15).

It sends no CORS headers, except to the one dev origin you name with `AGENTDOCK_DEV_ORIGIN`. Requests with no `Origin` (`curl`, a script) are allowed, because any local process can already reach a local port. The dashboard page is served with a Content Security Policy that runs only its own scripts. Why no token: [`docs/DECISIONS.md`](docs/DECISIONS.md) → D-2.

## Development

```bash
make ci          # every gate CI runs
make lint        # ESLint + Prettier check
make typecheck   # the .ts files; the build checks the .tsx files
make build       # the dashboard
make hygiene     # repo rules
make test
```

### Backend layout

```text
backend/
├── server.ts            starts the server: reads --project, AGENTDOCK_HOST, AGENTDOCK_PORT
├── src/
│   ├── app.ts           wires the layers into one HTTP server and the event stream
│   ├── config/          ServerConfig, the listen address and the dev origin
│   ├── middlewares/     the request guard (host, origin, read-only methods) and loopback-only connections
│   ├── routes/          the route table: which path goes to which controller
│   ├── controllers/     one per endpoint group: health, projects, dashboard data, static files
│   ├── services/        projects, the WebSocket stream, live updates, the static export
│   ├── models/          the audit-log reader and the shapes of what it returns
│   └── utils/           JSON responses, query parsing, the redactor copied from agentdock-cli
└── test/
    ├── unit/            one module at a time, no server
    ├── integration/     a real server on a throwaway project
    └── fixtures/        the CLI's schema, secret vectors, the throwaway audit log
```

A layer imports only the layers below it: routes → controllers → services → models → utils and config (`backend-layers` in `.dependency-cruiser.mjs`, D-17).

### Browser tests

```text
e2e/
├── tests/               specs, one folder per dashboard area (navigation, overview, waiting, sessions, rules, project, api)
├── pages/               page objects: every locator and action; AllPages.ts holds them all
│   └── components/      parts shared by pages: Sidebar, EventDrawer, Timeline
├── fixtures/            baseFixtures.ts: test and expect, a seeded backend per worker, allPages, liveProject
├── data/                audit-log.json: the sessions and calls every test reads
├── utils/               seeding the audit log, starting the backend, raw HTTP requests
└── playwright.config.ts
```

```bash
npx playwright install chromium   # once
make build && make e2e            # or: npm run test:e2e -- e2e/tests/rules
```

Each worker seeds a throwaway project from `e2e/data/audit-log.json` and starts `node backend/server.ts` on it, so the tests never read a real project. Specs import `test` and `expect` from `e2e/fixtures/baseFixtures.ts`, locators live in page objects and use `data-testid`, and every test is tagged `@smoke` or `@regression` plus its area. There is no `.auth/` and no `.env`: the dashboard has no login and the tests need no secret.

To work on the dashboard with hot reload, run two terminals:

```bash
AGENTDOCK_DEV_ORIGIN=http://localhost:3000 node backend/server.ts --project /path/to/project
npm run dev --workspace frontend    # http://localhost:3000
```

Set `NEXT_TELEMETRY_DISABLED=1` to stop Next.js from sending anonymous usage data while building.

Known bugs and open items: [`ISSUE.md`](ISSUE.md).

## License

MIT. See [`LICENSE`](LICENSE).
