# Local development baseline

## Start

Install Node.js 22 or newer **with npm**, then from the project root:

```sh
node --version
npm --version
npm run dev
```

Open http://127.0.0.1:8765/gis.html. Keep the terminal running; Ctrl+C stops
the server. No dependency install, database, Docker, API or extension is needed
to view the frontend. Browser monitoring needs the installed Chrome extension;
without it, the map still loads and monitoring is unavailable. Map tiles need
Internet access. The default port is 8765; the extension bridge only supports
that port. A second server on the same port fails explicitly rather than silently
choosing another port.

On this machine `./dev` also locates Codex's bundled Node runtime. This fallback
is not a replacement for installing Node/npm on team members' machines.
The dependency lockfile is `pnpm-lock.yaml`: use pnpm 10 and
`pnpm install --frozen-lockfile` for the test dependencies. Do not create a second
npm dependency lockfile just to run the dependency-free static server.

## Baseline verification

```sh
node scripts/check.mjs
node --test tests/dev-server.test.mjs tests/atlas.test.mjs
```

The server test uses an isolated OS-assigned port, checks assets/MIME types,
stops its own process and restarts on the same port. It does not stop the user's
server or monitoring.

## Git handoff status — 2026-09-25

This directory and its ancestors contain no `.git` metadata. A working Git
binary confirms `not a git repository`. There is no current branch, commit,
remote or tracked/untracked distinction to report. Do not represent this folder
as an established shared Git baseline or invent a commit ID.

Restore the team's actual clone/history if one exists. Otherwise, agree to
initialize a new repository, review files and create the first baseline commit.
Until then, no exact commit can be recommended as `main`.

Preserve `outputs/Amsterdam-Housing-Watch/`: despite its name it is the live
frontend/extension source. Preserve GIS exports and historical datasets.
`outputs/*.zip` are snapshot archives, `work/` mixes historical fixtures with
diagnostic artifacts, and `node_modules/` is installed dependency output.
Archives, dependencies, logs and reports are ignored where identifiable;
nothing was deleted. Review the remaining `work/` fixtures and business reports
before the initial commit rather than discarding them automatically.
