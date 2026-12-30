# Security

What the site does to protect itself and its customers, what was checked in Phase 8, and what is still open.

## Reporting a problem

Email the team (address on `/contact`) with the page and the steps. Don't include anyone's personal data.

## OWASP Top 10 (2021)

| Risk | What the site does | Checked by |
|---|---|---|
| A01 Broken access control | `/admin` is gated in `src/proxy.ts` and again in every page, server action and route handler; the role is read from the database each time. Guest pages (booking, order, quote, claim) need a signed, expiring link. Order and warranty lookups need the matching email or phone and give one "not found" answer for every miss. Uploads are private and served by short-lived signed URLs. | `tests/db/admin-authz.test.ts` (finds admin files from disk), `tests/e2e/admin-auth.spec.ts`, chat and tracking tests |
| A02 Cryptographic failures | No passwords are stored. Sign-in tokens are stored hashed. Signed links are HMAC-SHA256. IP addresses are stored only as keyed hashes. HTTPS only (HSTS). | Unit tests for links and signatures |
| A03 Injection | All queries go through Prisma or parameterised `$queryRaw`; no `Unsafe` queries. Input is validated with zod on the server. React escapes output; the one inline JSON-LD block escapes `<`. CSV export neutralises spreadsheet formulas. | Admin CSV test |
| A04 Insecure design | Prices and stock are recomputed on the server. Slots and stock are reserved in transactions. The chatbot never writes: bookings need the customer to tap a confirm card. | Concurrency tests for slots and stock |
| A05 Security misconfiguration | Content-Security-Policy, `frame-ancestors 'none'`, `nosniff`, referrer and permissions policies, no `X-Powered-By`. Demo mode refuses live Razorpay keys. Local file storage refuses to run on Vercel. | `tests/e2e/site.spec.ts` |
| A06 Vulnerable components | `npm audit --omit=dev` reports nothing. See "Open items" for development tools. | `npm audit` |
| A07 Identification and authentication | Emailed link only, one use, 15 minutes. Link requests are rate limited per IP and per address. Nobody can sign up with a role. Only the link-verification route of Better Auth is exposed. | `admin-auth.spec.ts` |
| A08 Software and data integrity | Razorpay signatures are verified on the server (checkout and webhook); webhook events are processed once. | `tests/db/webhook.test.ts` |
| A09 Logging and monitoring | Every staff change and CSV export is in the audit log. Server errors go to the host's logs. | Admin tests assert audit rows |
| A10 Server-side request forgery | The server fetches only fixed addresses (Razorpay, Resend, the chosen AI provider, the upload store). No URL from a visitor is fetched. | Code review |

## Rate limits and client IP

Limits are counted in Postgres. The client IP is taken only from a header the host sets: on Vercel, `ipAddress()` from `@vercel/functions`. A client-sent `X-Forwarded-For` is ignored (`src/lib/client-ip.ts`, unit tested). The test suite can override this with `TRUST_TEST_IP_HEADER=1`, which works only in demo mode and never on Vercel. **On any host other than Vercel all visitors share one limit** until a rule for that host's proxy is added.

## Uploads

Type is read from the file's first bytes, not its name. Size limits per purpose. Images are re-encoded, which strips EXIF and GPS data. PDFs are stored as sent (their metadata is not removed).

## Secrets

Only in `.env.local` (git-ignored) or the host's settings. Commits are scanned before they are made, and the built browser bundles were checked for every secret value (none found).

## Personal data

The site never asks for Aadhaar, PAN, bank, card or licence numbers, and strips card, Aadhaar and PAN numbers from chat messages before storing them. Chat transcripts are deleted after 30 days. Retention periods for everything else are still to be decided (TODO.md).

## Open items

- **Script policy allows inline scripts.** Prerendered pages can't carry a per-request nonce, so `script-src` includes `'unsafe-inline'` (DECISIONS #84).
- **Development-only audit warnings:** 3 moderate, in `glob`, used by the `@gltf-transform/cli` tool. It doesn't ship to the site, and the only offered fix is a downgrade.
- **Not yet exercised for real:** Razorpay's checkout under the Content-Security-Policy (no test keys), Supabase / R2 uploads, Resend delivery, the live chat model.
- **Demo mode and staff sign-in:** all email goes to `DEMO_INBOX`, sign-in links included. Whoever reads that mailbox can sign in as anyone.
- No independent penetration test has been done.
