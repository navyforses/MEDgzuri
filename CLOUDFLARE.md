# MedGzuri private pilot

This pilot serves the opportunities catalog and staff UI only. Keep the existing site, DNS, authentication data, subscriptions and old schedulers unchanged. Never copy patient records. No Railway service, paid AI calls or Meta credentials are needed.

## Fresh Supabase project

Run db/cloudflare-base.sql, db/opportunities.sql and db/cloudflare-api.sql in order on an empty project. Use a single transaction by removing the individual BEGIN and COMMIT wrappers when combining files. Keep mg outside the exposed schemas. Verify five tables with RLS, six source definitions, zero published records and all automation flags off. An empty catalog should return HTTP 200 and [].

## Closed deployment

Run npm ci, npm run test:cf and npm run check:cf. Verify the Cloudflare account and the two names before deploying. Run npx wrangler deploy and npx wrangler deploy -c cloudflare/daily.jsonc. Keep workers_dev and preview_urls false, with no routes, no service entry points from public workers and no cron schedules. Configure SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY as web Worker secrets. Never upload service_role, a project owner password or a Facebook token. Use wrangler secret list to verify binding names only.

## Gates for later testing

- Provision an approved test identity through Supabase Auth and explicitly assign its own profiles row. Test an unprivileged user as well. Keep signups controlled.
- Use separate restricted database logins with NOINHERIT and permission to SET ROLE only to mg_staff (web MG_PRIVATE_DB_URL) or mg_worker (daily MG_WORKER_DB_URL). Verify TLS and role isolation using synthetic records. Do not mix the bindings.
- Keep support disabled at both the Worker and database until consent, abuse controls and retention are reviewed. Keep Facebook disabled.
- Before enabling a schedule, verify CPU and request usage on the free plan, disable any duplicate schedule and test a bounded source batch. No automatic plan upgrades. The source Worker needs both MG_PROCESS_ENABLED=true and MG_SCHEDULER=cloudflare plus an explicit trigger and database opt-in.
- Production changes require separate approval. For staging rollback use a known good version of each Worker with triggers still disabled. Preserve the database and legacy deployment.
