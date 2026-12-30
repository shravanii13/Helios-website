# Decisions log

Calls made while building the sales site, newest at the bottom. If you disagree with one, change it here and tell whoever is working on the site.

## 2026-11-30: Setup and planning

1. **Project location.** The site lives in `D:\For college\college\team helios\sales\sales website\`, not `thr-sales/`. The folder was empty when work started: no `PROMPT.md`, `brand-assets/` or `assets-src/`. `PROMPT.md` was saved from the chat.

2. **Brand assets come from sibling folders.** These are copied in Phase 1:
   - Logos: `team-helios-website/brand-assets/logos/` (43 files, same set as `Logos_GT26/`). The main site's `DECISIONS.md` notes on logo backgrounds still apply. For example, `THR logo white.png` goes on dark, and most sponsor logos go on bone cards.
   - The 20-years mark: `media/20 years logo/no/THR-20-Years-Logo/SVG/`. The footer uses the SVG **Round Badge** or **Primary Lockup**, Black-Yellow (the default colourway, which carries its own black plate). Its text is outlined, so no extra fonts are needed.

3. **No tokens file exists.** The main site has only `PROMPT.md`, `DECISIONS.md` and `TODO.md` so far, with no code. Tokens come from the table in PROMPT.md §1, which matches the 20-years mark's readme (`#F5D000`, `#0B0B0B`, `#F3F1EA`).

4. **Fonts.** Barlow Condensed, Chakra Petch and Inter (all SIL OFL) are self-hosted via Fontsource. **Not used** on the site: Soul Mission ("All Rights Reserved") and Thuast (`media/GT 27/thuast`, personal use only).

5. **Versions.**
   - Next 16.4, Tailwind 4.3, zod 4, AI SDK 7, model-viewer 4.4.
   - **Prisma is pinned to 7.x (7.10.1).** npm's `latest` tag currently points at an 8.0 release candidate.
   - ~~Auth.js is `next-auth@5`~~ **Superseded by #15** (Better Auth).

6. **Database.** Postgres from day one, with no SQLite step. Locally this is `prisma dev`, a local Postgres with nothing to install. When a Neon/Supabase URL is put in `.env.local`, it's a URL swap with no provider change and no migration rewrite. If `prisma dev` misbehaves on Windows, the fallback is SQLite and it will be noted here.

7. ~~Uploads stored in Postgres~~ **Superseded by #16** (private object store).

8. **Rate limiting** is DB-backed: a fixed-window `RateLimit` table. This works on Vercel serverless without adding Upstash.

9. **Email in demo mode.** Every email is written to `EmailLog` (visible at `/admin/outbox`). If `RESEND_API_KEY` is set, it is also sent, but redirected to `DEMO_INBOX` (default `delivered@resend.dev`, Resend's test inbox). The original recipient is kept in the log.

10. **Reminder cron.** Vercel's Hobby plan runs cron jobs at most once a day. The reminder job therefore runs daily and emails everyone with a booking the next day (`reminderSentAt` makes it idempotent). On Pro, switch it to hourly with an exact 24-hour window (one line in `vercel.json`).

11. **Vercel plan.** Hobby is for non-commercial use, so taking real payments needs Vercel Pro. This goes in `GO-LIVE.md`.

12. **3D toolchain.** Blender and FBX2glTF are not installed globally. The pipeline will use the `fbx2gltf` npm package, which bundles a Windows binary, plus `@gltf-transform/cli`. No model or photos exist yet. Until they do, the viewer shows a branded "3D model coming soon" panel with the TODO, never a stand-in model.

13. ~~Double-booking guard: one row per booking, unique on (resource, start, seat)~~ **Superseded by #17.** That key doesn't stop a 3-hour service at 10:00 from overlapping an 11:00 booking.

14. **Signed links** (manage booking, guest order view, claim page, quote acceptance):
    - HMAC-SHA256 over the id, purpose, version and expiry, using `LINK_SIGNING_SECRET`.
    - Bumping the record's version kills old links. For example, after a reschedule the old email's link stops working.

## 2026-11-30: Plan review changes (from the team)

15. **Auth is Better Auth** (`better-auth` 1.7, Prisma adapter), not `next-auth@5`. Auth.js v5 never left beta, and its maintainers now point new projects to Better Auth.
    - Customers use the magic-link plugin, and signing in stays optional.
    - Staff use email + password, with public sign-up turned off: only an ADMIN can create staff.
    - The role is a `role` field on `User` (`CUSTOMER` | `STAFF` | `ADMIN`).

16. **Uploads live in a private object store**, never in Postgres.
    - Code talks to a small `StorageAdapter` interface (`put`, `signedUrl`, `delete`) with three adapters: `supabase` (Supabase Storage), `r2` (Cloudflare R2, S3 API) and `local` (filesystem under `.uploads/`, for development only). `STORAGE_DRIVER` picks one.
    - The `Upload` table keeps only the object key and metadata (owner, MIME type, size, SHA-256, original name).
    - Files are served through short-lived signed URLs (default 5 minutes). The local adapter signs its URLs with HMAC so it behaves the same way.
    - Images are still re-encoded with sharp to strip EXIF before upload. The adapters are built in Phase 3, when the first upload form arrives.

17. **The double-booking guard is one row per slot unit.**
    - A booking reserves one `SlotReservation` row for **every slot unit it covers**. For example, a 3-hour service with 30-minute slots takes 6 rows (10:00, 10:30 … 12:30).
    - The key is unique on (resource, unitStart, seat). All rows of a booking use the **same seat**, because a bike stays in one bay.
    - A later 11:00 booking on that seat collides on the 11:00 unit, so the database rejects it. The engine then tries the next seat, and if none is free it returns "slot full".
    - Expired holds are deleted **inside the same transaction**, before the insert.
    - The other option, a Postgres exclusion constraint on a `tstzrange` (btree_gist), was rejected. Prisma can't model range types without raw SQL, and the per-unit rows are easy to read in admin.
    - Required unit tests, added in Phase 3 with the engine: a long booking blocks a later overlapping one; an expired hold is cleared in the same transaction and its seat can be booked; capacity is respected per seat; and IST is handled across day boundaries.

18. **Local database is `prisma dev`** until the team adds a Neon `DATABASE_URL` before deploy.

## 2026-11-30 / 12-01: Phase 1 build

19. **Contrast extras on top of the brand tokens** (all in `globals.css`, shown on `/styleguide`):
    - `--gt-red` (#D22B2B) is only 3.9:1 on asphalt, so it is used for **fills** (bone text on red is 4.5:1). Red **text** on dark uses `--gt-red-bright` #F0605A (6.1:1).
    - `--graphite` is too faint for form-control borders (WCAG 1.4.11 needs 3:1), so inputs use `--steel-line` #6B6860 (3.5:1).
    - Secondary text is `--steel` #A8A59C (8.3:1).
    - Light "bone" surfaces switch primary and focus colours to asphalt, so yellow never sits on bone.

20. **₹ glyph.** Barlow Condensed has no ₹, and the Latin subsets of Inter and Chakra Petch don't include it either. `npm run brand` subsets the ₹ from Inter (1.2 KB) and every font stack falls back to it via `unicode-range: U+20B9`. Without this, prices would mix in a system font.

21. **Route groups.** Public pages live in `src/app/(site)/` (header and footer). `/admin` will get its own layout in Phase 7. Routes that later phases build have labelled "Under construction · build phase N" placeholders (noindex), so the nav doesn't 404. Every placeholder must be gone by Phase 8.

22. **Cache Components are on** (the Next 16 default). Catalogue reads use `"use cache"` + `cacheTag("catalogue")`, so pages are prerendered and admin edits will call `revalidateTag("catalogue")`. Per-request data (cart, session) goes inside `<Suspense>`.

23. **Headline specs are spec keys, not copies.** `Variant.headlineSpecKeys` points into the variant's `SpecItem`s, so cards, the compare table, hotspots, the PDF and the chatbot all read one set of numbers.

24. **`prisma dev` quirks on Windows.**
    - Its shadow database is a separate server (port 51215), so `SHADOW_DATABASE_URL` is set for `prisma migrate dev`. Without it, migrate tried to replay migrations into the main database.
    - It also wedges under many connections (`next build` runs ~12–29 workers), so `DATABASE_POOL_MAX=1` locally.
    - If it wedges anyway (ECONNRESET), run `npx prisma dev stop thr-sales`, then `npm run db:up`. Data survives a restart.

25. **Seeding semantics.** `npm run seed` upserts by slug or key. Rows removed from `data/` are deactivated, not deleted, because orders and bookings may reference them. After go-live the admin panel is the source of truth; re-seeding overwrites admin edits to the rows it touches.

26. *(Replaced by #95.)* **Sample rows keep "(sample)" in their name** even when demo mode is off. The validator enforces it, so placeholder data can never pass as real. The Sample tag is an extra signal in demo mode.

27. **Git.** A repository was initialised (`git init`) with nothing committed yet. `.env.local` is ignored; `.env.example` is tracked.

28. **Known audit warning.** `npm audit` reports a ReDoS advisory in `effect`, pulled in by the **Prisma CLI** (a dev tool, not shipped to the browser or server runtime). Fixing it means downgrading Prisma to 6.x, so it is left as is and noted for the Phase 8 security pass.

## 2026-12-02 / 12-03: Phase 2 (vehicle pages)

29. **`npm run model` mirrors `gltf-transform optimize`, with three changes.** It runs the same steps through the gltf-transform API (dedup, weld, simplify, resample, prune, sparse, WebP textures ≤ 2048 px, meshopt). The changes:
    - `dedup` keeps unique names. The CLI's default would merge, for example, `body_paint` and `seat` if both are white, so a livery change would recolour the seat too.
    - `join`, `flatten`, `palette` and `instance` are off. They merge separate bodies, which breaks hotspots, livery swaps and a future exploded view.
    - If the result is over 6 MB, a second pass simplifies harder (ratio 0.5).

30. **Meshopt, not Draco.** model-viewer bundles a meshopt decoder but only enables it once `meshoptDecoderLocation` is set, so the site points it at the self-hosted `public/vendor/meshopt_decoder.js`. Draco would fetch its decoder from Google's CDN.

31. **FBX conversion uses the FBX2glTF binary bundled in the `fbx2gltf` npm package** (no Blender needed). OBJ goes through `obj2gltf`, and a ready GLB is optimised directly. If conversion fails, the script stops and tells the team to export a GLB from Blender (PROMPT.md §4.1).
    - Self-test: `npm run model:selftest` converts `tests/fixtures/model/test-cube.fbx` (an ASCII FBX with two named bodies and materials). It checks the names survive and renders a poster. The fixture is never copied into `public/`.
    - Poster: rendered by model-viewer in headless Chromium (SwiftShader WebGL) with 60 s launch and 90 s render timeouts. If it fails, the viewer falls back to photos or a plain panel.
    - Hotspots: the script suggests positions from node names (motor, battery/pack, brake/caliper, …) and fills only empty `position` values in `vehicle.json`.

32. **Photos: `npm run photos`** re-encodes `assets-src/photos/*` to WebP at 1600 and 800 px with sharp. Re-encoding drops all metadata (EXIF, GPS, XMP, ICC; checked with a test JPEG). New photos are appended to `vehicle.json` › `images` with "TODO" alt text to rewrite. **No team photos exist yet:** `team-helios-website/raw-media/` (Car Reveal, Testing) is still empty, so the viewer shows the "3D model coming soon" panel. Once photos are processed it switches to a photo carousel.

33. **Raw assets aren't committed.** `assets-src/models/*` and `assets-src/photos/*` are git-ignored (FBX exports and camera originals can exceed GitHub's 100 MB limit). Only the processed `public/models` and `public/photos` files are committed.

34. **Git hosting.** `gh` isn't installed on this machine, so the initial commit is local only. The commands to create the private GitHub repo and push were given to the team.

35. **`consentVersion` on every consent-bearing table** (OwnedVehicle, WarrantyClaim, Order, QuoteRequest, Lead; Booking already had it). It stores `site.privacyVersion` alongside `consentAt`.

36. **Configurator EMI estimate.** It uses the first loan/EMI option with a published rate range: its minimum down payment, its longest tenure, and the **midpoint** of the rate range (rounded to 0.25%). The minimum rate would read like an advertised lowest price. The assumptions are printed under the figure, with the "Indicative only…" line. The server action recomputes the total from the catalogue and never trusts the browser's price.

37. **URL-driven pages under Cache Components.**
    - `/gt26/specs?v=` reads `searchParams` inside `<Suspense>` on the server, so the spec table is in the HTML (good for SEO) and streams into the static shell.
    - The configurator reads the URL on the client (`useSearchParams`), so it renders client-side behind a small fallback.

38. **Spec-sheet PDF** (`/api/spec-sheet/<variant>`): @react-pdf/renderer, A4, with the site's own woff2 fonts and the one-glyph ₹ font for prices. The logos are PNGs (react-pdf can't read WebP), generated by `npm run brand`. `outputFileTracingIncludes` makes Vercel bundle the fonts and logos. The sheet always carries a red "SAMPLE DATA" notice when any value is a sample, even with demo mode off, because PDFs get forwarded.

39. **`npm audit` plan for Phase 8** (team's call): first try an `overrides` pin of the vulnerable transitive `effect` package, or a patched Prisma 7.x release. Downgrading Prisma is the last resort.

## 2026-12-03: Phase 3 (booking engine, test ride, service, warranty)

40. **Booking engine** (`src/lib/booking/engine.ts`) implements #17: one row per 30-minute unit on one seat, expired holds deleted in the same transaction, and a retry on the next seat after a unique-key clash. Tests in `tests/db/booking-engine.test.ts`:
    - a 3-hour job at 10:00 blocks an 11:00 booking on the same seat;
    - expired-hold cleanup rolls back with a failed insert (it's in the same transaction);
    - two simultaneous requests for the last seat: exactly one wins;
    - three requests for two seats: exactly two win, on different seats.
    The race tests give each request its own one-connection client. The local `prisma dev` server (an embedded Postgres) breaks when one client pipelines queries over several connections (Postgres error 26000, "unnamed prepared statement does not exist"); real Postgres doesn't.

41. **Durations are always computed on the server:**
    - test ride: `Location.testRideMinutes` (new field, seeded from `service.json`);
    - service: the sum of the chosen service types;
    - warranty: the `warranty-repair` service type.
    The browser never sends a duration.

42. **Holds.** Choosing a time holds it for 10 minutes. Changing location or service types releases the hold straight away. Moving between steps doesn't; the hold just expires. The cron also sweeps old expired holds.

43. **Test ride: 7 spec steps on 5 screens.** Variant → Location → Date & time → Details (with the 18+ and licence confirmations) → Confirm (review + consent + submit). Date and time share a screen, and consent sits next to the button that uses it.

44. **Manage links** (`/booking/<token>`):
    - valid until 2 days after the appointment;
    - reschedule or cancel online while the booking is BOOKED and hasn't started (the cut-off policy is still TODO);
    - every change bumps the version, so older emailed links stop working;
    - cancelling a warranty-service booking puts its claim back to APPROVED, so the customer can pick another slot.

45. **Email.**
    - Every message goes to the `EmailLog` outbox; demo mode adds a `[DEMO]` subject prefix and redirects to `DEMO_INBOX`.
    - Resend is called over its REST API (no SDK), only when `RESEND_API_KEY` is set.
    - Booking emails carry an `.ics` whose SEQUENCE is the booking version, so a reschedule or cancel updates the calendar entry.
    - The team inbox (`site.email`) gets a short notice for new or changed bookings, claims, registrations and sales leads (the Phase 2 TODO is now done).
    - `sendEmail` never throws: a failed email never fails a booking.

46. **Uploads** (sign → PUT straight to storage → finalise), which also avoids Vercel's 4.5 MB request-body limit.
    - **Checks:** file type is read from the file's own bytes, never its name. Size limits are per purpose: photos 15 MB, video 50 MB, invoice 10 MB, drawings 20 MB.
    - **Processing:** images are re-encoded to WebP at ≤ 2400 px with EXIF stripped. PDFs and **videos are stored as-is; video metadata (which can include GPS) isn't stripped** (TODO.md).
    - **Tokens:** a staging ticket (link v0) can only be finalised once. The finished-upload token (v1) attaches once, to the right purpose.
    - **Adapters:** the local adapter returns relative URLs. The Supabase and R2 adapters are written to the same interface and untested until keys exist.

47. **Warranty privacy.**
    - Cover checks and claims need VIN **and** registered phone, and give the same "not found" message whichever is wrong, so VINs can't be enumerated.
    - Registering a taken VIN says only that it's taken.
    - Hour/km limits are shown as conditions; we can't measure usage.
    - A claim's "preferred slot" is a preference, not a reservation.
    - Staff decisions go through `reviewClaim()` (admin UI in Phase 7). Until then the E2E test approves claims directly in the database.

48. **Forms submit without React's automatic reset** (`useSubmit`). `<form action>` resets the form after every server action, which unticks the hidden inputs behind Radix checkboxes while they still *look* ticked. So a retry after any validation error silently dropped consent and the 18+/licence confirmations. This also fixes the Phase 2 sales-lead dialog.

49. **Cache Components details.**
    - Pages behind signed tokens call `connection()` so they're never prerendered.
    - The header nav renders in `<Suspense>` (it reads `usePathname()` for the active link), with a static fallback.
    - Client date-input limits are set after mount, because a component may not read the clock while it's being prerendered.

50. **Reminder cron:** `vercel.json` runs `/api/cron/reminders` daily at 03:30 UTC (09:00 IST), protected by `CRON_SECRET`. `REMINDER_MODE=hourly` gives an exact ~24 h window on Vercel Pro.

51. **`/account` and sign-in move to Phase 7**, together with Better Auth and the admin panel. Until then, customers manage everything through the signed links in their emails.

52. **Raw SQL and dates.** Prisma stores `DateTime` as UTC in a `timestamp without time zone` column. Raw SQL (tests, scripts) must pass UTC explicitly (`$1::timestamptz at time zone 'UTC'`): the `pg` driver sends JS dates in local time, which silently shifts them by 5½ hours.

## 2026-12-05: Phase 4 (shop, cart, checkout, parts, quotes, tracking)

53. **Warranty claims are photos-only** (team decision). Videos keep their metadata, and phones can embed GPS, which sharp can't strip from video. The claim form says that if a video would help, the team will ask for it on WhatsApp. The upload rules reject video for `CLAIM_MEDIA`, and the privacy policy wording matches. This supersedes the video part of #46.

54. **The server decides prices and stock.** The cart stores only product ids and quantities (anonymous, in an httpOnly cookie, 30 days). Prices, stock and availability are recomputed from the database every time the cart, checkout or an order is shown or placed. The amount sent to Razorpay comes from the order row, never from the browser.

55. **Stock reservation is a conditional update.** `UPDATE … SET stock = stock - n WHERE stock >= n RETURNING`, one row at a time in id order (no deadlocks), all inside the order's transaction, so a multi-item order gets everything or nothing. Two buyers can't both take the last unit: the second update matches no row. The DB tests race separate connections for this (2 buyers / 1 unit, 5 buyers / 3 units, multi-item all-or-nothing), and the E2E test races two browsers.
    - Unpaid orders hold stock for **30 minutes**. When that runs out, the order cancels itself and the stock goes back. Each order is claimed with a conditional update, so simultaneous sweeps release it once.
    - The sweep runs wherever stock is shown (shop, part pages, parts lookup, order page), before placing an order, and in the daily cron as a backstop. Otherwise an abandoned checkout could make the last unit look sold out with no way to buy it. The cart and checkout pages don't sweep: Next treats the clock read as a prerender error there, and placing an order re-checks stock anyway.

56. **One cart can become two orders.** In-stock items and "pay now" pre-orders are paid at checkout. "Pay on confirmation" pre-orders become a separate order with nothing charged; staff confirm availability and the customer gets an email with a link to pay. Each order ships separately, so each is charged its own delivery fee. Pay-on-confirmation items reserve no stock.

57. **Razorpay over REST, no SDK.**
    - The checkout signature (`order_id|payment_id`, HMAC with the key secret) is verified on the server, and the payment must belong to that order.
    - In demo mode the app refuses keys that aren't `rzp_test_`.
    - The webhook verifies its signature on the raw body. Each event id is stored once (`WebhookEvent`), and marking an order paid claims the payment row with a conditional update. A redelivered, duplicate or simultaneous event therefore has exactly one effect (one status change, one email).
    - A payment that arrives after the order was cancelled or its hold expired takes the stock again if it's still there. Otherwise it's refunded automatically.

58. **Refunds go through Razorpay** (test mode in demo). A customer can cancel online until the order ships; a paid order is refunded in full. This is a default until the team sets a cancellation policy (TODO.md). A refund is never issued twice for the same order.

59. **Invoices have no GST lines.** The team's GST registration isn't confirmed, so the PDF is titled "Invoice" with no GSTIN, tax breakdown or HSN codes (TODO.md). It's attached to the payment email and downloadable from the order page once paid.

60. **Order and quote pages use signed links**, valid for 365 and 180 days, the same as booking links. "Track order" takes the order number plus the email or phone used, and gives the same "not found" message whichever is wrong.

61. **Quotes (RFQ):** customers list items, quantities and drawings (PDF/images, through the private upload pipeline). Staff price each line (Phase 7 admin; tests do it in the database). Accepting a quote creates an order to pay, and paying marks the quote paid.

62. **Delivery rules are sample data** (`data/shipping.json`): free workshop pickup, plus fee and estimate by pincode, using the longest matching prefix. The estimate adds the dispatch days and any pre-order lead time. Real zones and fees: TODO.md.

63. **The exploded parts diagram feature was removed** from `/parts` (2026-12-23): a placeholder panel is worse than none. It can be re-added when the team has drawings or the 3D model's separate nodes.

64. **Hermetic payment tests.** `RAZORPAY_API_BASE` lets tests point the server at a local mock of Razorpay's API; it's ignored unless it's `http://localhost` or `127.0.0.1`. In E2E, a stand-in for Checkout signs its "payment" with the test key secret, so the server's real verification runs. `tests/e2e/razorpay-live.spec.ts` drives Razorpay's real test checkout and a real test-mode refund when `RZP_LIVE=1` and real test keys are present.

65. **Tables scroll inside their own box**, and that box is `position: relative`. Without it, screen-reader-only text in an off-screen column (absolutely positioned) escaped the scroll box and made the variants page scroll sideways on phones. An E2E check now fails if any main page is wider than the viewport.

66. **Razorpay may use the Payment Request API** in its checkout frame, so `Permissions-Policy` allows `payment` for `api.razorpay.com` and `checkout.razorpay.com` as well as the site itself. The Phase 8 CSP must allow Razorpay's script, frame and API origins.

## Phase 5 (finance)

67. **The calculator takes the build, not a price, in the URL** (`/finance?v=…&c=…&a=…`), so the price is read from the catalogue. The typed price box can override it for what-if sums; a lead records the server-recomputed build price and scenario, never the typed one.

68. **Calculator limits come from the chosen option:** rate inside its range (0.05% steps), tenure from its list, down payment at least its minimum. The default is minimum down, longest tenure, middle rate. A zero rate is supported.

69. **The finance callback asks only for name, phone, email and preferred option,** plus the build. No income, PAN, Aadhaar or bank details.

## Phase 6 (chatbot)

70. **The browser sends only the new message.** History is read from the database, so a visitor can't forge earlier replies or tool results. The chat session is an httpOnly cookie.

71. **The bot never writes on its own.** Booking tools return a confirm card that posts to the same server actions as the booking forms (same validation and limits). `handoffToHuman` shows a form with a consent tick; the ticket is created when the customer sends it.

72. **Order and warranty lookups** require the matching email or phone, return one "not found" message for every miss, omit names, addresses and contacts, and are rate limited separately (10 per 10 minutes per IP).

73. **Spend cap:** the worst-case cost of a reply is reserved in `DailySpend` before the model is called and replaced with the real cost afterwards. An unknown `CHAT_MODEL` is priced high. Haiku runs with thinking off and low effort.

74. **Mock model:** `CHAT_MOCK=1` (demo mode only) swaps Claude for a keyword router that calls the real tools. Tests and the keyless eval use it. Without a key or the mock, the chat runs in FAQ mode (#94).

75. **Card, Aadhaar and PAN numbers are stripped** from messages before they are stored or sent to the model.


## Phase 7 (admin and account)

76. **No passwords at all** (changes #15). Customers and staff both sign in with an emailed link that works once and lasts 15 minutes. `role` can't be set by any request. The first ADMIN comes from `npm run admin:create` (`FIRST_ADMIN_EMAIL`, replacing `ADMIN_EMAILS`); it refuses once another ADMIN exists. ADMINs add and remove STAFF; removing someone ends their sessions.

77. **Only link verification is exposed from Better Auth over HTTP.** Asking for a link, signing out and staff management are our own server actions (validated, rate limited, consent ticked). Sign-in emails are not viewable in the admin outbox, so staff can't sign in as each other. In demo mode, or without an email provider, `admin:create` prints the link in the terminal.

78. **Role checks in two layers.** `src/proxy.ts` gives a real 307 or 404 on `/admin`; every page, action and route handler also calls `requireStaff()` or `requireAdmin()`, with the role read from the database. Tests discover the files from disk, so a new one is covered.

79. **`/account` shows records made with the signed-in email**, which the link proved is theirs. Nothing needs to have been created while signed in.

80. **Refunds** can be partial. The refund row is written under a row lock before Razorpay is called, so the total can't pass what was paid.

81. **Catalogue editing** uses the seed's zod schemas. Slugs are fixed once created and rows are hidden, not deleted. Not editable in admin yet: the vehicle page text, photos and hotspots, the spec sheet's rows (values only), and adding a new location.

82. **Workflow order is enforced on the server.** A test ride goes Booked → Checked in → Completed. A pre-order paid on confirmation can't move past Confirmed until it's paid.

## Phase 8 (hardening)

83. **Client IP** comes only from a host-set header (`ipAddress()` on Vercel). Elsewhere every caller shares one bucket. Tests opt in with `TRUST_TEST_IP_HEADER=1`, honoured only in demo mode.

84. **CSP without nonces.** Page shells are prerendered, so `script-src` needs `'unsafe-inline'`; other sources are limited to this site, Razorpay and the upload store. Set at build time from `STORAGE_DRIVER`.

85. **Dependency pins** (`overrides`): patched `effect` and `mysql2` with Prisma kept at 7 (the plan in #39), and `minimatch` under `glob` 10.

86. **Carts** follow the browser (cookie), signed in or not. Not synced across devices.

87. **Speed and layout:** `main` is at least a screen tall so the footer can't jump; only the body font is preloaded; the demo banner uses it; product pages are prerendered with only stock streamed; the home hero slides without fading in.

88. **Vehicle prices** are confirmed by the team and flagged `priceConfirmed`; tagline, features, specs, colours and add-ons stay sample. Variant names carry no "(sample)" mark, the tagline does. Base prices show in lakh ("₹7.2 L"); totals and instalments are written in full. No GST claim until the team confirms it.

89. **Variant galleries** are separate pictures listed in `data/variants.json` › `gallery` (hero first), labelled "Concept render" wherever shown, and never called a 360 view. The specs page (`/gt26/specs?v=`) is each variant's page. `/gallery-fixture` exists only for the E2E tests, because every real variant has one picture today.

90. **The car is the GT27** (confirmed by the team, 23 December 2026). This replaces any earlier treatment of the name, including hiding "GT27"; older entries and `PROMPT.md` / `PLAN.md` still say GT26 as a record. Routes are `/gt27/…` with permanent redirects from `/gt26/…`. The white GT27 logo goes on dark surfaces and the colour one on light ones, never recoloured or stretched. The 20-years logo has a solid black background, so it appears only on the footer, which is pure black. Favicons use the logo's "27", because the whole wordmark is unreadable at 32 px.

91. **Excel round trip for catalogue values** (`npm run data:export` / `data:import`). One row per value; `data/confirmed.json` records what the team has confirmed, so one confirmed spec loses its sample tag while the rest keep it. An item keeps "(sample)" until all of its sample values are confirmed. Contact details moved to `data/contact.json`, and legal and disclaimer text to `data/content.json`. Library: `exceljs` (SheetJS community can't write dropdowns or cell locking).
92. **Catalogue workbook** (`data:export-catalogue`; the same `data:import` reads it). One row per item. A hidden snapshot sheet holds what was exported, so only cells the team changed are applied and values changed since the export are refused. `Product.subsystem` became text so the team can add categories. Removal drops the item from `data/*.json`; the seed deactivates the row rather than deleting it.
93. **Sheet imports no longer re-seed.** They write only the differences between what the site showed (files + database) and what the sheet changed, so live stock and admin edits survive. Prices of parts, add-ons and colours may be NULL (TBC); parts and variants gained `gstIncluded` (NULL = unknown).
94. **FAQ mode** (no `ANTHROPIC_API_KEY`): keyword matching in `src/lib/chat/faq-intent.ts`, answers in `faq-mode.ts`, built only from site data. Sample and missing figures are answered as "not confirmed yet". It shares AI mode's rate limits, transcripts, lookups, cards and handoff. English only. Adding the key and restarting (or redeploying) switches to AI.
95. **No sample data (24 December 2026).** A catalogue value is either confirmed or empty. Empty shows as "TBC" or "to be confirmed", an empty list as "Coming soon", and spec or compare rows with no value for any variant are left out. The invented figures were removed from `data/` and the database, and the `isSample` flags and "(sample)" labels with them. Sample parts, add-ons, services, colours and FAQs are hidden (`active = false`), not deleted, so old orders still read correctly. Delivery has no fees yet, so checkout offers pickup only. Test-ride and service slots still come from placeholder opening hours, which are not published. The variant base prices are confirmed and stay. Browser tests seed their own filled-in catalogue (`tests/fixtures/datasheet/data`) and put `data/` back afterwards, which overwrites local admin edits. Visible TODO tags (footer, contact page, 3D viewer, legal pages) were removed too: missing links are hidden and open legal details read "to be confirmed". This replaces #26 and the sample parts of #62, #88, #91 and #94.
96. **CAD views in the galleries (26 December 2026).** Each variant has a CAD screenshot after its concept render, marked `"kind": "cad"` in `data/variants.json` and labelled "CAD view". They sit on the same white, thin-bordered panel as the renders rather than being cut out: the background blends in, there are no halos and the car's colours are untouched. They confirm nothing: attachments they show (winch, plough, sprayer, mast) stay unconfirmed and are not linked to any add-on. This updates #89.
97. **Chat providers (26 December 2026).** `CHAT_PROVIDER` picks groq (default), gemini, openrouter or anthropic. FAQ mode answers whenever the AI can't: no key, a refused key, a retired model, an error, or any limit. A reply is finished and checked on the server before it is shown, so it no longer streams word by word; that allows a clean fallback, and `grounding.ts` blocks prices and measured figures that aren't in the catalogue or a tool result. Every model call is counted site-wide in `RateLimit`, below Groq's free limits. The provider gets only each tool's summary, never the card, which can hold contact details. This updates #73, #74 and #94.
98. **Chat when the server is unreachable (26 December 2026).** A "Failed to fetch" in the panel came from the local server dying: Node 24.15.0 has a native crash on Windows, fixed in 24.16.0, so `engines` now asks for that. The panel keeps the general FAQ answers it got when it opened and uses them if a request fails, times out or is cut off (`src/lib/chat/offline.ts`). No raw browser or server error is ever shown.
