# 共婵娟 · Gongchanjuan (stream_together)

[![CI](https://github.com/EnzoDIWLK/stream_together/actions/workflows/ci.yml/badge.svg)](https://github.com/EnzoDIWLK/stream_together/actions/workflows/ci.yml)

A private space for long-distance couples: watch a film in sync while you see each other, keep both your local times in view, and plan the next time you're together. Built to work between Europe and mainland China.

The name comes from Su Shi's line 但愿人长久，千里共婵娟: "may we live long, and though a thousand _li_ apart, share the same lovely moon."

- **Design:** [Claude Design mockups](https://claude.ai/artifact/Bm7wnN6m9j1jYeeoBQ6ZBV) and the [Figma design system](https://www.figma.com/design/aSCx4TJnZfZRiqzwuq4pvy)
- **Languages:** English and Simplified Chinese

## Documentation

- [User guide](docs/user-guide.md): how to use Gongchanjuan, for couples and guests
- [Developer guide](docs/developer-guide.md): architecture, setup, configuration and how to change things
- [Server guide](docs/server-guide.md): choosing a host that works in France and China, setup, backups and updates
- [Deploying](deploy/README.md) (short version) and the [launch checklist](docs/launch-checklist.md)

## Stack

- [SvelteKit](https://svelte.dev/docs/kit) with Svelte 5, TypeScript (strict) and the Node adapter
- [Tailwind CSS 4](https://tailwindcss.com), mapped to the design tokens in `src/lib/styles/tokens.css`
- [Paraglide JS](https://inlang.com/m/gerre34r/library-inlang-paraglideJs) for translations in `messages/`
- Fonts (Fraunces, Figtree) are self-hosted through Fontsource: no Google Fonts, which load badly from mainland China
- Vitest for unit tests, Playwright for end-to-end tests

## Getting started

You need Node.js 22.12 or newer (`.nvmrc` pins the version CI uses).

```sh
npm install
npm run dev:realtime   # terminal 1: realtime service on :8787
npm run dev            # terminal 2: the site on :5173
```

The site runs at http://localhost:5173, the Chinese version at `/zh`, the movie room at `/room`.

## Deploying

Before going live, go through [docs/launch-checklist.md](docs/launch-checklist.md).

See [deploy/README.md](deploy/README.md): one Docker Compose file runs the site, the realtime
service, the TURN relay (coturn) and HTTPS (Caddy) on a single server.

## Run every CI check locally

One command runs the same checks as CI, in the same order:

```sh
npm run ci:local
```

| Step                                  | Script                | Fails when                                                   |
| ------------------------------------- | --------------------- | ------------------------------------------------------------ |
| Clean install                         | `npm ci`              | the lockfile is missing or out of sync with `package.json`   |
| Dependency tree                       | `npm run check:peers` | packages are missing, invalid or have peer conflicts         |
| Unused dependencies                   | `npm run check:deps`  | a dependency is unused, or one in use is not in package.json |
| Security                              | `npm run audit`       | a high or critical vulnerability is known                    |
| Lint                                  | `npm run lint`        | Prettier or ESLint finds a problem                           |
| Types                                 | `npm run check`       | TypeScript or svelte-check reports an error or warning       |
| Build                                 | `npm run build`       | the production build fails                                   |
| Runs                                  | `npm run smoke`       | the built site doesn't start or `/` doesn't answer HTTP 200  |
| Unit tests                            | `npm test`            | a unit test fails                                            |
| End-to-end (separate, needs browsers) | `npm run test:e2e`    | a browser test fails (run `npx playwright install` once)     |

Dependabot opens weekly pull requests for npm packages and GitHub Actions.

## Project structure

```
messages/              English and Chinese text
project.inlang/        translation project settings (plugins load from node_modules, no CDN)
deploy/                Docker Compose, Caddy and coturn setup for a server
realtime/              realtime service: rooms, shared clock, playback anchor, call signalling
scripts/               CI helpers: dependency check and smoke test
src/lib/call/          video call (WebRTC) and its floating tiles
src/lib/sync/          shared clock, playback sync, same-film fingerprints
src/lib/styles/        design tokens (light and dark), same names as the Figma variables
src/lib/time/          time-zone helpers for the two clocks
src/routes/            pages
```

## License

[GNU AGPL v3.0 only](LICENSE). You can use, study and change the code, but anyone who runs a modified version as an online service must publish their changes under the same license.
