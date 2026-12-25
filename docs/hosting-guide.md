# Hosting guide

Written Dec 25, 2026. This is a short guide to putting the demo online. Nothing is deployed yet, no accounts were made and nothing was paid for. [deployment-plan.md](deployment-plan.md) is the longer plan from November. This guide updates it where the build or the hosts have changed since then.

## What was checked on a laptop

Everything was run from production builds with `NODE_ENV=production`, on new empty databases:

- The three services were built with `npm run build`, run with `node dist/server.js` and checked with `GET /health`.
- All migrations applied cleanly with `prisma migrate deploy` on the empty databases, and the seeds ran.
- The built web app ran with `vite preview`. The stack smoke test (`demo-stack`) passed 7 of 7 against it.

Things that would have broken on a host, now fixed on this branch:

| Problem | Fix |
|---|---|
| With the web app and auth on different sites, as on free hosts (`*.onrender.com` subdomains count as different sites), browsers drop auth's refresh cookie. Every page reload signed the person out. Reproduced locally with the web on `localhost` and auth on `127.0.0.1`. | The web host forwards auth's paths (`/auth/*`, `/users`, `/me/availability`, `/sso/*`) to the auth service. The app is built with `VITE_AUTH_URL=/` so it calls its own site. Reload then keeps the session, verified locally with the same proxy in `vite preview` (`AUTH_PROXY`). |
| With no `AUTH_JWT_PRIVATE_KEY`, auth makes a new key at every start, which signs everyone out each time it wakes. Unset URLs default to `localhost`, and `STORAGE_DRIVER=local` loses chat files on hosts that wipe the disk. All of these started without complaint. | In production each service now refuses to start and names each missing or placeholder setting (`src/config-check.ts`). |
| core-api and rewards-api had no start command. Migrations had to be run by hand. | All three have `npm start` = `prisma migrate deploy && node dist/server.js`. |
| Behind a host's proxy, every visitor has the proxy's address, so the per-address request limits counted everyone together. | `TRUST_PROXY=1` reads the visitor's address from `X-Forwarded-For`, trusting only the entry the host's proxy added (so a visitor can't pick their own address). If Render puts more than one proxy in front, raise the number. |
| `services/auth/.env.example` named settings the code does not read (`JWT_PRIVATE_KEY_PATH`, `JWT_ISSUER`). | It now lists `AUTH_JWT_PRIVATE_KEY` and `AUTH_ISSUER`. |

Already fine:
- CORS allows exactly one origin per service. Give the web address with no trailing slash.
- The health checks don't touch the database.
- The phone apps take their server addresses at build time (`--dart-define`). They send tokens in the request body, so the cookie problem does not affect them.
- Socket.IO runs on core-api's own port.
- Supabase storage is built in (`STORAGE_DRIVER=supabase`).

## Options

Prices and limits were checked online on Dec 25, 2026. Free tiers change often, so look again on each pricing page before you sign up.

| | A. Free: Render + Neon + Supabase | B. Always on: Render Starter + Neon + Supabase | C. Railway |
|---|---|---|---|
| Cost | $0 | About $21 a month (3 × $7 Starter; the web app, Neon and Supabase stay free) | Free plan $0 with $5 of usage a month; Hobby $5 a month including $5 of usage, then billed by use |
| Card needed | No | Yes | Not for the free plan or the 30-day trial; yes for Hobby |
| Sleep | Each service sleeps after 15 minutes idle. The first request then waits about a minute. | None | Depends on settings; usage-based |
| Limits that matter | 750 free instance hours a month shared by all Render free services. Neon gives 1 GB and 100 CU-hours per project. Supabase gives 1 GB of files and pauses after a week with no activity. | The same for Neon and Supabase | Three services and Postgres must fit in the $5 of usage. If they don't, they stop (free) or you pay more (Hobby). |
| Work for this repo | None more: `render.yaml` is ready | Change `plan: free` to `plan: starter` in `render.yaml` | A new setup (no config in the repo yet). The cookie fix needs another way to forward auth's paths. |

**Recommendation: A.** It costs nothing and needs no card, and it follows the team lead's rule in deployment-plan.md (free hosts only, and no host may ask for a card). Everything for it is in the repo. Its one real drawback is the one-minute wake-up, which a warm-up just before the demo handles. If the team later wants it always on, B is the same setup with one word changed and a card added.

This differs from the November plan in one way. The web app moves from Cloudflare Pages to a Render static site. Render's rewrite rules can forward paths to another site, so no code runs at the edge. Cloudflare Pages redirects can't do that and would need a Pages Function.

## What you need to do yourself

Claude can't make accounts, accept terms, hold the secrets or press the deploy buttons, so these steps are yours. Keep every secret in a password manager and in the hosts' settings only, never in git or in chat.

1. **Make the accounts:** Render, Neon and Supabase. Signing in with GitHub works for all three. Check that none of them asks for a card. If one does, stop and tell the team.
2. **Neon:**
   - Make three projects in the Singapore region: `autonomy-auth`, `autonomy-core` and `autonomy-rewards`.
   - From each, copy the direct connection string (not the pooled one). Each one is a `DATABASE_URL`.
3. **Supabase:**
   - Make one project in Singapore, with a private Storage bucket named `chat-attachments`.
   - Copy the project URL and the `service_role` key. These go in core-api only.
4. **Make the secrets on your laptop:**
   - A signing key: `openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out auth-key.pem`. Its contents are `AUTH_JWT_PRIVATE_KEY`. Paste it whole, or as one line with `\n` for the line breaks.
   - Two random secrets, for example from `openssl rand -hex 24`:
     - The core-api secret: `SERVICE_CLIENT_SECRET` in core-api, and `CORE_SERVICE_SECRET` when seeding auth.
     - The rewards-api secret: `SERVICE_CLIENT_SECRET` in rewards-api, and `REWARDS_SERVICE_SECRET` when seeding auth.
5. **Render:**
   - New → Blueprint, then pick this repo. Render reads `render.yaml`.
   - Fill in the values it asks for: the three `DATABASE_URL`s, the key, the two secrets, Supabase, and optionally `GEMINI_API_KEY`.
   - Once the four services exist, replace each `<...>` address in their settings and in the web app's rewrite rules with the real `onrender.com` addresses. Then deploy again.
6. **Load the demo data**, once, from your laptop in PowerShell. Do it for each service, with that service's hosted `DATABASE_URL`. For auth, also set the two secrets from step 4. For example, for auth:

   ```powershell
   cd services\auth
   $env:DATABASE_URL='<auth database URL>'; $env:CORE_SERVICE_SECRET='<core secret>'; $env:REWARDS_SERVICE_SECRET='<rewards secret>'
   npx prisma migrate deploy; npx prisma db seed
   ```

   Then the same in `services\core-api` and `services\rewards-api` with their own `DATABASE_URL`. Close the window afterwards so the values don't stay in it.
7. **Check it:**
   - Run the smoke test against the hosted web app: `cd apps\web; $env:E2E_STACK='1'; $env:E2E_WEB_URL='https://<autonomy-web>.onrender.com'; npx playwright test demo-stack`.
   - Then sign in, reload the page, and check that you are still signed in. This proves the rewrite passes auth's cookie through. It is the one part that could not be tried without a Render account.
8. **Phone apps:** build them with the hosted addresses:

   ```powershell
   cd apps\mobile;  flutter build apk --release --dart-define=AUTH_BASE_URL=https://<autonomy-auth>.onrender.com --dart-define=CORE_API_BASE_URL=https://<autonomy-core-api>.onrender.com
   cd apps\rewards; flutter build apk --release --dart-define=AUTH_BASE_URL=https://<autonomy-auth>.onrender.com --dart-define=REWARDS_API_BASE_URL=https://<autonomy-rewards-api>.onrender.com
   ```

   Signing them for release (T117) needs a keystore that you create and keep out of the repo.
9. **On demo day:**
   - Open each service's `/health` about five minutes before you start, then sign in once. This wakes all three services. The web app and both phone apps now wait up to about 70 seconds and say "Still connecting. The server may be starting up" after 5 seconds, but a warm demo is smoother.
   - The day before, open the Supabase dashboard and restore the project if it has paused.

## Rehearsing on a laptop

To try a production build on your own laptop before hosting:
1. Build the services with `npm run build` in each service folder.
2. Start each with `NODE_ENV=production` and its full set of settings. A service that is missing one says which and stops.
3. Build the web app with `VITE_AUTH_URL=/` and `VITE_CORE_URL=<core-api address>`.
4. Serve the web app with `AUTH_PROXY=<auth address> npm run preview -w apps/web`. This forwards auth's paths the way the Render rewrite does.

In Git Bash, write `MSYS_NO_PATHCONV=1` before the build command, or Git Bash turns `/` into a Windows folder path.

Sources (checked Dec 25, 2026):
- Render free tier and Starter: [agentdeals.dev/vendor/render](https://agentdeals.dev/vendor/render), [actualdatabase.com](https://actualdatabase.com/render-free-vs-starter-pricing/)
- Render rewrites to another site: [render.com/docs/redirects-rewrites](https://render.com/docs/redirects-rewrites), [render.com/articles/how-to-proxy-analytics-through-your-own-domain](https://render.com/articles/how-to-proxy-analytics-through-your-own-domain)
- Neon free plan: [neon.com/docs/introduction/plans](https://neon.com/docs/introduction/plans), [neon.com/faqs/free-plan-limits-and-quotas](https://neon.com/faqs/free-plan-limits-and-quotas)
- Supabase free plan and pausing: [supabase.com/pricing](https://www.supabase.com/pricing), [supabase.com/kb/faqs/platform/free-project-pausing](https://supabase.com/kb/faqs/platform/free-project-pausing)
- Railway plans: [railway.com/pricing](https://railway.com/pricing), [docs.railway.com/pricing/plans](https://docs.railway.com/pricing/plans)
- Cloudflare Pages Functions limits: [developers.cloudflare.com/pages/functions/pricing](https://developers.cloudflare.com/pages/functions/pricing/)
