# TODO: things only the team can supply

Every gap in the data files and templates is listed here. Until a value is filled in, the site shows it as **TBC** ("to be confirmed") or **Coming soon**, and never a placeholder figure. Tick items off as you fill them in. Most live in `data/`; edit the file, run `npm run data:check`, then `npm run seed`.

Fill them in through the data sheet (README › Filling in real values). The sheet saves these, but the site doesn't show them yet: variant description, "price includes GST", add-on stock, part shipping weight, finance processing fee.

## Replace before going live: estimated figures (added 27 December 2026)
The demo shows estimates, not confirmed values, for these:
- [ ] `data/specs.json`: everything except the team's own figures (peak power, battery, range, top speed, gradeability, total load, towing capacity) and length, width, height, wheelbase, ground clearance, disc diameter, front and rear suspension type, steering and front brakes, which were read from `public/models/gt27.glb`. Check those too.
- [ ] `data/warranty.json`: all periods, hour limits, coverage and exclusions.
- [ ] `data/finance.json`: loan and EMI rates, tenures, down payment, eligibility and documents.
- [ ] `data/variants.json`: the colours, all shown as included in the price.
- [ ] `data/service.json`: the 30-minute test ride (shown because of the entry in `data/confirmed.json`).

## Vehicle & catalogue (`data/`)
- [ ] **GT27 specs**: no value is confirmed yet (all TBC). Needed: motor, controller, battery chemistry / capacity / voltage, BMS, charging time, transmission, performance, chassis, suspension & steering, brakes, dimensions & weight, electronics & DAQ, safety.
- [ ] GT27 overview text (`vehicle.json` › `overview`) and confirmation of the hero copy.
- [ ] **Variants**: Mining ₹7,20,000, Defence ₹7,80,000 and Farming ₹6,50,000 are confirmed prices. Still missing: final taglines, features, specs, colours and add-ons (`variants.json`, `specs.json`, `addons.json`).
- [ ] **Confirm whether prices include GST.** The site makes no claim either way.
- [ ] Liveries per variant, with the glTF material names from the 3D model (`variants.json` › `liveries[].materials`).
- [ ] Add-ons: real list, prices and which variants they fit (`addons.json`).
- [ ] **Parts & merch** (`products.json`): real SKUs, part numbers, prices (GST-inclusive), stock, lead times, pre-order mode, photos.
- [ ] **Part selling prices** should come from the team's actual supplier costs plus a margin. `market-analysis.csv` holds public reference listings only (checked 2026-12-22); the site lists no parts until real ones are added. Get fabricator quotes for the motor mount bracket, wiring harness, A-arm and body panels.
- [ ] **Service** (`service.json`): service types, durations, prices (or "on inspection"), warranty eligibility.
- [ ] Workshop opening hours, slot length, capacity (test-ride riders at once, service bays), minimum notice, how far ahead people can book, holidays / blackout dates.
- [ ] Test-ride duration (`service.json` › `testRide`).
- [ ] **Warranty** terms per component: months, km / hour limits, coverage text, exclusions (`warranty.json`).
- [ ] **Finance** (`finance.json`): real options, rate ranges, tenures, minimum down payment. Partner names only once a partner has confirmed in writing (`confirmed: true`).
- [ ] FAQ answers for delivery times and other open points; more FAQs as questions come in.

## Contact & links (`data/site.ts`, env)
- [ ] Confirm `teamhelios.sae@gmail.com` is still the team inbox (then set `emailConfirmed: true`).
- [ ] Sales / service phone number.
- [ ] WhatsApp Business number.
- [ ] Google Maps link for the workshop gate.
- [ ] Social handles: Instagram, LinkedIn, YouTube.
- [ ] `MAIN_SITE_URL`: the main Astro site's address (is `teamheliosracing.com` still the team's?).
- [ ] Domain for this site (e.g. `sales.teamheliosracing.com`).

## Legal (`src/content/legal.tsx`): review with RVCE before going live
- [ ] Data Fiduciary: which legal entity runs the site (RVCE, the trust, or a team entity).
- [ ] Grievance Officer: name, email, phone, response time.
- [ ] Retention periods for bookings, enquiries, orders / invoices, warranty records.
- [ ] Storage provider in use (Supabase or Cloudflare R2) and courier name(s).
- [ ] GST: is the team GST-registered? GSTIN and invoice wording; leave GST lines out if not.
- [ ] Liability limits and governing law (Terms).
- [ ] Test-ride waiver text.
- [ ] Booking cancellation cut-off; refund timelines; return window and conditions; damaged-delivery reporting window.
- [ ] Delivery area, dispatch time, delivery charges, pickup hours, pickup-only items.
- [ ] Then set `reviewed: true` on each page to remove the "Template" banner.

## Assets
- [ ] **3D model**: converted from the GT27 CAD (`GT27 MC 1611.stp`). A newer export goes in as `assets-src/models/gt27.fbx` (or `.obj` / `.glb`); then run `npm run model` and `npm run seed`.
- [ ] GT27 model year and season: the site no longer says "2026" for the car. Send the year if the tagline should carry one.
- [ ] Logos: send the original `GT27_color.png`, `GT27_White_.png` and `20-years-logo.png` if the copies in `assets-src/brand/` (taken from chat) aren't the final files. A transparent 20-years logo would let it sit on any dark colour.
- [ ] 3D model: the livery colour paints the **frame tubes only** (`body_paint`, added by us after conversion; the STEP file has no materials or body panels). Confirm that is how the liveries should look, or add panels as `body_paint` in Fusion 360. No part is named as a motor, so there is no motor hotspot.
- [ ] Check the hotspot positions on `/gt27` against the car (battery pack = accumulator case, suspension = rear damper, brakes = front disc, chassis = roll cage, cockpit = seat) and adjust them in `data/vehicle.json`.
- [ ] A new model export must name its painted parts' material `body_paint`, or the colour swap stops working.
- [ ] **Photos** of the car and parts in `assets-src/photos/`. The main site's `raw-media/Car Reveal` and `Testing` folders are still empty. Then run `npm run photos`, rewrite each "TODO: describe this photo" alt text in `data/vehicle.json`, and run `npm run seed`.
- [ ] replace the concept renders with real photos or CAD views, and build a real 360 viewer when the model is ready. Each variant has one render and one CAD view today; add more under `gallery` in `data/variants.json` (file, view, alt), run `npm run photos`, then `npm run seed`. The renders have "GT27" and feature claims written into them: check both.

- [ ] A design-tokens file from the main site, if it gets one (this site currently uses the table in PROMPT.md §1).

## Bookings, service & warranty (Phase 3)
- [ ] Real opening hours, slot length, test-ride length, number of riders / service bays, minimum notice and holidays (`data/service.json`). The booking calendar offers slots from placeholder hours until then; the hours are not published on the site.
- [ ] Cancellation / reschedule cut-off: right now customers can change a booking online until it starts.
- [x] Videos in warranty claims: decided photos only; the team asks for a video on WhatsApp when needed (DECISIONS #53).
- [ ] Who reviews warranty claims, and how quickly (screen: `/admin/claims`).

## Shop, payments & parts (Phase 4)
- [ ] **GST:** is the team GST-registered? If yes: GSTIN, HSN codes and the tax lines to add to the invoice. Also say whether the vehicle prices include it. Invoices carry no GST lines until this is answered (DECISIONS #59).
- [ ] **Delivery:** real zones, fees, dispatch days and courier(s) (`data/shipping.json`, all empty: checkout offers workshop pickup only until then). Any pickup-only items. Pickup hours.
- [ ] **Cancellation & refunds:** online self-cancel is allowed until an order ships, with a full refund. Confirm or change that, and the refund timeline wording (`src/content/legal.tsx`).
- [ ] Pre-orders: who confirms availability, and how fast. Who prices quotes, and how long a quote stays valid (default 14 days in the tests). Screens: `/admin/orders` and `/admin/quotes`.
- [ ] **Razorpay:** save test keys in `.env.local` (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`), then run the live test (README › Payments in development). After deploying, add the webhook in the dashboard and copy its secret into `RAZORPAY_WEBHOOK_SECRET` on Vercel. Before real payments: KYC, live keys, and turning demo mode off.

## Finance (Phase 5)
- [ ] Real finance options, rate ranges, tenures and minimum down payment (`data/finance.json`). Name a lender only once it has confirmed in writing (`confirmed: true`).
- [ ] Who calls back finance leads, and how quickly.
- [ ] **Add Razorpay test keys and run the `razorpay-live` spec** (GO-LIVE.md). Skipped for now by the team.

## Chatbot (Phase 6)
- [ ] Run the live eval once a real Groq key is in (`npm run chat:eval`); a mock run proves only the plumbing.
- [ ] A Kannada and a Hindi speaker to check a few live replies.
- [ ] WhatsApp number in `data/site.ts`, so handoff can offer it (email only until then).
- [ ] Who reads handoff tickets, and how quickly.

## Code
- [ ] Deploy to Vercel (GO-LIVE.md). Needs the team's Vercel, database, storage and email accounts.
- [ ] Admin panel can't yet edit the vehicle page text, photos or hotspots, add spec-sheet rows, or add a location.
- [ ] A signed-in customer's cart doesn't follow them to another device.
- [ ] Watch for a server hang: once, during a local test run, the production server went to full CPU and stopped answering. Not reproduced in later full runs or a 2,600-request stress test. Separately, the local test runner or local database fails now and then (Node worker crash, garbled reply). Keep an eye on function timeouts after deploy.
- [ ] GitHub: install the GitHub CLI and push the repo, or create the repo on github.com and push.
- [x] Sales leads are emailed (acknowledgement to the customer, notice to the team inbox).
- [ ] After adding keys: send one real test email through Resend, and upload one file through Supabase or R2. Those adapters are written but untested.

## Accounts & keys (paste into `.env.local` yourself, never into chat)
- [ ] Neon (or Supabase) Postgres: `DATABASE_URL`, before deploy.
- [ ] Resend: `RESEND_API_KEY` and a verified sender domain for `EMAIL_FROM` (Phase 3).
- [ ] Supabase Storage or Cloudflare R2 private bucket + keys (Phase 3, before deploy).
- [ ] Razorpay **test** keys (Phase 4: not in `.env.local` yet, so checkout shows as closed outside the tests). Webhook secret from the dashboard after deploy.
- [ ] Groq API key, `GROQ_API_KEY` (free tier; see README › Chat assistant).
- [ ] First ADMIN: set `FIRST_ADMIN_EMAIL` in `.env.local`, then `npm run admin:create`. Add other staff from `/admin/staff` (collect their email addresses).
- [ ] Vercel account (Pro plan before taking real payments: Hobby is non-commercial).
