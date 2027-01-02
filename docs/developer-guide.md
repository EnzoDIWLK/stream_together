# Gongchanjuan developer guide

This guide covers how Gongchanjuan is built, how to run it, and how to change it safely. For using
the site, see the [user guide](user-guide.md). For putting it on a server, see
the [server guide](server-guide.md) and the [launch checklist](launch-checklist.md).

- [Architecture](#architecture)
- [Local setup](#local-setup)
- [Configuration](#configuration)
- [Project layout](#project-layout)
- [Data model](#data-model)
- [Accounts and access](#accounts-and-access)
- [The realtime service](#the-realtime-service)
- [Playback sync](#playback-sync)
- [Same-film check](#same-film-check)
- [Video call](#video-call)
- [Films on the server](#films-on-the-server)
- [Live updates on Home](#live-updates-on-home)
- [Time zones and the sky](#time-zones-and-the-sky)
- [Design system and styling](#design-system-and-styling)
- [Translations](#translations)
- [Security](#security)
- [Testing](#testing)
- [CI and dependencies](#ci-and-dependencies)
- [Common tasks](#common-tasks)

## Architecture

There are two Node processes, plus the browsers:

```
 Browser A ─┐                                ┌─ Browser B
            │ HTTPS: pages, forms, SSE, films│
            ├──────────► web (SvelteKit) ◄───┤      SQLite file + media folder
            │                                │
            │ WebSocket /rt: clock, anchor,  │
            ├──────────► realtime (ws) ◄─────┤      in memory only
            │                                │
            └────── WebRTC call (direct, ────┘
                    or relayed by coturn)
```

- **web** is a SvelteKit app built with `adapter-node`. It serves pages and form actions, keeps
  accounts and couple data in SQLite (`node:sqlite`), streams uploaded films, and pushes live
  updates over Server-Sent Events.
- **realtime** (`realtime/server.ts`) is a small WebSocket relay. It keeps the shared clock, each
  room's playback anchor, the chat and the media details, and relays call signalling. It holds no
  database and never sees a film.
- **coturn** relays the video call when the two browsers can't connect directly. In production,
  **Caddy** puts everything behind HTTPS and routes `/rt` to the realtime service.

A film opened from a file never leaves the browser. Only play, pause and position messages go
between the two people.

The two processes share one secret, `ROOM_TICKET_SECRET`. The site signs a short-lived ticket that
says "this user may join room X", and the realtime service checks it.

## Local setup

You need Node.js 22.12 or newer; `.nvmrc` pins the version CI uses. `node:sqlite` and
`--experimental-strip-types` both come from that Node version.

```sh
npm install
npm run dev:realtime   # terminal 1: realtime service on :8787
npm run dev            # terminal 2: the site on :5173
```

- The site runs at http://localhost:5173, and the Chinese version at `/zh`.
- In development the client connects to `ws://<host>:8787`. Without `ROOM_TICKET_SECRET`, both
  processes use a built-in development secret; in production the realtime service refuses to start without one, and the site can't issue
  tickets.
- The database is created at `data/lamplight.db` on the first request, and migrations run
  automatically.
- To try the admin library locally, start the site with `ADMIN_EMAILS=you@example.com npm run dev`
  and sign up with that email.

To test with two people on one computer, use two browser profiles (or a normal window and a private
one). Each profile is a different person.

## Configuration

All settings are environment variables. In production they are set in `deploy/.env` and passed on
by `deploy/docker-compose.yml`.

### Site (web)

| Variable                | Default                             | Purpose                                                                                               |
| ----------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `DATABASE_PATH`         | `data/lamplight.db`                 | SQLite file.                                                                                          |
| `MEDIA_PATH`            | `media/` next to the database       | Folder for uploaded films.                                                                            |
| `ROOM_TICKET_SECRET`    | dev secret (refused in production)  | Signs room tickets. Must match the realtime service.                                                  |
| `ADMIN_EMAILS`          | empty                               | Comma-separated emails allowed to use `/admin`.                                                       |
| `MAX_FILM_GB`           | `20`                                | Largest single film upload.                                                                           |
| `COUPLE_QUOTA_GB`       | `20`                                | Space each couple has for films they send each other.                                                 |
| `FILM_INBOX_PATH`       | `inbox/` in the media folder        | Folder an admin copies films into (rsync, SFTP); listed on `/admin`.                                  |
| `UPLOAD_CHUNK_KB`       | `8192` (8 MB)                       | Size of one piece of a resumable upload. Tests use 64.                                                |
| `CONTACT_EMAIL`         | empty                               | Shown on the privacy page.                                                                            |
| `SIGNUP_LIMIT_PER_HOUR` | `5`                                 | New accounts per hour per IP address. Tests raise it.                                                 |
| `BODY_SIZE_LIMIT`       | SvelteKit default                   | Must be `Infinity` so film uploads can stream. Other routes are limited to 1 MB in `hooks.server.ts`. |
| `ORIGIN`, `PORT`        | adapter-node                        | Public origin (for form CSRF checks) and port.                                                        |
| `VITE_REALTIME_URL`     | `/rt` in production, `:8787` in dev | WebSocket address of the realtime service, read at build time; also added to the CSP.                 |

### Realtime service

| Variable             | Default        | Purpose                                                                                  |
| -------------------- | -------------- | ---------------------------------------------------------------------------------------- |
| `PORT`               | `8787`         | Port.                                                                                    |
| `ROOM_TICKET_SECRET` | dev secret     | Must match the site. The service refuses to start without it when `NODE_ENV=production`. |
| `STUN_URLS`          | empty          | Comma-separated STUN URLs handed to browsers.                                            |
| `TURN_URLS`          | empty          | Comma-separated TURN URLs.                                                               |
| `TURN_SECRET`        | empty          | Shared secret with coturn, used to make time-limited TURN credentials.                   |
| `TURN_TTL`           | `43200` (12 h) | Lifetime of TURN credentials, in seconds.                                                |

There is deliberately no Google STUN fallback, because Google is blocked in mainland China.

## Project layout

```
messages/                 English (en.json) and Chinese (zh.json) text
project.inlang/           Paraglide settings
realtime/                 realtime service: server.ts, rooms.ts (room rules), ticket.ts (shared with the site)
scripts/                  check-peers.mjs, smoke.mjs (used by CI)
deploy/                   Docker Compose, Caddyfile, coturn, .env.example
docs/                     these guides and the launch checklist
src/hooks.server.ts       body limit → session → Paraglide
src/lib/server/           server-only code: db, auth, sessions, accounts, together (plans, watch list,
                          reviews), films, settings (export/import, sky), space-events, rate limits
src/lib/sync/             shared clock, playback maths, room session, fingerprints, subtitles
src/lib/call/             WebRTC call session and its floating tiles
src/lib/films/            upload and picker components
src/lib/room/             chat panel, the overlay over the film, and each person's sound mix
src/lib/time/             dual time, formats, sun position, zone coordinates (generated)
src/lib/ui/               shared components (Field, Window, Sky) and class helpers
src/lib/styles/           design tokens (light and dark)
src/routes/               pages, form actions and endpoints (see below)
```

Main routes:

| Route                                                                  | What it is                                                 |
| ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| `/`                                                                    | Landing page                                               |
| `/signup`, `/signin`, `/signout`                                       | Accounts                                                   |
| `/join/[code]`                                                         | Accept an invite                                           |
| `/space`                                                               | Home: windows, countdown, plans, good hours, watch list    |
| `/space/invite`                                                        | Invite link and QR code                                    |
| `/space/plans`                                                         | All plans and the time-zone helper                         |
| `/space/films`                                                         | Films on the server, with download buttons                 |
| `/space/watchlist`                                                     | Watch list and "Watched together" history                  |
| `/space/events`                                                        | SSE stream of space changes                                |
| `/room`                                                                | Room chooser: private room, guest room, paste a link       |
| `/room/[code]`                                                         | The movie room                                             |
| `/room/[code]/ticket`                                                  | GET: a realtime ticket for a member of the room's space    |
| `/films` (POST), `/films/[id]` (GET, DELETE)                           | Film upload in one request, byte-range streaming, deletion |
| `/films/uploads`, `/films/uploads/[id]`, `/films/uploads/[id]/[index]` | Resumable uploads: start, status/finish/cancel, one piece  |
| `/admin`                                                               | Film library (admins only)                                 |
| `/settings`, `/settings/export`                                        | Settings and the JSON data download                        |
| `/privacy`, `/terms`                                                   | Legal pages                                                |

Shared form actions for the space pages live in `src/routes/space/actions.ts`, so Home, Plans and
the watch list use the same code.

## Data model

SQLite schema, created by numbered migrations in `src/lib/server/db.ts`. The current version is
stored in `PRAGMA user_version`.

| Table            | Holds                                                                      |
| ---------------- | -------------------------------------------------------------------------- |
| `users`          | Name, email, scrypt password hash, time zone, free hours, sky mode         |
| `sessions`       | Hash of the session token, user, expiry (30 days, extended on use)         |
| `couples`        | A shared space                                                             |
| `couple_members` | Which users belong to which space (two at most)                            |
| `invites`        | Hash of the invite token, space, expiry (7 days, single use)               |
| `plans`          | Kind (visit, call, date, other), title, start time (UTC), author           |
| `watchlist`      | Film titles to watch, who added them, watched or not                       |
| `films`          | Uploaded films: library films (no couple) or shared films (couple, expiry) |
| `film_reviews`   | One rating (1–5) and note per person per watched film                      |

Migrations:

1. Base tables.
2. Plans, the watch list, and free hours.
3. `films` and `film_reviews`.
4. `users.sky`.

To change the schema, **add** a new migration at the end of the list. Never edit an old one,
because existing databases have already run it.

All times are stored as UTC milliseconds and turned into each person's time zone only for display.

## Accounts and access

- Passwords are hashed with scrypt (`password.ts`). Session, invite and room tokens are random, and
  only their hashes are stored (`tokens.ts`).
- The session cookie `lamplight_session` is httpOnly and SameSite=Lax. `hooks.server.ts` puts the
  signed-in user in `locals.user`.
- Rate limits (`rate-limit.ts`) are kept in memory:
  - sign-in: 10 attempts per 15 minutes per email and per IP address;
  - sign-up: `SIGNUP_LIMIT_PER_HOUR` per IP address;
  - password checks in Settings: 10 per 15 minutes.
- A private room code belongs to one space (`room-access.ts`). The page loads only for its members.
  `/room/[code]/ticket` signs a ticket (room, user, name) that is valid for 2 minutes.
- Guest room codes start with `g-` (`realtime/rooms.ts`). They need no ticket and allow 4 people.
  Private rooms allow 2.

## The realtime service

`realtime/server.ts` speaks JSON over one WebSocket per tab. Message types are the `ClientMessage`
and `ServerMessage` unions in that file; the client side is `src/lib/sync/room-session.svelte.ts`.

| Client → server                     | Meaning                                                                      |
| ----------------------------------- | ---------------------------------------------------------------------------- |
| `join {room, ticket, name}`         | Enter a room: a ticket for private rooms, a name for guest rooms.            |
| `ping {id, c}`                      | Clock sample. The reply is `pong {id, c, s}`.                                |
| `control {action, pos, at, reason}` | Play, pause or seek. The reason is `user`, `buffering` or `countdown`.       |
| `media {…}`                         | This person's film: length, fingerprints, ready state.                       |
| `chat {text}`, `react {emoji}`      | Chat (up to 500 characters) and reactions from the fixed list in `rooms.ts`. |
| `signal {to, data}`                 | WebRTC offer, answer or ICE candidate for one peer.                          |

| Server → client                                         | Meaning                                                    |
| ------------------------------------------------------- | ---------------------------------------------------------- |
| `welcome {you, peers, anchor, media, iceServers, chat}` | Full room state on join, with STUN/TURN credentials.       |
| `peer-joined`, `peer-left`                              | Presence.                                                  |
| `control {anchor}`                                      | The new anchor, sent to everyone.                          |
| `media`, `chat`, `react`, `signal`                      | Relayed from one peer.                                     |
| `error {code}`                                          | `room-full`, `bad-message`, `not-joined` or `not-allowed`. |

Other details:

- The same person joining from a second tab replaces the first, which is closed with code `4000`.
- Chat keeps the last 50 lines per room. A burst limit allows 12 messages in 10 seconds.
- An empty room is kept for 12 hours, paused where it was, so people can come back to the same
  spot. A heartbeat removes stale rooms and dead connections.
- `GET /health` answers `ok`. Caddy exposes it as `/rt/health`.

## Playback sync

Nobody leads; both browsers compute the same position from the same data.

1. **Shared clock** (`clock.ts`). The client pings the server 8 times on join and then every 10
   seconds. The sample with the shortest round trip gives the offset to the server clock.
2. **Anchor** (`playback.ts`). The room holds `{playing, pos, at}`: the film was at `pos` seconds at
   shared time `at`. The expected position is `pos + (now − at)` while playing.
3. **Scheduled start.** Play is sent with `at` slightly in the future, so both sides start on the
   same frame. A user's play goes through the 3-second "Ready?" countdown (`reason: 'countdown'`).
4. **Drift correction**, checked every second:
   - under 40 ms, nothing is done;
   - up to 0.5 s, the playback rate is nudged;
   - beyond that, the film seeks.
5. **Buffering.** If a video stalls for longer than 700 ms, that side sends a pause with
   `reason: 'buffering'` and resumes both when it can play again.
6. **Resume.** The position is saved to `localStorage` every second. After a reload or a realtime
   restart, the room picks up from the saved anchor.

The maths is in plain functions with unit tests (`playback.spec.ts`, `clock.spec.ts`). Keep it that
way; the Svelte class only wires events.

## Same-film check

`fingerprint.ts` runs two checks:

1. **File fingerprint.** SHA-256 over the file size and three 1 MiB samples (start, middle, end).
   An exact match means the same file. It takes milliseconds even for large films.
2. **Picture fingerprints.** A 64-bit difference hash (dHash) of the frame at 12, 31, 50, 69 and
   88 % of the film. Hashes within 12 bits count as the same picture, so the same film re-encoded
   still matches.

For films on the server, the room asks `GET /films/[id]/fingerprint`, which computes the same file
fingerprint from the stored file, so a downloaded copy and the streamed film count as the same file. Video links
without CORS can't be drawn to a canvas; the room then says the pictures couldn't be compared and
offers **Play anyway**.

## Video call

`src/lib/call/call-session.svelte.ts` handles WebRTC: a mesh with up to 4 people in guest rooms,
with signalling relayed by the realtime service (`signal.ts`). ICE servers come from the `welcome`
message. TURN credentials are an HMAC of an expiry time with `TURN_SECRET`, the standard coturn REST
scheme. `CallTiles.svelte` draws movable tiles, which also work with the keyboard. Picture in
picture uses the remote video element (`data-remote-video`).

The call keeps itself alive (`call-session.svelte.ts`, rules in `health.ts`):

- Every signal carries `from`, a random id per page. A message from a new id means the other
  person reloaded, so the old connection is replaced instead of patched.
- A person missing from the room (their site connection dropped) keeps a working call; the
  connection is closed only if it's also dead after 10 s.
- Every 2 s each connection is checked: "disconnected" for 3 s or "failed" restarts ICE (at
  most every 8 s); still down after 20 s, or a negotiation stuck for 15 s, rebuilds the
  connection on both sides (a `reset` signal), backing off 15 s, 30 s, 60 s, then 2 minutes.
- `leave` (page closed or reloaded) is different from `hangup` (End call): only `hangup` ends
  a private room's call for both. `sessionStorage` remembers that the camera was on, so after a
  reload the call starts again by itself.
- A camera or microphone track that ends is fetched again and swapped in with `replaceTrack`,
  without renegotiating.

## Films on the server

`src/lib/server/films.ts` with the `/films` routes:

- **Resumable upload** (`src/lib/server/uploads.ts`, client in `src/lib/films/resumable.ts`). The
  site always uses this:
  - `POST /films/uploads` checks the upload (`checkUpload`: type, `MAX_FILM_GB`, the couple quota
    counting other unfinished uploads) and creates an empty file of the final size in
    `media/uploads/`, with a small JSON record next to it.
  - The browser sends 8 MB pieces with `PUT /films/uploads/[id]/[n]`, 4 at a time, each with its
    SHA-256 in `X-Chunk-Sha256`. The server checks length and hash, writes the piece at its offset
    (so order doesn't matter and nothing is joined later), and records it. Updates to one record
    are serialised.
  - A failed piece is retried after 1, 2, 4, 8, 15 and 30 seconds; after that the upload pauses.
    `localStorage` remembers the upload per file (name, size, date), so choosing the same file
    again after a reload asks `GET /films/uploads/[id]` what arrived and sends only the rest.
  - `POST /films/uploads/[id]` checks every piece is there (or answers with the `missing` ones),
    re-checks the quota, moves the file into the media folder and records the film. Unfinished
    uploads are removed after 2 days without a new piece (`sweepUploads`).
  - Library uploads need an admin. Shared uploads need a space and expire after 14 days.
- **One-request upload** (`POST /films`) streams a raw body to disk. Kept for scripts.
- **Inbox** (`src/lib/server/inbox.ts`): video files an admin copies into `FILM_INBOX_PATH` are
  listed on `/admin` (hidden files and files changed in the last minute are skipped as still
  arriving) and moved into the library by the `import` action, copying across file systems when
  the inbox is its own mount.
- **Streaming** (`GET /films/[id]`) answers HTTP range requests (`parseRange`), so seeking works.
  `canWatch` allows library films for any signed-in user and shared films for their space only.
  Anyone else gets a 404.
- **Download** (`GET /films/[id]?download`) is the same response with a `Content-Disposition` that
  saves the film under its title. The `ETag` and `If-Range` let browsers resume an interrupted
  download. The buttons are on `/space/films`.
- **Deletion:** `canDelete` lets an admin delete library films and either partner delete a shared
  film. `sweepFilmsSometimes` removes expired films and leftover files.

## Live updates on Home

`space-events.ts` keeps an in-memory set of listeners per space. After each change, form actions
call it, and `/space/events` streams an SSE event. On the client, `liveSpaceUpdates()`
(`src/lib/live.ts`) opens an `EventSource` and calls `invalidateAll()`. With several web processes
this needs a shared bus such as Redis; see the launch checklist.

## Time zones and the sky

- `src/lib/time/dual-time.ts` and `format.ts` render one instant in both zones with `Intl`. Never do
  hour arithmetic by hand: daylight-saving changes differ between Europe and China.
- The good-hours overlap works across midnight; see `dual-time.ts` and its tests in
  `dual-time.spec.ts`.
- `sun.ts` computes sunrise and sunset with the NOAA formula from coordinates. `skyAt` turns a time
  into light, glow and sun or moon position. `zone-coords.ts` maps every IANA zone to a city's
  coordinates; it is generated from `zone1970.tab` and `zone.tab`, so regenerate it rather than
  editing it.
- `Sky.svelte` draws the window as inline SVG using the Figma Day, Evening and Night colours.
  `Window.svelte` reads the user's sky mode (`simple` or `real`) from the layout data.

## Design system and styling

- Tokens live in `src/lib/styles/tokens.css` and use the same names as the Figma variables. Dark
  mode follows `prefers-color-scheme`.
- Tailwind 4 maps the tokens through `@theme inline`. Type styles are utilities such as
  `text-display-xl`, `text-heading-m`, `text-body-m` and `text-label-s`. Use them instead of raw
  font sizes.
- Fonts (Fraunces, Figtree) are self-hosted with Fontsource. Don't add any font, script or style
  from a CDN: it would break the CSP and can be slow or blocked from China.
- Accessibility is part of "done". Every page passes axe-core with no problems, in both themes,
  works with the keyboard alone, respects reduced motion and fits a 390 px wide phone.

## Translations

- All visible text is in `messages/en.json` and `messages/zh.json`, with the same keys in both.
  Paraglide compiles them into `src/lib/paraglide` (`npm run i18n`, which also runs in
  `check`/`prepare`).
- Use `m.key()` in components and `localizeHref()` for links. Chinese pages live under `/zh`.
- When you add a key, add it to both files in the same commit.

## Security

- The Content-Security-Policy is set in `vite.config.ts` (`kit.csp`). Scripts come only from the
  site, with a nonce for SvelteKit's own. `media-src` allows `self blob: https:` so files and links
  play. `connect-src` adds the realtime URL.
- `handleBodyLimit` in `hooks.server.ts` caps every request at 1 MB, except `POST /films` and one
  piece of a resumable upload (`UPLOAD_CHUNK_KB` plus a little).
- The data export (`/settings/export`) leaves out password hashes and internal ids. The import adds
  plans, films and reviews and never replaces anything.
- The realtime service checks every message's shape and size, and answers anything it doesn't
  recognise with `error {code: 'bad-message'}`.

## Testing

| Command            | What it runs                                                                                                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`         | Vitest unit tests (`*.spec.ts`): sync maths, server modules against a temporary SQLite database, the realtime server with a fake clock.                                          |
| `npm run test:e2e` | Playwright (`*.e2e.ts`). It builds the site, starts it and the realtime service, and drives two or more browsers with a fake camera. Run `npx playwright install chromium` once. |
| `npm run smoke`    | Starts the built site and expects HTTP 200 on `/`.                                                                                                                               |

Some notes on the end-to-end tests:

- `src/routes/e2e-helpers.ts` has `couple(browser)`, which signs up Enzo and Vicky, links them and
  returns both pages. Use it for any test with two people.
- `playwright.config.ts` sets test-only env vars: a high sign-up limit, `MEDIA_PATH=.e2e/media`,
  `ADMIN_EMAILS=admin@example.com`.
- Prefer role and label locators, the way a person finds things. If a word appears in several
  places, make the locator more exact instead of using `.first()`.

## CI and dependencies

`.github/workflows/ci.yml` runs on every push and pull request, in three jobs:

1. **Install, quality, build and run.** `npm ci`, `check:peers`, `check:deps` (knip), `audit`
   (high), `lint`, `check`, `build`, `smoke`, unit tests.
2. **Docker image builds.** Builds the image, checks that the realtime service refuses to start
   without its secret, then checks that it answers `/health`.
3. **End-to-end tests.** Playwright with Chromium. The report is uploaded when a test fails.

`.github/workflows/deploy.yml` runs after CI succeeds on a push to `main` and deploys that commit
to the server. It skips itself when the `DEPLOY_*` secrets aren't set.

`npm run ci:local` runs job 1 in the same order. Run it before pushing.

`check:deps` fails on unused files, exports or dependencies. When you stop using an export, remove
it (or stop exporting it) rather than silencing knip.

Dependabot opens weekly pull requests for npm packages and GitHub Actions. Merge minor updates once
CI is green. Major versions (for example TypeScript, `@types/node`, or Actions `v4` → `v7`) need a
look at the changelog first.

## Common tasks

**Add a page.** Create `src/routes/<name>/+page.svelte` (and `+page.server.ts` for data or
actions). Add its text to both message files, add it to the nav in `+layout.svelte` if needed, then
add an end-to-end test and an axe check.

**Add a column or table.** Append a migration in `db.ts` and update the module in
`src/lib/server/` that owns the table. If people would expect to keep the data, add it to the
export and import in `settings.ts`, and mention it on the privacy page.

**Add a realtime message.** Add it to `ClientMessage` or `ServerMessage`, validate it in the parse
function, handle it in the server and in `room-session.svelte.ts`, and test it in
`realtime/server.spec.ts`.

**Change who can see a film.** Change `canWatch` or `canDelete` in `films.ts`, and add a case to
`films.spec.ts`.

**Release.** Merge to `main`. When CI passes, `.github/workflows/deploy.yml` deploys that commit
to the server through `deploy/deploy.sh` (backup, update, rebuild, health check). Migrations run
on start-up. Setup and manual deploys: [server guide, step 13](server-guide.md#13-updates).
