# Build the Team Helios Racing Sales & Service website

> **Setup (for the human, do this before starting Claude Code)**
> 1. Make an empty project folder, e.g. `thr-sales/`.
> 2. Copy `brand-assets/logos/` from the main website project into `thr-sales/brand-assets/logos/`. Also copy the main site's design-tokens file (the CSS/TS file with the colours and fonts) into `thr-sales/brand-assets/`.
> 3. **3D model:** in Fusion 360, hide fasteners, wiring and any internal parts you don't want on show. Then go to File → Export, choose **FBX** (or OBJ), and put the file in `thr-sales/assets-src/models/`. If you can, keep body panels, wheels, roll cage, motor and battery pack as separate bodies so that colours and hotspots can target them.
> 4. Put car and part photos (any format) in `thr-sales/assets-src/photos/`.
> 5. Set up free or test accounts and keep the keys ready: Razorpay (**test-mode** keys), an Anthropic API key, Resend (for email), and a Postgres database (the Neon or Supabase free tier). You will paste the keys into `.env.local` yourself. Never paste them into chat.
> 6. Save this file as `thr-sales/PROMPT.md`. Open Claude Code in that folder and say: **"Read PROMPT.md. Plan first, then build phase by phase."**

---

You are building the **Sales & Service website** for **Team Helios Racing (THR)**, the e-BAJA team of RV College of Engineering (RVCE), Bengaluru. It sits next to the team's main website, which is a static Astro site. It covers everything a customer does when buying and owning a THR car:

- explore the car in 3D
- compare variants and specs
- book a test ride
- buy and order components
- book service and warranty work
- look at finance options
- get help from an AI assistant

Before you write any code, read this whole file, inspect `brand-assets/` and `assets-src/`, and show me a short plan covering routes, the data model and the phases. If something blocks you, ask. Otherwise make sensible calls and log them in `DECISIONS.md`.

## 0. Ground rules

- **Demo mode is on by default.** `DEMO_MODE=true` does three things: it shows a slim banner on every page ("Concept demo: no real sales or bookings"), it runs Razorpay in test mode, and it sends every email to a sandbox inbox. Going live should take one env change plus the checklist in `GO-LIVE.md`, which you will write.
- **Never invent** prices, specs, part numbers, warranty terms, interest rates, finance partners, service times or stock levels. Real values come only from the data files (section 3). Where a value is missing:
  - seed clearly labelled **sample** data (`isSample: true`, with names like "Variant A (sample)");
  - while demo mode is on, show a small "Sample" tag on it;
  - list every gap in `TODO.md`.
- **Never show a bank's or NBFC's name or logo** as a finance partner unless it appears in `finance.json` with `confirmed: true`.
- **Don't collect sensitive data.** No form may ask for Aadhaar, PAN, a bank account number, a card number or a driving-licence number. Card and UPI details go only through Razorpay's own checkout. Licences are checked in person at the test ride.
- **Every form needs:**
  - server-side validation with zod;
  - rate limiting;
  - a consent checkbox linked to the privacy policy (India's DPDP Act);
  - clear success and failure states.
- Build mobile first. Meet WCAG AA, support the full keyboard, and honour `prefers-reduced-motion`.
- Secrets live only in `.env.local`. Commit a `.env.example` that documents every variable.

## 1. Look and feel

Match the main THR site so the two read as one brand.

| Token | Hex | Use |
|---|---|---|
| `--helios-yellow` | `#F5D000` | Primary accent, CTAs |
| `--asphalt` | `#0B0B0B` | Page background |
| `--carbon` | `#151515` | Cards, raised surfaces |
| `--graphite` | `#262626` | Borders, dividers |
| `--bone` | `#F3F1EA` | Text on dark, light cards |
| `--gt-red` | `#D22B2B` | Use sparingly: GT26, "sale", alerts |

- **Fonts** (self-hosted):
  - **Barlow Condensed 800 italic** for headings and prices
  - **Chakra Petch** for specs, HUD labels and part numbers
  - **Inter** for body text
- **Motifs:** the 10–12° skew on buttons and image masks, thin HUD corner brackets, and hazard-stripe dividers. **Never put yellow text on white or bone.**
- **Where the motion goes:** keep cart, checkout, forms and admin calm and easy to read, with little motion. Save the drama for the home page, the 3D viewer and the variant pages.
- **Tokens:** use the tokens file in `brand-assets/` if it is there. Otherwise use the values above.
- **Footer:**
  - bull logo
  - 20-years badge ("20 YEARS OF HELIOS · 2006–2026")
  - link back to the main site (`MAIN_SITE_URL`, TODO)
  - workshop address
  - legal links

## 2. Tech stack

- **Framework:** **Next.js** (latest stable, App Router) with TypeScript and **Tailwind CSS v4**. Use shadcn/ui primitives restyled to the tokens above.
- **Database:** **PostgreSQL + Prisma**. SQLite is fine for local development until Postgres is set up.
- **Auth:** **Auth.js**.
  - Customers sign in with an email magic link. Signing in is optional, because every customer flow also works for guests.
  - Staff sign in with credentials or a magic link and have one of two roles, `ADMIN` or `STAFF`.
- **Payments:** **Razorpay** Checkout in test mode, covering UPI, cards and netbanking. Verify payment signatures on the server, and handle webhooks idempotently.
- **Email:** **Resend** (or SMTP through Nodemailer) for transactional email. Bookings carry `.ics` calendar attachments.
- **3D:** `@google/model-viewer`, which gives hotspots, AR on phones and a poster fallback. The model pipeline uses `@gltf-transform/cli` (see 4.1).
- **AI chatbot:** the Anthropic API through the Vercel AI SDK (`@ai-sdk/anthropic`), for streaming and tool calls. The model comes from env `CHAT_MODEL` (default `claude-haiku-5-5`).
- **Forms, dates and money:**
  - Forms use react-hook-form + zod.
  - Dates use date-fns, with every time in `Asia/Kolkata`.
  - Money is stored as integer **paise** and shown with `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })`, e.g. ₹1,23,456.
- **Testing:** Vitest for unit tests, Playwright for E2E.
- **Deploy:** Vercel, with Vercel Cron for reminder emails. The domain is TODO (e.g. `sales.teamheliosracing.com`).

## 3. Data

Catalogue content is seeded from version-controlled JSON in `data/`, so the team can review values in git. After seeding it can be edited in the admin panel. Each file has a zod schema, and a bad value makes `npm run seed` fail.

| File | Holds |
|---|---|
| `vehicle.json` | GT26 overview, hero copy, images, 3D model path, hotspot definitions |
| `variants.json` | Each variant: name, tagline, price, headline specs, colours/liveries, included features, available add-ons |
| `specs.json` | Full spec sheet per variant, grouped as: Powertrain (motor, controller, battery pack, BMS, charging), Performance, Chassis, Suspension & Steering, Brakes, Dimensions & Weight, Electronics & DAQ, Safety |
| `addons.json` | Configurator add-ons, with price and the variants each one fits |
| `products.json` | Shop parts and accessories: SKU, part number, subsystem, compatible variants, price, stock, lead time, images, specs, whether pre-order is allowed |
| `service.json` | Service types (name, description, duration, price or "on inspection", whether warranty-eligible), locations, opening hours, slot length, capacity, blackout dates |
| `warranty.json` | Coverage per component (battery pack, motor, controller, chassis, electrics, other): duration, km/hour limits, exclusions |
| `finance.json` | Finance options (loan, EMI, pay-in-full, etc.), rate ranges, tenures, minimum down payment. Partner names only where `confirmed: true` |
| `faq.json` | FAQs, which also feed the chatbot |
| `site.ts` | Contact email and phone, WhatsApp number, workshop address, social links, `MAIN_SITE_URL` |

**Known facts:**
- The workshop is **Helios Workshop, RVCE, Mysore Road, Bengaluru 560059**.
- The 2026 car is **GT26**. All of its specs are TODO.
- A past contact email was `teamhelios.sae@gmail.com` (TODO: confirm it's still current).
- Everything else is TODO or sample data.

## 4. Features

### 4.1 3D model of the car

**Pipeline** (`npm run model`):
1. Convert the Fusion export (FBX/OBJ) to GLB, using FBX2glTF or Blender in background mode. If neither works, stop and ask me to export a GLB from Blender myself.
2. Run `gltf-transform optimize` with Draco or meshopt, resize textures to 2K or less, and convert them to WebP.
3. Aim for 6 MB or less, and report the final file size and triangle count.

**Viewer** (home page and GT26 page):
- Orbit and zoom. The car auto-rotates until the visitor touches it.
- Show a poster image while the model loads, and load the model only when it scrolls into view.
- Put hotspots on the main parts: motor, battery pack, suspension, brakes, chassis and cockpit. Each hotspot opens the matching spec group, and its position is stored in `vehicle.json`.
- When the visitor picks a variant or colour, swap the named body materials to match.
- Add a "View in your space" AR button on phones that support it.

**Fallback:** if no GLB exists yet, show a photo carousel plus a TODO. Never show a fake or stand-in model.

**Stretch:** an exploded-view toggle, if the model's parts are separate nodes.

### 4.2 Product variants

**`/gt26/variants`**
- A card per variant: name, tagline, hero image, four headline specs, and a "from ₹…" price.
- A side-by-side compare table for 2–3 variants. Highlight the differences and add a "show only differences" toggle.

**`/gt26/configure`**
- Steps: variant → colour/livery → add-ons → summary.
- The summary shows the total price and an estimated EMI (from 4.9), with CTAs: **Book a test ride**, **Talk to sales** (a lead form) and **Explore finance**.
- Encode the configuration in the URL so it can be shared.
- The 3D model updates live as the visitor makes choices.

### 4.3 Specifications

- **`/gt26/specs`:** the full spec sheet grouped as in `specs.json`, with a variant switcher, a sticky group nav, and consistent units (kW, Nm, kWh, V, km/h, kg, mm).
- **"Download spec sheet":** generates a branded PDF per variant on the server (e.g. `@react-pdf/renderer`).
- **One source:** the 3D hotspots, the compare table and the chatbot all read the same spec data.

### 4.4 Book a test ride

**`/test-ride` flow:**
1. variant
2. location
3. date
4. time slot (live availability)
5. details: name, phone, email, rider experience level, plus checkboxes confirming the rider is 18+ and holds a valid driving licence
6. consent
7. confirm

**What to expect** (shown on the page):
- a supervised track
- helmet and safety gear provided
- licence checked on arrival
- a safety briefing
- a waiver signed on site
- how long the ride lasts

**After booking:**
- a confirmation page, and an email with an `.ics` attachment
- a signed "manage booking" link to reschedule or cancel
- a reminder email 24 hours before

### 4.5 Service appointment booking

**`/service` flow:**
1. **Vehicle:** chassis/VIN number and variant, or "I'll bring it".
2. **Service type(s):** from `service.json`.
3. **Issue:** a description, plus up to 5 photos.
4. **Slot:** location, then date and time.
5. **Contact details**, then confirm.

**Estimates and warranty:**
- Show the estimated duration and price, or "on inspection" where there is no fixed price.
- If the VIN has active warranty and the chosen service is warranty-eligible, flag "May be covered under warranty" and link to the claim flow.

**Customer view:** customers can view, reschedule and cancel their bookings.

**Staff workflow:** staff move a booking through Booked → Checked in → In service → Ready → Completed. Each step emails the customer.

### 4.6 Warranty servicing

**`/warranty`:** a plain-language coverage table from `warranty.json`, including exclusions.

**Register warranty:** VIN, variant, purchase date, and an invoice upload (PDF or image).

**Check status:** VIN + registered phone → coverage per component, with expiry dates.

**Raise a claim:**
- **The customer enters:** the component, a description of the issue, odometer/hours, photos or video, and a preferred service slot.
- **Claim timeline:** Submitted → Under review → Approved or Rejected (with a reason) → Service scheduled → Resolved.
- **After approval:** an approved claim automatically offers warranty service slots. These use the same slot engine as 4.5, marked as warranty work.

### 4.7 Buy components (shop)

**`/shop`:**
- In-stock spares and accessories, grouped by subsystem: Powertrain, Electrical, Suspension & Steering, Brakes, Chassis & Body, Safety gear, Merchandise.
- Filters for subsystem, compatible variant, price and in-stock; search by name or part number.

**Product page:** gallery, price (GST-inclusive), stock, compatibility (e.g. "Fits GT26 Variant A, B"), specs and related parts.

**Cart:**
- The cart persists for guests and for signed-in users.
- Stock is re-checked at checkout.

**Checkout:**
- A delivery estimate by pincode, or **pickup at the workshop**.
- Guest checkout and Razorpay payment.
- An order confirmation page and email, with an invoice PDF. GST details are TODO; leave out the GST lines if the team isn't GST-registered.

### 4.8 Order components (parts ordering)

This covers parts that aren't simply in stock: made-to-order, back-ordered, bulk or custom.

**`/parts`:**
- Find a part by **part number**, or browse a **clickable exploded diagram for each subsystem** (an SVG with hotspots, or the 3D model's hotspots). Add parts to a parts order.
- Each part shows its lead time.
- Out-of-stock parts can be pre-ordered, either paid now or paid on confirmation (set per product).

**Request a quote (`/parts/quote`)**, for bulk or custom parts:
- The customer lists items and quantities, adds notes, and can upload drawings.
- Staff reply with a quote, which the customer accepts and pays online.

**`/orders/track`:**
- Order ID + email or phone → a status timeline: Placed → Confirmed → Procuring / In production → Shipped (courier and tracking link) → Delivered.
- Orders can be cancelled before they ship, with refunds through Razorpay.

### 4.9 Finance options

**`/finance`:** a card for each option in `finance.json` (e.g. bank loan, EMI, pay in full). Each card has:
- eligibility in plain words
- the documents usually needed (listed only, never collected)
- partner names, only where confirmed

**EMI calculator:**
- **Inputs:**
  - vehicle price, prefilled from the configurator
  - down payment, as a slider plus a ₹ input, with the minimum taken from the data
  - tenure in months
  - interest rate, within the range from the data
- **Formula:** EMI = P·r·(1+r)^n / ((1+r)^n − 1), where r = annual rate / 12 / 100 and n = months. Handle r = 0. Unit-test the formula.
- **Output:** the EMI, total interest and total payable, plus a small principal-vs-interest chart.

**Labelling:** mark every figure "Indicative only. Final rates and approval depend on the lender."

**"Get a finance callback" lead form:** name, phone, email, preferred option, and the chosen variant/configuration. Ask for nothing more.

### 4.10 AI customer-service chatbot

**Panel:**
- A floating launcher on every page, kept clear of the pay button at checkout.
- It opens a side panel, which is full-screen on mobile.
- Replies stream in, and the panel suggests a few quick questions when it opens.

**Grounding:**
- The server builds the system prompt from the live catalogue: variants, specs, prices, add-ons, service types, warranty, finance and FAQs.
- The bot answers only about THR's car, parts, service, warranty, finance and bookings.
- If the data doesn't contain the answer, the bot says so and offers a human.
- It never invents specs, prices or availability, and never gives financial advice beyond the published options.

**Tools** (all server-side):
- `getSpecs`, `compareVariants`, `searchParts`
- `checkTestRideSlots`, `checkServiceSlots`
- `getOrderStatus(orderId, email|phone)`, `getWarrantyStatus(vin, phone)`
- `calculateEmi`, `handoffToHuman`

Order and warranty lookups require the matching email or phone. Never reveal another customer's data.

**Bookings:** the bot collects the details, then shows a confirm card that the customer taps. It never books anything silently. It can also deep-link to the matching form, prefilled.

**Human handoff:** this creates a ticket in admin and offers WhatsApp or email (from `site.ts`).

**Safety and cost:**
- The API key stays on the server.
- Rate limits apply per IP and per session.
- Each reply has a max-token limit, and a daily spend cap is set by an env variable.
- Input length is limited.
- Instructions embedded in uploaded content are ignored.
- Transcripts are kept for 30 days, and the panel says so.

**Languages:** English by default. If the customer writes in Kannada or Hindi, the bot replies in that language.

**Tests:**
- Mock the model in CI.
- Add an eval script with about 25 sample questions: specs, prices, off-topic questions, prompt-injection attempts, and "what's in someone else's order". Check that the answers stay grounded.

### 4.11 Admin panel (`/admin`, staff only)

- **Dashboard:** today's test rides and services, open orders, pending warranty claims, new finance and sales leads, open chatbot handoffs.
- **Calendar:** bookings by location. Staff can manage slots, capacity, opening hours and blackout dates.
- **Catalogue editing (CRUD):** variants, specs, add-ons, products (stock, price, lead time), service types, warranty terms, finance options and FAQs.
- **Orders:** status updates (each one emails the customer), refunds, and replies to quotes.
- **Warranty claims:** review, then approve or reject with a reason.
- **Leads:** finance and sales leads, with CSV export.
- **Chatbot:** transcripts, plus a list of questions the bot couldn't answer (to grow the FAQ).
- **Audit log** of staff actions.

## 5. Booking engine (shared by test rides, service and warranty)

- Generate slots from each location's hours, slot length and per-resource capacity. Respect blackout dates, and keep every time in Asia/Kolkata.
- **No double-booking:**
  - Reserve each slot inside a DB transaction, with a unique constraint.
  - Hold a slot for 10 minutes while the customer finishes the form.
- Rescheduling and cancelling work through signed, expiring links, and from the account page.
- Unit-test slot generation, capacity limits, overlapping bookings and time zones.

## 6. Pages & routes

| Route | Purpose |
|---|---|
| `/` | Hero with the 3D GT26, a variants strip, four big CTAs (Book test ride · Configure · Shop parts · Book service), a finance teaser, FAQs |
| `/gt26`, `/gt26/variants`, `/gt26/configure`, `/gt26/specs` | 4.1–4.3 |
| `/test-ride` | 4.4 |
| `/service`, `/warranty` (+ `/register`, `/status`, `/claim`) | 4.5–4.6 |
| `/shop`, `/shop/[slug]`, `/cart`, `/checkout`, `/order/[id]` | 4.7 |
| `/parts`, `/parts/quote`, `/orders/track` | 4.8 |
| `/finance` | 4.9 |
| `/account` | The customer's vehicles, bookings, orders and claims |
| `/admin/*` | 4.11 |
| `/faq`, `/contact` | Help |
| `/legal/privacy`, `/legal/terms`, `/legal/refunds`, `/legal/shipping` | Template text marked TODO for the team to review. Razorpay requires these pages before it activates live mode |

**Navigation:** Vehicle (Overview, Variants, Specs, Configure) · Test Ride · Shop · Parts · Service & Warranty · Finance · cart icon · account. Make it sticky, with a full-screen menu on mobile.

## 7. Quality bar (check all of this before calling anything done)

- **Playwright E2E for every flow:**
  - test ride booking
  - service booking
  - a double-booking attempt that gets blocked
  - warranty register → claim → approve → service slot
  - shop: add to cart → Razorpay test checkout → order email
  - parts pre-order and RFQ
  - order tracking
  - EMI calculator values
  - chatbot with a mocked model
  - an admin status change that emails the customer
- **Lighthouse (mobile):**
  - Performance ≥ 90 on pages without 3D, and ≥ 75 on 3D pages (with the model lazy-loaded).
  - Accessibility 100.
  - SEO ≥ 95 on public pages. Admin pages are `noindex`.
- **Screenshots:** capture every page at 375, 768 and 1440 px, look at them, and fix anything that's off.
- **Security pass:**
  - authorisation checks on every admin route and server action
  - webhook signature checks
  - rate limits
  - upload limits on file type and size, with EXIF stripped from images
  - no secrets in client bundles
  - an OWASP Top 10 checklist in `SECURITY.md`
- No console errors, and no layout shift from fonts or images.

## 8. Phases

1. Scaffold, design tokens, layout/nav/footer, demo banner, Prisma schema + seed from `data/`, and `/styleguide`.
2. 3D pipeline and viewer, variants, compare, configurator, specs and spec-sheet PDF.
3. Booking engine, then test ride, service and warranty.
4. Shop, cart, Razorpay checkout, parts ordering, RFQ and order tracking.
5. Finance page and EMI calculator.
6. Chatbot, with its eval script.
7. Admin panel.
8. Tests, Lighthouse and the security pass, then the docs and deploy:
   - `README.md`, written for non-coders: how to change a price, add a part, open or close slots, and approve a claim
   - `TODO.md`
   - `GO-LIVE.md`
   - deploy

After each phase: run the build and the tests, check the result in the browser, and give me a short summary of what's done and what's next.
