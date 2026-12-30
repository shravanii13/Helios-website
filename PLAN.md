# Build plan: THR Sales & Service site

The spec is `PROMPT.md`. This file is the working plan. Choices and their reasons are logged in `DECISIONS.md`.

## Stack (versions checked on npm, 2026-11-30)

Next.js 16.4 (App Router, TypeScript) · Tailwind 4.3 · shadcn/ui primitives restyled to THR tokens · Prisma 7.10 on Postgres (`prisma dev` local Postgres until Neon is connected) · Better Auth 1.7 (Prisma adapter, magic link + staff email/password) · private object storage (Supabase Storage / R2 / local fs behind one interface, short-lived signed URLs) · Razorpay · Resend · `@google/model-viewer` 4.4 + `@gltf-transform/cli` 4.5 + `fbx2gltf` · AI SDK 7 + `@ai-sdk/anthropic` · react-hook-form + zod 4 · date-fns + `@date-fns/tz` · `@react-pdf/renderer` · sharp (EXIF strip) · Vitest · Playwright.

## Routes

**Public**
- `/` home: 3D hero, variants strip, 4 CTAs, finance teaser, FAQs
- `/gt26` overview + 3D viewer + hotspots · `/gt26/variants` (cards + compare) · `/gt26/configure?v=&c=&a=` · `/gt26/specs?v=`
- `/test-ride` (7-step flow) → `/test-ride/confirmed/[ref]`
- `/service` (5-step flow) → `/service/confirmed/[ref]`
- `/booking/[token]`: signed manage link (view / reschedule / cancel) for test rides, service and warranty jobs
- `/warranty`, `/warranty/register`, `/warranty/status`, `/warranty/claim`, `/warranty/claim/[token]` (claim timeline + slot picker once approved)
- `/shop`, `/shop/[slug]`, `/cart`, `/checkout`, `/order/[id]` (guest access by signed token)
- `/parts` (part-number lookup, browse by category), `/parts/quote`, `/quote/[token]` (accept + pay), `/orders/track`
- `/finance` (option cards, EMI calculator, callback form)
- `/account` (vehicles, bookings, orders, claims), `/signin`
- `/faq`, `/contact`, `/legal/privacy|terms|refunds|shipping`
- `/styleguide` (noindex)

**Staff** (`/admin/*`, noindex, role-checked in a proxy and again in every page, server action and route handler)
- `/admin` dashboard · `/admin/calendar` (bookings, slots, hours, capacity, blackouts)
- `/admin/catalogue/{variants,specs,addons,products,service-types,warranty,finance,faq}`
- `/admin/orders`, `/admin/quotes`, `/admin/claims`, `/admin/leads` (CSV), `/admin/chat` (transcripts, unanswered, handoffs)
- `/admin/outbox` (every email sent, the demo sandbox view) · `/admin/audit` · `/admin/staff` (ADMIN only)

**API / server**
- `/api/auth/*` · `/api/razorpay/webhook` · `/api/chat` (streaming) · `/api/cron/reminders`
- `/api/spec-sheet/[variant].pdf` · `/api/invoice/[order].pdf` · `/api/uploads/[id]` (authorised download)
- Everything else is server actions.

## Data model (Prisma)

A catalogue value is either confirmed or empty (TBC). Money is `Int` paise. Times are UTC `DateTime`, shown and generated in Asia/Kolkata.

**Catalogue** (seeded from `data/*.json`, editable in admin)
- `Vehicle` (GT26 overview, hero copy, model path, poster) → `Hotspot` (key, label, position, normal, specGroup)
- `Variant` (slug, name, tagline, basePrice, headlineSpecs, features) → `Livery` (name, swatch, material colour map) · `SpecGroup` → `SpecItem` (label, value, unit)
- `Addon` (price) ↔ `Variant` (fits)
- `Product` (sku, partNumber, slug, subsystem, price, stock, leadTimeDays, preorder: NONE / PAY_NOW / PAY_ON_CONFIRM, images, specs) ↔ `Variant` (compatible)
- `Location` (name, address, timezone, hours JSON, slotMinutes) → `Resource` (TEST_RIDE_TRACK / SERVICE_BAY, capacity) · `Blackout` (date range, reason)
- `ServiceType` (duration, price or null for "on inspection", warrantyEligible)
- `WarrantyTerm` (component, months, km/hour limits, exclusions)
- `FinanceOption` (kind, eligibility, documents, rate min/max, tenures, minDownPct, partners[{name, confirmed}])
- `Faq` (question, answer, tags)

**Booking engine**
- `Booking` (ref, kind TEST_RIDE / SERVICE / WARRANTY, status, location, resource, startsAt, endsAt, contact, details JSON, consentAt, manageVersion, reminderSentAt, claimId?)
- `SlotReservation` (resourceId, unitStart, seat, bookingId?, holdToken?, expiresAt?), unique on (resourceId, unitStart, seat), where seat is 0…capacity−1.
  - A booking writes **one row per slot unit it covers**, all on the same seat. So a 3-hour service at 10:00 blocks 10:00–12:30 on its seat, and an 11:00 booking can't take that seat.
  - Inside one transaction, the engine deletes expired holds for the resource and time window, then inserts all the unit rows. A unique violation means "try the next seat", and when no seat is left it means "full".
  - A hold uses the same rows with `expiresAt` = now + 10 min. Converting a hold to a booking just sets `bookingId` and clears `expiresAt`. (DECISIONS #17)
- `BookingEvent` (status timeline; each change emails the customer)

**Ownership & warranty**
- `OwnedVehicle` (vin unique, variant, purchaseDate, phone, email, invoiceUploadId, userId?)
- `WarrantyClaim` (ref, vehicle, component, description, odometerKm/hours, status, rejectReason) → `ClaimEvent`

**Commerce**
- `Cart` (cookie id or userId) → `CartItem`
- `Order` (number, kind SHOP / PARTS / QUOTE, status, fulfilment PICKUP / DELIVERY, pincode, address, contact, subtotal / shipping / total, accessToken) → `OrderItem` (price snapshot, preorder flag) · `OrderEvent` (timeline, courier, tracking URL)
- `Payment` (razorpayOrderId, razorpayPaymentId unique, status, amount) · `Refund` · `WebhookEvent` (eventId unique, for idempotency)
- `QuoteRequest` (items JSON, notes, uploads, status, quotedItems, quotedTotal, validUntil, orderId?)

**Leads, chat, ops**
- `Lead` (FINANCE / SALES, name, phone, email, option, config JSON, consentAt, status)
- `ChatSession` → `ChatMessage` (expiresAt = +30 days) · `UnansweredQuestion` · `HandoffTicket`
- `Upload` (storage key, owner kind/id, mime, size, sha256, original name; **no bytes**: files live in the private object store, served by short-lived signed URLs; images re-encoded with EXIF stripped before upload)
- `EmailLog` (to, originalTo, subject, html, attachments meta, status). In demo mode everything is redirected to the sandbox inbox.
- `RateLimit` (key, window, count) · `AuditLog` (staff, action, entity, diff) · `DailySpend` (chat token cost)
- Better Auth: `User` (role CUSTOMER / STAFF / ADMIN), `Session`, `Account` (unused: there are no passwords), `Verification` (magic-link tokens)

## Phases

| # | Phase | Done when | Needs from the team |
|---|---|---|---|
| 1 | Scaffold, tokens, fonts, layout / nav / footer, demo banner, Prisma schema, zod-validated `data/` + `npm run seed`, `/styleguide`, legal templates | Build passes, seed passes (and fails on bad data), styleguide and shell checked at 375 / 768 / 1440 | Nothing (optional: Neon `DATABASE_URL` in `.env.local`) |
| 2 | `npm run model`, viewer + hotspots + AR + material swap (or photo fallback), variants + compare, configurator (URL state), specs + PDF | Pipeline reports size and triangles; pages checked; compare / configurator tests | **Fusion FBX/OBJ** in `assets-src/models/`, **photos** in `assets-src/photos/` |
| 3 | Slot engine (per-unit rows) + holds + signed links; storage adapters (local / Supabase / R2) + EXIF strip; test ride, service, warranty (register, status, claim, approve → slot); emails with `.ics`; reminder cron | Unit tests: slots, capacity, IST, **long booking blocks a later overlapping one**, **expired hold cleared in the same transaction**; E2E incl. blocked double-booking | Resend key (optional; the outbox works without it); Supabase or R2 bucket before deploy |
| 4 | Shop, cart, checkout (pincode / pickup), Razorpay + webhook, invoice PDF, parts lookup, pre-orders, RFQ → quote → pay, tracking, cancel + refund | E2E with Razorpay test mode | **Razorpay test keys** + webhook secret |
| 5 | `/finance`, EMI calculator + chart, callback lead | Formula unit tests incl. r = 0; E2E values | Real finance data (optional) |
| 6 | Chatbot panel, grounded prompt, 9 tools, confirm cards, handoff, limits / spend cap, 30-day purge, eval script (~25 Qs) | Mocked-model E2E; eval run | **Anthropic API key** |
| 7 | Admin: dashboard, calendar, catalogue CRUD, orders / refunds / quotes, claims, leads CSV, chat review, audit log, outbox | Role tests; status change emails the customer | `FIRST_ADMIN_EMAIL` for `npm run admin:create` |
| 8 | Full E2E suite, Lighthouse, screenshot sweep, security pass + `SECURITY.md`, `README.md` (non-coder), `TODO.md`, `GO-LIVE.md`, Vercel deploy | All of §7 in PROMPT.md met | Vercel account, domain decision |

Every phase ends with: build, then tests, then a browser check, then a short summary.

## Status

- **Phase 1:** done (commit `ffd28c3`).
- **Phase 2:** done (commit `2cb0258`). One stretch item isn't built: the exploded-view toggle. It needs the real model's separate nodes, so it waits until `gt26.fbx` exists.
- **Phase 3:** done. Booking engine, test ride, service, warranty, manage links, email outbox and Resend, storage adapters and uploads, reminder cron. **Moved to Phase 7:** `/account` and customer sign-in (Better Auth), alongside the admin panel and staff screens for service status steps and claim review. The server functions for those (`advanceBookingStatus`, `reviewClaim`) already exist.
- **Phase 4:** done (commit `a34563f`). Shop, part pages, cart, checkout with Razorpay (hermetic mock in tests; live test-mode spec behind `RZP_LIVE=1`), stock reservation, split pre-orders, webhook, refunds, invoice PDF, parts lookup, quotes, order tracking. The live Razorpay run waits for test keys in `.env.local`.
- **Phase 5:** done. `/finance` with option cards, EMI calculator (rate, tenure and down payment held inside the published limits; principal-vs-interest chart) and a finance callback form. The configurator passes the whole build through.
- **Phase 6:** done, against a scripted mock model (no key yet). Chat panel on every customer page, grounded prompt, the nine tools, confirm and handoff cards, rate limits, daily spend cap, 30-day purge, eval script. The live eval run waits for `ANTHROPIC_API_KEY`.
- **Phase 7:** done. Admin panel (dashboard, calendar, jobs, claims, orders and refunds, quotes, catalogue, leads with CSV, chat review, outbox, audit log, staff), sign-in by emailed link, `/account`. Flows are tested against the Razorpay mock; no real email has been sent.
- **Phase 8:** done except the deploy itself, which needs the team's accounts (GO-LIVE.md). Client IP from the host only, CSP, dependency pins, SECURITY.md, team guide, Lighthouse and screenshot pass.
