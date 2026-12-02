# MedMate D2C app (customer app)

Mobile-first Next.js app for MedMate: order medicines from neighbourhood pharmacies, handle prescriptions, pay on delivery and track.

Live at https://medmate-app-246.netlify.app (Netlify site id `bf577418-b755-413a-8335-6fe6d0dea044`). The marketing website is a separate project in `../MedMate-Website`.

**Engineers: read `../MedMate_D2C_App_Architecture.docx` first.** It covers every screen, flow, API and known gap. This version of Next.js has breaking changes, so also read `AGENTS.md`.

## What is real

- **Real, with server checks:** accounts and sessions, data sync across devices, prescription upload and review, the staff desk, order stages, medicine requests, data export and account deletion.
- **Demo, do not use with real patients:** the live site shows the sign-in code on screen (`OTP_MODE=demo`). Prices, totals, the wallet and order data are trusted from the browser. Pharmacies, stock, selling prices and licence numbers are sample data.
- **Parked:** the MedMate Assistant home device (`ASSISTANT_ENABLED = false` in `src/lib/assistant.ts`). Its screens and API return 404.
- **Staff tools (December 2026):** Order Control Tower (`/tower`), pharmacy dashboard (`/store`) and rider app (`/rider`), on PostgreSQL. See below.
- **Not built:** online payments, a doctor call system, push or SMS to customers, MedMate Premium, real inventory.

## Run

Node.js is installed at `~/.local/node`. Add it to PATH if your shell does not find it.

    npm install
    npm run dev      # http://localhost:3000, webpack mode
    npm run build && npm run start

Locally no setup is needed: the sign-in code appears on screen and data is saved in `.data/`. The staff desk is at `/review`, with the local key `medmate-review-dev`. Settings are listed in `.env.example`.

## Data: PostgreSQL

Every record (customers, orders, prescriptions, tower and rider records) lives in PostgreSQL (`src/server/pg.ts`, `db.ts`, `user.ts`).

- **Locally:** an embedded Postgres (PGlite) in `.data/pg`, created on first start. No setup.
- **On Netlify:** Netlify Database. The migration in `netlify/database/migrations/0001_init` makes Netlify create it on the first deploy that carries it; the app creates its tables on start. Or set `DATABASE_URL` to any Postgres (keep it in an India region).
- **First start imports the old data once:** locally from `.data/*.json`, on Netlify from the `medmate-*` Netlify Blobs stores. The old files and blobs are left untouched. Marked done in the `app_meta` table (`imported_v1`). To import again (say, after testing a preview while the live site kept writing to Blobs), set `MM_IMPORT_VERSION=v2` and redeploy: customer records are taken only if newer than the database copy, other records only if missing.
- **No lost updates:** a customer record is saved only if nobody changed it since it was read; a clash returns 409 (the customer app then takes the newer data) and staff actions retry by themselves.
- **`orders` table:** kept in step with every customer save, so staff screens ask "which orders are live" instead of reading every customer.

## Order Control Tower (`/tower`)

The staff screen that watches every live order and lists only the ones that need a person (spec: "MedMate Order Control Tower Spec").

- **Sign in:** "Sign in with Google" once `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are set (two-step login is enforced by your Google Workspace policy), or a staff ID and PIN. Accounts and roles come from `TOWER_STAFF`. Locally, four demo accounts show on the sign-in screen: `asha/1111` desk agent (South zone only), `vikram/2222` shift lead, `meera/3333` city manager, `sana/4444` support (view only). A deployment without `TOWER_STAFF` refuses every sign-in.
- **Sessions:** end 12 hours after sign-in, or after 30 minutes without clicks or typing.
- **Screens:** Problems queue, Live board, Map, Pharmacies, Pharmacy business, Riders, Customers, Support chat, Complaints and refunds, Returns, Operations, Reports, Shift handover, Activity log, Settings, an order panel with the actions each role may take, and a printable fallback sheet (`/tower/print`).
- **Problem rules:** `src/server/tower/rules.ts`, E1–E17 from the spec (E17: a cold-chain reading outside 2–8 °C), including cold-chain, wrong delivery codes, rider SOS, customer unreachable, pharmacy paused and rider cash over the limit. Every timer is in Settings.
- **Actions:** `src/server/tower/service.ts`. Role-checked on the server, limited to the person's city and zones, written to the activity log. A second person approves hand-marked deliveries, credits above the asker's limit and refunds above ₹1,000 (all in Settings).
- **Settings** (city managers): timers, credit limits, approval amounts, rider cash limit, cities and zones, who works which zones, and which pharmacies use the pharmacy dashboard.
- **Customer messages:** cancellations, delays, credits and returns put a plain-words message on the order (`mmMsg`), shown on the track page and in Notifications (`src/server/tower/messages.ts`). Internal reasons are never shown.
- **Masked calls:** "Call customer / pharmacy / rider" connects through Exotel (`EXOTEL_*`); MedMate's number rings the staff member's own phone (from `TOWER_STAFF`) first. Without Exotel settings it runs in test mode and dials nothing. Pharmacy numbers: `PHARMACY_PHONES`.
- **Instant updates:** `/api/stream` tells staff screens about any change within about a second; screens also refresh every 15 s as a safety net.
- **Reports:** shift and weekly numbers, problems by type, staff actions, and an orders CSV.

- **Shift handover:** today's figures and open problems by person and by kind; the lead writes the note, tags incidents (accident, theft, abuse, cold chain, short of riders, app down and more), can paste in the open-problems list, and the figures at that moment are saved with it. History for any dates with search, writer and tag filters, waiting/read status, sorting, and how long each took to be read.
- **Activity log:** every action by staff, pharmacies, riders, prescription reviewers and the system, for today, yesterday, 7 or 30 days or any dates up to 92 days, or one order's whole history. Tiles (actions, people, orders touched, by kind, lines to look over, phone numbers seen, downloads, cancellations, money), search, filters by person, role, area, action and hour, toggles (on an order, to look over, with an amount, hide automatic), views by person, action and day, and a CSV download of the period that is itself logged.
- **Settings:** search every setting, pharmacy and person; jump to a section; show only settings that differ from the starting values or unsaved edits. Each field shows its saved value and default (with "use default"); unsaved edits are highlighted and listed for review before saving, with an optional reason. Every save is kept as a version (`setver:` records) with what changed, who and why: the Change history tab filters by dates, person and section, shows each save or each setting changed, and can load an old version back into the form (it only takes effect when a manager saves it). The activity log line now lists each change.
- **Map:** tiles for live orders, urgent, late, out for delivery, packing with no rider, rider locations (live and old), riders on duty with no trip, orders with no map location, and paused partners. Live-order filters (stage, pharmacy, zone, search, urgent, late, no rider, express, cold chain, cash) apply to the map and a sortable live-orders list with problem, time to promise, distance, rider location age and "Find on map". Riders and pharmacy-to-door lines can be hidden; "Fit map to what is shown". Partners list is sortable with a CSV and live orders per pharmacy.
- **Pharmacy business:** Overview by month with a compare-to-last-month option (changes per pharmacy and in the tiles), 12 tiles, quick views (papers to check, accepting under 75%, payout not paid, promoted, trial, no orders), plan and area filters, and a sortable table with missed, declined, answer time, cancelled, shorts and payout status. Offers, Promotions, Plans and bills, and Sales and onboarding each have tiles, status pills, search, dropdown filters and sortable tables with CSV (promotions show today's budget used and cost per order; plans flag trials ending in 7 days and overdue bills; leads show source, last activity, checks done and quiet 7+ days).
- **Live board:** 14 tiles (live, waiting for pharmacy, packing with no rider, out for delivery, late now, close to late, with a problem, delivered today, on time, median order-to-door, cancelled today, cash to collect, value live, sold today); Board, List (sortable with CSV) and Cancelled today (reason, who, stage) views; filters for pharmacy, zone, rider, speed, problem kind and urgency, plus cash, prescription, cold chain, split parcels, late or close, has a problem, and problem nobody has taken. Columns show their value and longest wait; cards show the main problem and who has it.
- **Problems:** 12 tiles (open, urgent, nobody has taken, yours, waiting 15+ min, longest wait, orders affected, late orders, pharmacy and rider problems, people on problems, being watched) and "who has what"; Open now, Table (sortable with CSV, claim from the row) and History views; extra filters for zone, order stage, cold chain and waiting 15+ min. History (any dates up to 92 days) shows each urgent or soon problem seen, whether it is still open, and how soon and by whom the order was first acted on, with type, urgency, pharmacy and person filters.
- **Layout and navigation (every screen):** the tab row across the top, in the same order as always, with counts on what needs a person (urgent problems red, chats waiting, returns, live orders). The numbers in the header open the list behind each one. "Live" shows that updates are arriving, or how long since the last one when the connection struggles.
- **Filters in the address and saved views:** every filter on every tab is kept in the address (`/tower?tab=board&zone=z1&cold=true`; only filters that differ from the start are written, through `useUrlState` in `grid.tsx`), so a copied link opens the same filtered screen and Back steps through filter changes. The "Views" bar at the top of each tab saves the current filters under a name, for yourself or shared with the team; ★ marks the view a tab opens with for you; a changed view offers Save or Undo; each view can be renamed, replaced with the current filters, shared or made private, copied as a link or removed. Team views can be changed or removed by whoever made them, a shift lead or a city manager, and those changes are in the activity log; support staff save views for themselves only. ⌘K finds saved views too. Stored in the `tower` table (`view:<id>`, `viewdef:<staff>`; `src/server/tower/views.ts`, `/api/tower/views`). Views hold filters only, never customer data.
- **Search and keys:** ⌘K or `/` opens one search box: jump to any section or saved view, open any live or today's order by number, customer, pharmacy, rider, area or last four digits, or run a command (sound, desktop alerts, theme, refresh, copy link, print sheet, switch city, sign out). With an empty box it offers the oldest urgent problem nobody has taken. `g` then a letter goes to a section (shown when you hover a tab); on Problems `j`/`k` move, Enter opens and `c` claims; `?` lists every key. Keys never fire while typing.
- **Alerts:** a tone for each new urgent problem (on by default) and, if a person turns them on, desktop alerts while the tower is in the background. The browser tab shows the number of urgent problems.
- **Shared look (`src/app/tower/grid.tsx`, `shell.tsx`):** every tab uses the same tiles (gold = needs a look, red = bad; on a phone one row to swipe), tables (sort any column, show more, CSV) and filters (folded behind one "Filters" button on a phone). Light and dark themes; brand colours stay forest and gold. Patterns were compared with Onfleet, Bringg, PagerDuty, Zendesk, Intercom, Linear and DoorDash's logistics console.
- **Compliance tab** (shift leads, city managers, support; not desk agents): H1 register with CSV, batch recall (which customers got a batch; full phone numbers for managers only, logged), cold-chain readings, customer privacy requests, data breach log with the 72-hour steps, rider concerns, and the rider welfare-fee report. Due dates come from Settings → Compliance and riders.

## Operations (Tier 2, all in the tower)

Everything here is for MedMate staff in the tower; the rider app and customer app only see the results.

- **Automatic dispatch** (`src/server/dispatch.ts`, maths in `src/server/ops-math.ts`): a packed order is offered to one rider at a time for `offerSec`, best first (nearest to the pharmacy, least busy, or already collecting from the same pharmacy with a drop within `groupKm`), up to `tries` riders, then opened to everyone on duty. Riders over the cash limit don't get cash orders; suspended riders get nothing. Operations → Dispatch shows who has each offer and can open it to all at once. Off switch in Settings.
- **Delivery times** (`src/server/eta.ts`): hand-over time, ride minutes per km, median, 80% time and on-time rate per pharmacy and part of the day, from the last 4 weeks. A city manager applies the suggested promise; the customer app then uses it. Rain mode (leads and managers) adds `rainExtraMin` to every promise; there is no weather feed yet, so it is a manual switch.
- **Pharmacy stock** (`src/server/stock.ts`): out-of-stock items per pharmacy, from the pharmacy dashboard, "an item is short", a CSV stock file (`name or code, quantity`), or tower staff. Customers aren't offered an item from a store that is out of it. When an item is short the pharmacy can offer a generic substitute (same ingredients, strength, form and release; never Schedule X; prescription items only by the pharmacist), and the customer chooses on the track page. **The Head of Pharmacy must sign off the substitution policy.**
- **Cases** (`src/server/cases.ts`): every complaint gets a case with a deadline (`caseHours`); 1–2 star ratings open one by themselves. The Complaints and refunds tab has summary tiles (open, overdue, due in 2 hours, opened and resolved in the period, resolved in time, average time to resolve, refunded, MedMate Money given, refunds still to pay, from low ratings), a period (7, 30, 90 days or a year; open cases always shown), status counts, search (words, order, last 4 digits, ref, notes), filters (complaint, way in, owner, pharmacy, rider, outcome, mine, nobody, about an order, no notes, money given, refund to pay, by rule, resolved late) and a sortable table with the order, customer, pharmacy, rider, outcome, refund payment and time taken (CSV). Refunds up to `autoRefundUpTo` for wrong, missing, damaged, overcharged or late orders are approved by rule if it's the customer's first in 30 days; anything else needs a lead or manager (or an agent within their credit limit).
- **Customer messages** (`src/server/notify.ts`): case updates, refunds, "on the way" (with the delivery code) and "delivered" go by WhatsApp (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`), else SMS (Twilio), else test mode where nothing leaves MedMate. Operations → Customer messages shows every message; failed ones can be resent. WhatsApp and SMS need approved templates (and DLT registration for SMS) before go-live.
- **Refunds and cash:** MedMate Money refunds are paid at once; UPI and bank refunds stay "to pay" until Finance records the bank reference (UTR). There is no payment gateway connection yet. Cash check: cash each rider collected against cash handed in, per day, and prepaid orders without a payment reference.
- **Pharmacy partners** (`src/server/partners.ts`): drug licence, GST, pharmacist registration, agreement, commission and payout account (last 4 digits only). Monthly scorecard (offers answered, answer time, misses, shorts, ratings) and payout (items value less commission), marked paid with a UTR by a city manager. A pharmacy whose licence has expired is closed for orders.
- **Rider records:** licence, vehicle papers, insurance, police verification, with expiry alerts; earnings and hours on duty for any period. Only a city manager suspends or reinstates a rider, with a reason the rider is told.
- **Fraud checks** (`src/server/fraud.ts`, leads and managers): delivered far from the address, many refunds, first-order coupon reused at one address, one prescription on several accounts, refused cash orders, locked delivery codes, cash not handed in. Nothing is blocked automatically; staff record what they found.
- **Roles:** desk agents use Dispatch, Delivery times, Stock, Cases and Messages; money, partner, rider records and fraud are for leads, managers and support (view only). Every change is in the activity log.

## Pharmacy business, rider hub, customers and support chat (tower)

All of this lives in the Control Tower only; the customer app, rider app and pharmacy dashboard are unchanged.

- **Pharmacy business** (`src/server/business.ts`): month overview per pharmacy (orders, items sold, commission, promotion spend, plan fee, payout); stock; offers per pharmacy (% off health products or ₹ off one product, with dates; never prescription medicines; MedMate-funded offers need a manager). Offers are recorded in the tower; they are not shown in the customer app yet.
- **Promotions:** a pharmacy's paid booking: a charge per delivered order it handled while promoted, up to a daily budget, taken off the monthly payout beyond the plan's free credit. Recorded and charged in the tower; not shown in the customer app yet (`promoMaxBoost` is kept for when it is).
- **Plans and bills:** Starter, Growth and Pro, with a monthly fee, commission and promotion credit (placeholder prices in Settings → Pharmacy business). New pharmacies get a free trial; bills are made on the first of each month with a message to the pharmacy, then marked paid (UTR), taken from the payout, or waived.
- **Sales and onboarding:** website sign-ups (`/partner`) and sales leads in one pipeline (New → Called → Visit → Documents → Documents checked → Agreement → Training → Live, or Not joining), with owner, follow-up dates, notes and history. "Documents checked" needs a valid licence, GSTIN, pharmacist registration and a checked payout account. **Go live** (city manager) records the pharmacy as a partner in the tower, adds it to a zone and starts its free trial; its dashboard login and its listing in the customer app are set up separately.
- **Riders** (`src/server/people.ts`): orders waiting for a rider, cash held with "Handed in", and who is delivering, going to a pickup, free, off duty or suspended right now; a sortable list (CSV) with each rider's trips given, delivered, cancelled, could not deliver, on time, average minutes, rating and low ratings, km, pay, complaints, open concerns, papers, vehicle and joining date for today, 7 or 30 days, with search and filters (SOS, cash over limit, holding cash, papers, not seen or no location, open concerns, low ratings or complaints, free with no delivery, no rider app, no vehicle on record); each rider's papers, performance (on time, average minutes, rating, km, hours), every trip, pay (per trip, per km, daily bonus; rates in Settings), the welfare fee, cash collected and handed in, pay runs recorded with a UTR, complaints about their deliveries and their own concerns with replies.
- **Pharmacies tab:** every pharmacy now (status, waiting, packing, not confirming) and over today, 7 or 30 days (orders, offers accepted, declined, missed, time to confirm, delivered, cancelled, short, returns, sales, rating, last order), with out-of-stock items, papers, plan, promotion, dashboard and a contact to call (kept in Operations → Pharmacy partners). Every tower table sorts by any column, filters, searches and downloads as CSV (`src/app/tower/grid.tsx`).
- **Returns tab:** summary (waiting, oldest waiting, waiting for a second person, replacements on their way, rider still to collect, and reported, refunded, replaced and declined in the period, average time to decide); the decision cards for returns still waiting (four sort orders); and every return reported in 7, 30, 90 days or a year in a sortable table (CSV) with reason, wanted, items and value, customer, pharmacy, rider, payment, refund and where it went, collection, decision time and what was said; search and filters for reason, refund or replacement, pharmacy, rider, refund method, still to collect, collected, second person, cash orders and customer notes apply to both.
- **Operations tab:** every sub-screen has summary tiles, search, filters and sortable tables with CSV. Dispatch: orders waiting (state, pharmacy, cash, express; minutes since packed) and riders on duty (free, on a trip, no location, not seen). Delivery times: below 90% on time, suggestion differs, too few orders; part of the day sortable. Stock: pharmacies by items out, dashboard or not; each pharmacy's list by how and since. Customer messages: status, kind, sent by, about an order. Refunds and cash: status, method, approver, by rule, days waiting; rider cash gaps; prepaid orders without a reference. Pharmacy partners: plan, not paid, papers, accepted below 90%, missed or short, no deliveries; plan fee and promotion charge columns. Rider records: on duty, off, suspended, papers; earnings with trips per hour and totals. Fraud checks: not reviewed or reviewed, check, level, four sort orders.
- **Reports tab:** today, yesterday, 7 or 30 days, this or last month, or any dates up to 92 days; every figure compared with the period just before (green better, red worse); 23 figures including sales, average order, rating, returns and cancellations by customer; a split by pharmacy, drop area, rider, hour of day, speed, payment or zone with sortable columns and CSV; the day-by-day table sortable with CSV; the orders CSV now also has drop area, rider, rating and returned.
- **Compliance tab:** every sub-screen has summary tiles, search and filters. H1 register: 7, 30, 90 days, 6 months or any dates; pharmacy, medicine, no prescriber, missing batch, check not recorded; sortable. Batch recall: delivered or not, pharmacy; sortable. Cold chain: outside 2–8 °C or in range, pharmacy, no hand-over reading; lowest and highest temperature; CSV. Privacy requests and rider concerns: open, overdue, answered, kind, rider; three sort orders. Data breaches: open, Board report overdue, people not told, closed. Welfare fee: this or last quarter or any dates; sortable with totals. The H1 register, recall list and welfare-fee downloads stay the server's logged downloads only.
- **Map of partners** (`src/server/places.ts`, Map tab): every pharmacy, hospital, nursing home and doctor clinic onboarded with MedMate, with live orders and riders on top. Each partner is measured by the MedMate software it uses: Pharmacy CRM, doctor e-prescription, both, or not yet (a pharmacy on the pharmacy dashboard counts as Pharmacy CRM). Filter by category, area (blocks and phases count as one locality), status, software and name; sort by name, area, type, software or time with MedMate; counts by area and by software. Shift leads and city managers add hospitals, nursing homes and clinics by clicking the map, and pause or change them; only a city manager removes a real one. Test portals get made-up "Sample" places (remove any time).
- **Customers:** search by name, mobile or order number; a sortable list (CSV) with area, joining date, orders, delivered, cancelled, orders in progress, spend, average order, cash orders, first and last order, last active, rating they gave, returns, complaints, refunds, MedMate Money, prescriptions, family, usual pharmacy and chat, filtered by joining date, last order, number of orders, area, usual pharmacy and flags (order in progress, open or overdue complaint, refund to pay, chat waiting, MedMate Money, pays cash, low rating, returns, prescriptions, no name); profile with orders, spend, MedMate Money, refunds, complaints, chat, staff notes and consents. Health details are never shown. Numbers are masked; leads and managers can reveal one (logged). Goodwill MedMate Money within each person's credit limit.
- **Support chat** (`src/server/chat.ts`): the tower inbox lists conversations longest-waiting first (red after `chatReplyMin`), with quick replies, "take it", close, and "open a case from this chat"; summary tiles (waiting, waiting too long, longest wait, nobody has taken, active and closed today, average first reply, became a case); status counts; search in names, last 4 digits, order numbers and message words; filters for who has it, last message date, mine, nobody, customer wrote last, reply not seen, about an order, became a case; seven sort orders; CSV; a reply also goes to the customer by WhatsApp/SMS. The customer side of the chat is not built, so the inbox stays empty until it is.

## Medicine rules (Tier 1 compliance)

- **Schedules:** `src/lib/schedule.ts` works out each product's schedule from its composition: H1 (2013 list) and Schedule X/narcotics (hidden from ordering). Per-product overrides and quantity limits are in `src/lib/compliance.json`. **The Head of Pharmacy must confirm these lists and limits.**
- **Prescription check** (`/review`): signed in per person (`REVIEW_STAFF`). The pharmacist enters the prescriber's name, registration number and the prescription date; older than `rxValidDays` is refused; a prescription file already used on another account needs a note.
- **Packing:** every line needs a batch and expiry (a GS1 barcode scan fills both); packs expiring within `minShelfDays` are refused; cold-chain parcels need a 2–8 °C box reading.
- **H1 register:** written automatically when an H1 medicine is packed (`src/server/register.ts`), kept apart from the customer's account so account deletion does not remove it.
- **Cold chain:** readings at packing, from box loggers (`/api/coldchain`) and at delivery. Any reading outside 2–8 °C raises E17 and holds the hand-over until the tower records the pharmacist's decision (hand over, or take it back).
- **Privacy (DPDP):** customers raise requests and complaints from Account → Privacy; consent changes are logged; the tower tracks due dates, breaches and accounts inactive for `inactiveYears`.

## Pharmacy dashboard (`/store`)

For partner pharmacies, on a tablet at the counter. Turned on store by store in tower Settings ("Pharmacies on the dashboard"); stores not on it keep the old way (MedMate staff confirm by phone). Locally every demo pharmacy is on it; on a deployment none is until a manager ticks it.

- **Accounts:** `PHARMACY_STAFF` (owner, pharmacist, counter; one pharmacy each). Locally each demo pharmacy has `<id>-pharmacist/5555` and `<id>-counter/6666`.
- **Flow:** new order with a timer (90 s first pharmacy, 60 s next) → accept, decline with a reason, or "an item is short" → packing starts once every pharmacy on the delivery accepted and any prescription is verified → pick list, pharmacist signs off prescription items → "packed and sealed" shows a 4-digit pickup code the rider must say at the counter.
- **Timers without a scheduled job:** offers are checked whenever a pharmacy, rider or staff screen asks for data (at most every 10 s), so no extra Netlify function runs. A pharmacy that misses 3 offers in 30 minutes is paused for the day and the tower is told.
- **Open/closed:** the pharmacy, the tower or an automatic pause can close a store for the day; the customer app stops offering it (`/api/stores`).

## Rider app (`/rider`)

Riders sign in with their own ID and PIN (`RIDER_STAFF`; locally `rider-imran/9999` and `rider-deepa/9999`). They can raise concerns (pay, blocks, safety, harassment) that the tower must answer within the set days, and "How the app decides" explains every automatic rule, as the Karnataka platform gig workers law asks. Riders go on duty to get trips; pickup needs the pharmacy's code once it uses the dashboard; three wrong delivery codes lock the hand-over until the tower unlocks it; cold-chain parcels show their time left; SOS reaches the tower at once; "customer not answering" starts a wait, then the tower approves taking the sealed parcel back; cash orders stop once a rider holds more than the cash limit until a lead records the deposit. Cold-chain products are listed in `src/lib/compliance.json` (`coldChain`).

## Demo data and tests

- `node scripts/seed-tower-demo.mjs` (with `npm run dev` running) resets a demo customer (+91 9000000777) whose orders show every problem type, a pending prescription and a return. Local only.
- `npm test` runs the rule, message, schedule, barcode, cold-chain, dispatch, delivery-time, substitute, promotion, onboarding and rider-pay tests.
- Locally the Rx desk has `rx-pharmacist/7777` (can decide) and `rx-desk/8888` (view only). Demo order NM-TD0015 carries an H1 antibiotic: verify its prescription, accept and pack it at Sri Sai (`ss-pharmacist/5555`) and it appears in the H1 register.

## Deploy

    rm -rf .next
    npx netlify-cli@latest deploy --prod --site bf577418-b755-413a-8335-6fe6d0dea044

This breaks a running `next dev`. Restart it afterwards.

### Internal staff portal on the Hostinger VPS

https://medmate-ops.189-72-176-127.sslip.io serves only the Control Tower and the Rx desk (`PORTAL_ONLY=tower,review`), for the internal team, with test accounts and demo data. It runs on the Hostinger VPS (`srv2184069.hstgr.cloud`) next to the other sites:

- Code: `/srv/sites/medmate-ops/releases/<commit>`, with `current` pointing at the live one.
- Service: `medmate-ops` (systemd, user `deploy`, port 3010). Settings in `/srv/sites/medmate-ops/shared/.env` (secrets; never commit).
- Data: embedded Postgres (PGlite) in `/srv/sites/medmate-ops/data/pg` (`MM_ALLOW_LOCAL_DB=1`).
- Web: a `medmate-ops.189-72-176-127.sslip.io` block in `/etc/caddy/Caddyfile`; HTTPS is automatic.
- Backups: `medmate-ops-backup.timer` runs `/usr/local/sbin/medmate-ops-backup` nightly at 03:30 IST. It stops the service for a few seconds, saves `data/pg` to `/srv/backups/medmate-ops/pg-<date>.tar.gz` and keeps 14 days. These copies are on the same server; copy them elsewhere before this holds real data. To restore, follow the comment at the top of the script.
- Accounts: `TOWER_STAFF` and `REVIEW_STAFF` (pharmacist and desk) in the server's `.env`. The old review key is off (`REVIEW_ALLOW_KEY` not set).

To release a new commit: copy `git archive HEAD` to a new `releases/<commit>` folder, then as `deploy` run `npx -y npm@11.19.0 ci && npm run build`. npm 11 is needed because the server's npm 10 rejects the lock file. Then point `current` at it and run `systemctl restart medmate-ops`.

## Layout

- `src/app/*` — one folder per screen; `src/app/api/*` — the API
- `src/server/*` — server-only rules: sessions, sanitising, orders, prescriptions, requests, storage
- `src/lib/store.tsx` — all app state, actions and data sync
- `src/lib/data.ts` — products, pharmacies, pharmacy options, bill, fees and coupons
- `src/lib/catalogue.json`, `compliance.json` — product list; hidden and prescription-only rules
- `src/components/ui.tsx` — shared components and the page Guard
- `src/app/globals.css` — design tokens and type scale
- `public/products/`, `public/details/` — product photos and detail files
- `scripts/` — catalogue import from the master sheets

## Rules to keep

- Prescription items can be ordered without a prescription, but the order waits until one is verified on `/review`. Packing is refused until then.
- Order stages never advance on a timer alone. They move when a pharmacy accepts or packs, a rider picks up or delivers, or staff act; an unanswered pharmacy offer only asks the customer to choose another pharmacy.
- Only Cash on Delivery is live. UPI and cards show as coming soon.
- Support and grievance details come from `NEXT_PUBLIC_*` variables. Screens hide a channel that is not set.
