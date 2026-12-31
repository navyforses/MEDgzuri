# CLAUDE.md: MedGzuri

MedGzuri (medgzuri.com) is a Georgian and English catalog that helps people find
funding for medical treatment and clinical trials, read the conditions, and contact
the organisation. It does not diagnose, choose treatment, or guarantee acceptance.

Read `PROJECT_MEMORY.md` first: it holds the plan, the decisions to preserve and the open issues.

## How a request is served

1. Vercel (`vercel.json`) receives medgzuri.com. Pushing to `main` deploys it automatically.
2. `/catalog.js` runs `api/catalog-client.mjs`, which fetches the live client from the
   Cloudflare site worker and patches it by exact text replacement. A replacement whose
   text no longer matches is skipped silently.
3. `/mg-api/catalog` (GET) runs `api/public-catalog.mjs`, which merges the Cloudflare
   catalog with published programs from Supabase. It returns 503 if either source fails.
4. One Saint Alphonsus permalink goes to `gateway/saint-alphonsus-contact.html`.
5. Everything else is proxied to the Cloudflare worker `medgzuri-site`
   (`site.mjs`, `wrangler.jsonc`, assets in `public-site/`), which calls the
   `medgzuri-catalog-api` worker for `/mg-api/*`.

## Before you deploy or delete

- **Do not deploy `public-site/` to Cloudflare from this repository.** The live client is
  newer than the copy here, so a deploy would remove live features.
- The source of `medgzuri-catalog-api`, the daily source check and the translator is not on
  `main`. An earlier version is in `cloudflare/`, `lib/` and `db/` on the branch
  `feature/interventional-only`. Do not delete that branch.
- `db/` describes the earlier database. The staff dashboard still depends on `profiles.role`.

## Conventions

- User-facing text is in Georgian and English.
- Never publish patient information, internal notes or secrets. The repository is public.
- `.vercelignore` is an allowlist for `api/` and `gateway/` pages: a new file there must be added to it.

## Tests

`npm test` needs no installed dependencies. It covers the copy in `public-site/`, not the
two functions in `api/`.

The former AI search, CRM, GrantKit and FastAPI backend were removed. They remain in git
history up to commit `1ee2110`.
