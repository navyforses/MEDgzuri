# MedGzuri · production source handoff · 2026-12-31

Start in this folder on `handoff/live-site`. This is a source snapshot, **not a deployment branch**. The repository root contains the historical application, a gateway and an older Workers setup. Do not deploy the root `site.mjs`, `public-site/` or `wrangler.jsonc` over the production Worker. Do not merge this archive into main.

| Component | Source here | Reference |
| --- | --- | --- |
| Site, client and embedded assets | [cloudflare/site.mjs](cloudflare/site.mjs) | medgzuri-site · v043 · 472ad9c0 |
| Catalog API | [cloudflare/api.mjs](cloudflare/api.mjs) | medgzuri-catalog-api · b09a48b2 |
| Translation RPC | [cloudflare/translator.mjs](cloudflare/translator.mjs) | medgzuri-translate · 4cd4d4f4 · deployed bundle |
| Gateway | [vercel/](vercel/) | seven files from navyforses/MEDgzuri at 1ee21100d279bb48c71d960f1cfdedea2de90842 |

The gateway handles a dedicated contact page, two API routes and a fallback to the site Worker. The current browser entry uses `/catalog-v043b.js`. An older `/catalog.js` request follows a different route. The site has both a catalog service binding and a read-only funding feed. Railway is retired and is not part of this deployment.

## Offline verification

See [Cloudflare tests](cloudflare/README.md). No account credentials are needed to run the synthetic tests. Check all archived files from this folder with `shasum -a 256 -c SHA256SUMS`.

## Exact reconstruction

The original site and gateway both included the same funding-project publishable key. This snapshot replaces it with a marker, including in the gateway copy at the repository root on this branch. Inject the historical funding-project `SUPABASE_PUBLISHABLE_KEY` through a secure local environment. It belongs to Supabase project settings → API Keys. It is not necessarily the credential configured on the separate catalog API. Never substitute a service-role key. Do not print or commit reconstructed files.

Run from this directory. The first two commands only check the originals in memory. The remaining commands optionally materialize private copies on a POSIX host outside Git.

```sh
python3 -B cloudflare/restore.py
python3 -B restore-gateway.py
private_dir="$(mktemp -d)"
python3 -B cloudflare/restore.py --output "$private_dir/site.mjs"
python3 -B restore-gateway.py --output "$private_dir/gateway-src"
```

The check fails on any mismatch with the captured site SHA-256 or the seven gateway Git blob IDs. The other two Worker modules require no substitution. This is the runtime JavaScript, not a reconstruction of pre-bundle development sources. Production settings, bindings, Supabase schemas and data, private operations documentation and account access are managed separately. No deployment is triggered by the verification commands.
