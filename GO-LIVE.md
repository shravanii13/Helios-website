# Go-live checklist

What must happen before this site takes real customers. Data gaps and content sign-offs are in [TODO.md](TODO.md); this file is the order of operations.

## Deploy the demo to Vercel

Do these in order. Keys go into `.env.local` or Vercel's settings, never into chat or git.

1. **Push the code** to a private GitHub repository.
2. **Database:** create a Neon (or Supabase) Postgres in an Indian or nearby region and copy the pooled connection string.
3. **Load it** from your computer. In PowerShell, in the project folder (this session's variable overrides `.env.local`; close the window afterwards):
   ```powershell
   $env:DATABASE_URL = "<the production connection string>"
   ```
   ```powershell
   npm run db:deploy
   ```
   ```powershell
   npm run seed
   ```
   The build reads the catalogue, so the database must be loaded before the first deploy.
4. **Storage:** create a private bucket (Supabase Storage or Cloudflare R2), allow `PUT` from the site's address (CORS), and set `STORAGE_DRIVER` to `supabase` or `r2` with its keys. `local` does not work on Vercel.
5. **Vercel:** import the repository. Under Settings, Environment Variables add at least: `DATABASE_URL`, `DEMO_MODE=true`, `DEMO_INBOX`, `SITE_URL`, `BETTER_AUTH_URL` (same as `SITE_URL`), `BETTER_AUTH_SECRET`, `LINK_SIGNING_SECRET`, `CRON_SECRET`, `STORAGE_DRIVER` and its keys, `RESEND_API_KEY`, `EMAIL_FROM`. Add `RAZORPAY_*` and `GROQ_API_KEY` when you have them. `.env.example` explains each. Never set `CHAT_MOCK` or `TRUST_TEST_IP_HEADER`.
6. **Deploy.** Vercel runs `vercel-build`, which applies database migrations and builds. Give preview deployments their own database, or they will migrate the live one.
7. **First admin:** with `$env:DATABASE_URL` set as in step 3, and `SITE_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET` matching Vercel's values:
   ```powershell
   npm run admin:create
   ```
8. **Check:** open the site, book a test ride, sign in at `/admin`, run Lighthouse once on the live address.

## Payments
- [ ] **Add Razorpay test keys** (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`) to `.env.local`, then **run the `razorpay-live` spec**: `npm run build`, then `$env:RZP_LIVE="1"; npx playwright test razorpay-live --project=desktop`. Until then checkout shows "online payment isn't switched on", and the mock-based tests are the proof.
- [ ] After deploy: add the webhook in the Razorpay dashboard, set `RAZORPAY_WEBHOOK_SECRET`, and send one real test event.
- [ ] Before real money: KYC, live keys, `DEMO_MODE=false`.

## Services and keys
- [ ] Resend key and verified sender domain.
- [ ] Private storage (Supabase or R2) and one test upload.
- [ ] Add `GROQ_API_KEY` to `.env.local` (never set `CHAT_MOCK` in production), start the site, then `npm run chat:eval` and read every reply, especially Kannada and Hindi. In Groq's console, turn on Zero Data Retention under Data Controls. With a paid provider, set a monthly spend limit there as well as `CHAT_DAILY_SPEND_CAP_USD`.

## Staff access
- [ ] On the production database: set `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (same as `SITE_URL`) and `FIRST_ADMIN_EMAIL`, then run `npm run admin:create`.
- [ ] Demo mode sends every email, sign-in links included, to `DEMO_INBOX`. So on a deployed demo, staff can only sign in if `DEMO_INBOX` is a mailbox the team reads, and whoever reads that mailbox can sign in as anyone. Keep it restricted, or run with `DEMO_MODE=false` and a verified sender.

## Content and legal
- [ ] Fill in the TBC values (specs, parts, service, warranty, finance, delivery); see TODO.md.
- [ ] Legal pages reviewed with RVCE (`reviewed: true`).

## Security
- [ ] Read the open items in [SECURITY.md](SECURITY.md).
- [ ] After deploy with Razorpay test keys, pay once and confirm the Content-Security-Policy blocks nothing (browser console).
- [ ] If hosting anywhere other than Vercel, add that host's client-IP rule in `src/lib/client-ip.ts`.
- [ ] Once the 3D model is in: run Lighthouse on `/` and `/gt27` (target 75 or better).
