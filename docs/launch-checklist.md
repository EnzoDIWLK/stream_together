# Launch checklist

Stage 6 of the brief: what has been checked, what is still open, and the steps to go live.
Last review: 19 December 2026, on `feature/figma-ui`.

## Checked

### Features

- [x] Movie room: play, pause and seek stay together (shared clock, scheduled start, drift
      correction); one side buffering pauses both and resumes both.
- [x] Same-film check (size, content samples, picture fingerprints) blocks play until it passes,
      with "Play anyway" and "Change film".
- [x] Video call: works one-way and both ways; full screen; hang-up ends it for both in a
      private room; tiles can be moved; camera and microphone errors explained.
- [x] Private rooms for a couple (signed tickets); guest rooms with a name, up to 4 people.
- [x] Accounts: sign up, sign in, sign out, invite by link or QR code, paste an invite link.
- [x] Your space: two clocks, countdown to the next visit, plans in both time zones, good hours
      to call (also across midnight), shared watch list, updates live without reloading.
- [x] Settings: name and time zone, password change (signs out other devices), download and
      upload of your data, account deletion (partner keeps the shared space).
- [x] Film library (`/admin`, for `ADMIN_EMAILS`) and films partners send each other (14 days,
      quota per couple), streamed with byte ranges; same-film check works for them.
- [x] Room: text chat and reactions floating over the film, "Ready?" 3-2-1 countdown, own
      subtitles per person (.srt/.vtt), picture-in-picture for the call, and picking up at the
      same moment after a dropped network or a realtime restart.
- [x] Plans page with a time-zone helper; plans can be edited; watch list page with a history,
      ratings and notes; Terms page.
- [x] English and Simplified Chinese everywhere, switched from the header.

### Quality

- [x] CI on every push: clean install, dependency checks (knip, peers), `npm audit` (high),
      lint, strict TypeScript and Svelte checks, build, smoke test, 94 unit tests, Playwright
      end-to-end tests, Docker image build and realtime health check.
- [x] Accessibility: axe-core finds 0 problems on every page, in light and dark themes,
      signed in and signed out, including the room during a call (colour contrast included).
- [x] Keyboard: "Skip to content" is the first stop; every control is reachable and has a
      visible focus ring; the camera tiles can be moved with the keyboard.
- [x] Reduced motion is respected; the page language (`lang`) follows the chosen language.
- [x] Phone widths (390 px): every page checked, nothing overflows, the call fits; the header
      folds into a Menu button.
- [x] Colours, type styles, radii and components follow the Figma file (tokens, Button, Text
      field, Window, Plan row); Landing and Home match their Figma frames.

### Security and privacy

- [x] Passwords hashed with scrypt; only hashes of session, invite and room tokens are stored.
- [x] Sessions in an httpOnly, SameSite=Lax cookie; redirects after sign-in stay on the site.
- [x] Limits: 10 sign-in attempts per 15 minutes per email and per address; 5 new accounts per
      hour per address; 10 password checks per 15 minutes in Settings.
- [x] Room tickets signed with `ROOM_TICKET_SECRET`; the realtime service refuses to start in
      production without it (checked in CI).
- [x] TURN relay refuses to relay to private networks; credentials expire after 12 hours.
- [x] No third-party services at run time: fonts are self-hosted, no Google STUN, QR codes are
      drawn on the server. Films never leave your devices.
- [x] The data export contains no password hash or internal IDs.
- [x] Content-Security-Policy on every page: scripts only from the site (nonce for SvelteKit's
      own), no plugins, no framing; checked with a film from a file and a video call.
- [x] Privacy page (`/privacy`): what is kept, what never is, where, why, and how to delete it;
      contact address from `CONTACT_EMAIL`.

## Still open

| Item                          | Why it matters                                                | Suggested fix                                                                              |
| ----------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Forgot password, change email | Without email, a forgotten password can't be recovered.       | Add an email provider (for example Postmark or Amazon SES) and a reset link.               |
| Safari and iPhone             | The automated call tests use Chrome's fake camera only.       | Test a real call on an iPhone and on Safari for Mac before launch.                         |
| Real China ↔ France test      | The connection quality is the whole point.                    | After deploying, watch a film together and check the delay shown in the room.              |
| Automatic backups             | The database is one file; losing the server loses everything. | Run the backup command from `deploy/README.md` daily with cron and copy it off the server. |
| Several web servers           | Live updates and rate limits live in one process's memory.    | Fine for one server; with more, move them to Redis or the database.                        |

## Go-live steps

1. Merge the feature branches into `main` once CI is green on each.
2. Rent the server (Hong Kong, Tokyo or Singapore, CN2 GIA if possible) and point the domain at it.
3. Follow `deploy/README.md`: open the firewall, fill `deploy/.env` with two new secrets
   (`openssl rand -hex 32`), your `CONTACT_EMAIL` and `ADMIN_EMAILS`, start Docker Compose.
   Leave room on the disk for films (MAX_FILM_GB, COUPLE_QUOTA_GB).
4. Check `https://DOMAIN/rt/health` answers `ok` and the Trickle ICE page shows `relay` candidates.
5. Create both accounts, link them with the invite, and watch a short film together from both
   countries: start, pause, seek, and a video call over mobile data.
6. Set up the daily backup and try restoring it once.
