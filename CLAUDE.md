# CLAUDE.md: MedGzuri

MedGzuri (medgzuri.com) is a Georgian and English catalog that helps people find
funding for medical treatment and clinical trials, read the conditions, and contact
the organisation. It does not diagnose, choose treatment, or guarantee acceptance.

Read `PROJECT_MEMORY.md` too: it holds the plan and the decisions to preserve. Its status
section describes 30 December 2026 (v030), and this file is newer.

## Layout

| Path | What it is | Published by |
| --- | --- | --- |
| `cloudflare/worker.mjs`, `cloudflare/assets/` | Site worker `medgzuri-site` (v043) and its ten pages, styles and scripts | Cloudflare, by hand |
| `cloudflare/api.mjs` | Worker `medgzuri-catalog-api`, as captured from production | Cloudflare, by hand |
| `cloudflare/translator.mjs` | Worker `medgzuri-translate`, a captured bundle | Cloudflare, by hand |
| `vercel.json`, `api/`, `gateway/` | Domain gateway | Vercel, automatically on every push to `main` |
| `db/` | Earlier database schema. It cannot restore today's database | nobody |

The logo is in `cloudflare/assets/`: `logo.svg` (front page), `logo-small.svg` (headers),
`logo-light.svg` (dark background) and `icon.svg`.

Edit the site in `cloudflare/assets/` and `cloudflare/worker.mjs`. `cloudflare/site.mjs` is
built from them and is not committed.

## How a request is served

1. Vercel receives medgzuri.com and proxies almost everything to `medgzuri-site`.
   `/` alone is the front page: logo, search box, section buttons and filters. Any `kind` or `id`
   opens the catalog. What people type on it is never put in the address.
2. The page loads `/catalog-v043b.js`, which Vercel serves through `api/catalog-client.mjs`, and
   the `/catalog-*-v43` JSON routes from the worker.
3. The worker reads the primary catalog and trials from `medgzuri-catalog-api` (binding
   `CATALOG`) and verified funding from the Supabase project `cuqzwtzeenynqpitknzz`.
4. `api/catalog-client.mjs` fetches the worker's client and adds the social assistance section
   by text replacement. A replacement that no longer matches is skipped silently, so run
   `npm test` after any change to the client.
5. `api/public-catalog.mjs` answers `GET /mg-api/catalog`. With `kind=social` it returns the
   social assistance programs. One Saint Alphonsus permalink has its own page in `gateway/`.

`cloudflare/saved-funds.json` is a public copy of the primary funding cards (31 December 2026),
built into the release. The worker adds a saved card only when the primary catalog no longer
returns it. To take a funding card down for good, delete it from this file too and publish.

The primary catalog API probably uses a second Supabase project, not yet identified. Do not
repoint it or change bindings, RLS or permissions until it is.

## Build and test

- `npm test`: Node 22+, no dependencies. Offline, with synthetic data.
- `npm run test:ui`: also needs Python Playwright and `CHROMIUM` set to a browser binary.
- `node cloudflare/bench/load.mjs before.mjs after.mjs`: first-visit timings for two builds, with
  the same generated data and simulated upstream delays. Needs Playwright for Node.
- `npm run build -- --release`: writes `cloudflare/dist/site.mjs` with the key taken from the
  environment variable `SUPABASE_PUBLISHABLE_KEY`. It does not deploy.

The unmodified v043 release build has SHA-256
`842beb03c92e64fa561d6c00bb81cbacc42a2f6f9b7e0e2fa758842ddef4ca35`.

## Rules

- Deploying to Cloudflare and changing Supabase need the owner's approval.
  Compare the active version in Cloudflare first: it may have been edited in the dashboard.
- There is no production Wrangler config here. The three workers use compatibility date
  `2026-01-15`; `medgzuri-catalog-api` also uses `nodejs_compat`.
- Hourly research and publishing jobs run outside this repository. Do not duplicate them.
- Do not hide cards automatically after 1 hour, 27 hours or 30 days.
- User-facing text is in Georgian and English. Never claim funding or international
  eligibility that the source does not confirm.
- The page policy blocks inline styles and scripts.
- Never merge `handoff/live-site` into `main`: it replaces the public Supabase key with a marker,
  which broke the catalog on 31 December 2026.
- The repository is public: no patient information, internal notes or secret keys.
- `.vercelignore` decides what Vercel receives. `tests/gateway.cjs` checks the exact list.
- Keep the branches `handoff/live-site` (the exact captured copy) and
  `feature/interventional-only` (SQL for the primary catalog functions, in `db/`).
