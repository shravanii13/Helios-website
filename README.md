# THR Sales & Service

The sales and service website for **Team Helios Racing**, the e-BAJA team of RV College of Engineering, Bengaluru. Spec: [`PROMPT.md`](PROMPT.md) · plan: [`PLAN.md`](PLAN.md) · decisions: [`DECISIONS.md`](DECISIONS.md) · gaps: [`TODO.md`](TODO.md).

# Guide for the team

Everything here happens in the browser, at `/admin` on the website. No code needed.

## Signing in

1. Go to `/admin`. You'll be sent to the sign-in page.
2. Type your email, tick the consent box, press **Email me a sign-in link**.
3. Open the link in that email. It works once, for 15 minutes.

While the "Concept demo" banner is on, **every email goes to the team's test inbox**, not to the address typed, so look there. An admin adds or removes staff under **Staff**.

## Change a price

1. **Catalogue**, then **Products** (parts and merchandise), **Variants** (cars), **Add-ons** or **Service types**.
2. Click the name, change the price (in rupees), press **Save**.

The website updates at once. Orders already placed keep their old price. Only enter figures the team has confirmed. Leave a box empty and the site says it is to be confirmed.

## Add a part

1. **Catalogue**, **Products**, **Add new**.
2. Fill in the name, part number, SKU, subsystem, price, stock, lead time and which variants it fits.
3. Press **Save**.

To take a part off the site, press **Hide** in the list (**Show** brings it back). Parts are never deleted, so old orders still make sense. To update stock, open the part, change the number and save.

## Open or close slots

Go to **Calendar**.

- **Close a day or a stretch** (holiday, event): under **Closed dates**, pick **From** and **To**, choose what it applies to (whole location, test rides or service bays), give a reason, press **Add closed dates**. **Remove** reopens it.
- **Change opening hours, slot length or how many can book at once:** under the location's settings, edit and press **Save location**. Hours look like `09:00-18:00`.

Closing a date doesn't cancel bookings already made. Cancel those one by one from **Jobs**, which emails each customer.

## Approve a warranty claim

1. **Claims**, then click the claim number.
2. Read the description and open the photos. **Start review** shows the customer you're looking at it.
3. Either **Approve claim** (they get a link to pick a service slot), or write a reason and press **Reject claim** (they see the reason).
4. When the work is done, **Mark resolved**.

## Day to day

| To do this | Go to |
|---|---|
| See today's rides, services and what's waiting | **Dashboard** |
| Move a service along (each step emails the customer) | **Jobs**, open the booking, **Mark …** |
| Ship an order, add tracking, refund | **Orders**, open the order |
| Price a quote request | **Quotes** |
| See finance and sales enquiries, or download them | **Leads**, **Download CSV** |
| Read chats, handle handoffs, see unanswered questions | **Chat** |
| See every email the site wrote | **Outbox** |
| See who changed what | **Audit** |

**One warning for whoever looks after the code:** `npm run seed` reloads the files in `data/` and **overwrites changes made in the admin panel**. After go-live, edit in the admin panel, not in the files.

Not editable in the admin panel yet: the vehicle page's text, photos and hotspots, adding rows to a spec sheet, and adding a new location.

---

# For developers

## Chat assistant

It runs on Groq's free tier by default (`openai/gpt-oss-120b`). Put a key from [console.groq.com/keys](https://console.groq.com/keys) in `.env.local` as `GROQ_API_KEY` and restart (on Vercel, redeploy).

| Variable | What it does |
|---|---|
| `CHAT_PROVIDER` | `groq` (default), `gemini`, `openrouter` or `anthropic` |
| `CHAT_MODEL` | Model name. Empty = the provider's default. It must support tool calling |
| `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY` | Only the chosen provider's key is used |
| `CHAT_MAX_CALLS_PER_MINUTE`, `CHAT_MAX_TOKENS_PER_MINUTE`, `CHAT_MAX_CALLS_PER_DAY`, `CHAT_MAX_TOKENS_PER_DAY` | Site-wide limits, set below Groq's free tier (8, 7,500, 90, 180,000) |
| `CHAT_MAX_OUTPUT_TOKENS`, `CHAT_DAILY_SPEND_CAP_USD` | Longest reply, and the daily spend cap |

**FAQ mode** is the fallback: free keyword answers from the site's own data, in English. It answers when the key is missing or refused, the model name is wrong or retired, the model fails, a limit is reached, or an AI answer contains a price or figure that isn't in the site's data. The server log says why, without the key or the customer's message. One visitor gets at most 6 AI replies in 10 minutes and 15 a day, then FAQ answers.

Groq's free tier allows 100 model calls a day and a reply often takes two, so expect roughly 45 AI replies a day at most across all visitors.

To test the live model, start the site with `TRUST_TEST_IP_HEADER=1` and run `npm run chat:eval`. It uses much of a day's free allowance and waits when it meets a limit.

## Run it locally

Needs Node 24.16 or newer (24.x). **Don't use 24.15.0 on Windows:** it has a [bug](https://github.com/nodejs/node/issues/62991) that kills the server at random (exit code 3221226505).

```powershell
npm install
npm run db:up        # starts a local Postgres (prisma dev); first time only, then it keeps running
npx prisma migrate dev
npm run seed         # validates data/*.json and loads it
npm run dev          # http://localhost:3000
```

Copy `.env.example` to `.env.local` first. For local work you only need `DATABASE_URL`, `SHADOW_DATABASE_URL`, `DATABASE_POOL_MAX=1`, `BETTER_AUTH_SECRET` and `LINK_SIGNING_SECRET` (the `db:up` command prints the two database URLs).

## Everyday commands

| Command | What it does |
|---|---|
| `npm run data:check` | Checks `data/*.json` without touching the database |
| `npm run seed` | Checks the data, then loads it (fails and writes nothing if anything is wrong) |
| `npm run build` | Production build |
| `npm run admin:create` | Creates the first ADMIN from `FIRST_ADMIN_EMAIL` and sends a sign-in link |
| `npm run chat:eval` | Asks the chatbot about 25 test questions (site must be running) |
| `npm test` | Unit tests plus database tests: booking engine, stock reservation, Razorpay webhook, uploads (Vitest; needs `npm run db:up`) |
| `npm run build && npm run test:e2e` | End-to-end tests (Playwright at 375 px and 1440 px, with axe and sideways-scroll checks). Booking and shop flows run on desktop only, one at a time, against the local database. Razorpay is mocked (see below) |
| `npm run screenshots` | Full-page screenshots at 375 / 768 / 1440 px into `.tmp/screens/` (site must be running) |
| `npm run brand` | Rebuilds fonts, logos, favicons and the share image from `brand-assets/` and `assets-src/brand/` |
| `npm run model` | Converts `assets-src/models/gt27.fbx` (or .obj/.glb) into `public/models/gt27.glb`, renders a poster and updates `data/vehicle.json` |
| `npm run model:selftest` | Checks the model pipeline end to end with a small test FBX (writes only to `.tmp/`) |
| `npm run photos` | Strips EXIF from `assets-src/photos/*` and makes web-sized WebP copies in `public/photos/` |

## Where things live

- `data/`: the catalogue (variants, specs, parts, service, warranty, finance, FAQs) and `site.ts` (contact details). A value is either confirmed or left empty (`null`), which the site shows as TBC.
- `assets-src/brand/`: the GT27 logos (white for dark surfaces, colour for light ones) and the 20-years logo (dark only).
- `brand-assets/`: team and sponsor logos. `public/brand/` holds the web-sized copies.
- `prisma/schema.prisma`: the data model.
- `src/app/(site)/`: public pages. `src/content/legal.tsx`: legal page templates.
- `src/components/brand/`: "Coming soon" state, prices, HUD frames, hazard stripes. `/styleguide` shows them all.

## Booking & email in development

- Every email is written to the `EmailLog` table (the outbox, `/admin/outbox`). With `DEMO_MODE=true` they're addressed to `DEMO_INBOX`, and they're sent through Resend only when `RESEND_API_KEY` is set. Without a key, nothing leaves your machine.
- Uploads go to `.uploads/` with `STORAGE_DRIVER=local`. Use `supabase` or `r2` on Vercel.
- Booking reminders: `/api/cron/reminders` (needs `Authorization: Bearer $CRON_SECRET`). Vercel calls it daily at 09:00 IST (`vercel.json`).

## Payments in development

- Checkout needs `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (test keys, `rzp_test_…`) in `.env.local`. Without them the checkout page says online payment isn't switched on; the shop, cart, parts lookup, quotes and tracking still work.
- **E2E tests don't need real keys or the network.** Playwright starts a small mock of Razorpay's API (`tests/mocks/razorpay-api.mjs`, port 3199) and runs the app with test-only keys. In the browser, a stand-in for Razorpay Checkout returns a payment signed with the same test secret, so the server's signature check is the real code.
- **Real Razorpay test mode:** with real test keys in `.env.local`, run `npm run build`, then:

  ```powershell
  $env:RZP_LIVE="1"; npx playwright test razorpay-live --project=desktop
  ```

  It pays through Razorpay's test checkout (netbanking → Success) and then cancels the order for a real test-mode refund.
- **Webhooks** can't reach `localhost`, so `tests/db/webhook.test.ts` feeds the webhook route signed sample payloads, including duplicate and simultaneous deliveries. After deploying, add the webhook in the Razorpay dashboard (URL and events are in `.env.example`) and copy its secret into `RAZORPAY_WEBHOOK_SECRET`.
- Unpaid orders hold their stock for 30 minutes, then cancel themselves the next time anyone checks out or opens that order. No cron job is needed for this.

## Deploying

The steps are in [GO-LIVE.md](GO-LIVE.md). Security notes are in [SECURITY.md](SECURITY.md).

## Filling in real values (Excel)

`npm run data:export` writes `data-sheets/thr-data.xlsx`, one row per value. The team fills a copy saved as `data-sheets/thr-data-filled.xlsx` (not committed), then:

```bash
npm run data:import -- data-sheets/thr-data-filled.xlsx           # preview only
npm run data:import -- data-sheets/thr-data-filled.xlsx --apply   # save to the database and data/
```

Only rows marked Confirmed = YES are applied. If any row is invalid nothing is written, unless you add `--skip-invalid`. The old `data/` folder is copied to `data-sheets/backups/` first. Only the values the sheet changes are written: stock and admin-panel edits stay (see "Stock and admin-panel edits" below).

### Adding and removing items (GT27 Catalogue)

`npm run data:export-catalogue` writes `data-sheets/GT27 Catalogue.xlsx`, filled with what the site has now: Variants, Specs, Colours, Add-ons and attachments, and Components. Save the filled copy as `data-sheets/GT27 Catalogue-filled.xlsx` and load it with the same `data:import` command (preview first, then `--apply`).

- Only rows marked Confirmed = YES change anything.
- New colours, add-ons and parts go in the empty rows. A part with no SKU gets one (`THR-<category>-001`).
- A blank price means TBC: it is never read as 0, and a part with no price can't be bought. Type 0 only for a free colour.
- Remove = YES takes an item off the site. Deleting a spreadsheet row does nothing. If the item has an open order, quote request or enquiry, the import lists it and waits for `--confirm-removals`.
- Part photos go in `data-sheets/part-photos/` (not committed). The import writes a resized copy, without camera metadata, to `public/parts/`; commit that copy. A missing file is listed and the part gets a placeholder.
- A new category can be typed in the Category column. It appears in the shop and parts pages.
- Saved but not yet shown on the site: delivery lead time, add-on lead time, dimensions and shipping weight.
- The site ships with no parts, add-ons or colours: until they are added here, the shop and those configurator steps say "Coming soon". Services are added in the admin panel (**Catalogue**, **Service types**).

### Stock and admin-panel edits

Both sheets are exported from the database (start it first), so they show current stock and admin edits. Applying writes only what the sheet changed, so nothing else is reset.

- Stock in the sheet is the opening stock of a new part. For an existing part it is written only if "Set stock to this value" is YES.
- A value changed both on the site and in the sheet since the export is a conflict: choose with `--use-sheet=<id,id|all>` or `--keep-admin=<id,id|all>`.
- After applying, a running site is refreshed if `CRON_SECRET` and `SITE_URL` are set; otherwise restart it.
- `npm run seed` is different: it rewrites the database from `data/*.json`, **including stock**. Use it only to set up a new database.
