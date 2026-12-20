# Project status

Where Make My Marriage stands, one entry per big feature. Newest entries go at
the top of the log. Product questions and differences from the specs go in
[decisions.md](decisions.md), not here.

Status values: **Done** (merged into `dev`), **In progress** (on a feature
branch), **Next**, **Later**.

## Summary

| Feature                                         | Status      | Branch / PR                        | Updated    |
| ----------------------------------------------- | ----------- | ---------------------------------- | ---------- |
| Foundation scaffold                             | Done        | `dev` (first commits)              | 2026-11-03 |
| Dashboard (sample data)                         | Done        | `feature/dashboard`, PR #1         | 2026-11-04 |
| Landing page (homepage), sign-up and log-in UI  | Done        | `feature/landing`, PR #2           | 2026-11-05 |
| Permission checks and rate limits (platform)    | Done        | `feature/auth-api`, PR #3          | 2026-11-11 |
| Accounts: database, sign-up and log-in API      | Done        | `feature/auth-api`, PR #3          | 2026-11-11 |
| Dashboard only after login (`proxy.ts`)         | Done        | `feature/auth-api`, PR #3          | 2026-11-11 |
| Create wedding (`/wedding/new`)                 | Done        | `feature/auth-api`, PR #3          | 2026-11-11 |
| Email verification and forgot password          | Done        | `feature/auth-api`, PR #3          | 2026-11-11 |
| Landing page knows who's signed in              | Done        | `feature/landing-session`, PR #4   | 2026-11-11 |
| Members and invites                             | Done        | `feature/members`, PR #5           | 2026-11-13 |
| Email (Gmail, or Resend)                        | Done        | `feature/email`, PR #6             | 2026-11-15 |
| Wedding settings (`/settings/wedding`)          | Done        | `feature/wedding-settings`, PR #7  | 2026-11-16 |
| Deployment (Vercel, Production from `main`)     | Done        | `feature/deploy`, PR #8            | 2026-11-16 |
| Database indexes in production (`db:indexes`)   | Done        | `fix/db-indexes`, PR #9            | 2026-11-16 |
| Emailed links never use localhost on Vercel     | Done        | `fix/app-url`, PR #10              | 2026-11-17 |
| Events (`/events`)                              | Done        | `feature/events`, PR #12           | 2026-11-17 |
| Tasks (`/tasks`)                                | Done        | `feature/tasks`, PR #14            | 2026-11-17 |
| Next.js security upgrade (16.4.3 → 16.4.5)      | Done        | `fix/next-security`, PR #16        | 2026-11-17 |
| Dashboard on real data                          | Done        | `feature/dashboard-real`, PR #18   | 2026-11-18 |
| Expenses (`/expenses`)                          | Done        | `feature/expenses`, PR #19         | 2026-11-18 |
| Vendors (`/vendors`)                            | Done        | `feature/vendors`, PR #20          | 2026-11-18 |
| Clearer "Get started" checklist                 | Done        | `fix/getting-started`, PR #22      | 2026-11-18 |
| Activity log (`/activity`)                      | Done        | `feature/activity-log`, PR #23     | 2026-12-01 |
| Notifications and jobs runner                   | Done        | `feature/notifications`, PR #25    | 2026-12-02 |
| Dashboard matches the new Stitch design         | Done        | `feature/dashboard-stitch`, PR #25 | 2026-12-02 |
| Guests (`/guests`)                              | Done        | PRs #28, #29, #30                  | 2026-12-03 |
| Invitations (`/i/<token>`, sending)             | Done        | PRs #33, #34, #35                  | 2026-12-04 |
| Wedding website (`/w/<slug>`)                   | Done        | PR #36                             | 2026-12-05 |
| RSVP (answers on the invitation page)           | Done        | PR #38                             | 2026-12-06 |
| Headcount exports (per event, Excel and PDF)    | Done        | PR #39                             | 2026-12-07 |
| WedHub name, logo, log-in page and landing page | Done        | PR #42 (released in PR #43)        | 2026-12-10 |
| Email limit over any 24 hours                   | Done        | PR #45 (released in PR #46)        | 2026-12-12 |
| Storage and uploads (R2), part 1                | Done        | `feature/storage`                  | 2026-12-16 |
| Gallery screens for organisers                  | Done        | `feature/gallery`                  | 2026-12-16 |
| Event album covers                              | Done        | `feature/event-covers`             | 2026-12-16 |
| Wedding website and app traditional look        | Done        | `feature/website-look`             | 2026-12-19 |
| Guest uploads: event QR codes (U1)              | In progress | `feature/guest-uploads`            | 2026-12-20 |

## Log

### 2026-12-20: Guest uploads, step U1: event QR codes (In progress)

- Security upgrades merged in PR #52 and released with the gallery and the
  new look in PR #51; production indexes rebuilt.
- **Built (decision 111):** a "Photo upload QR code" card for Admins on each
  event page (PNG and SVG downloads, the link with Copy, Replace QR code);
  the upload-only page `/u/{token}` for guests with no account; the API for
  the QR code, replacing it, and reserving and confirming QR uploads; 60
  photos an hour per IP.
- Tested: unit tests for the page lookup, replacing, the image formats,
  uploads credited to "Guest", the per-IP limit and unknown codes; an
  end-to-end test for the Admin card, a Manager being refused, replacing
  the code, and a guest uploading from a phone.
- **Next:** U2, uploads and viewing through the guest's personal link.

### 2026-12-16: Wedding website and app traditional look (Done)

- **Built (decision 95):** `/w/<slug>` sits on the owner's lotus backdrop
  (kumkum red, fixed while scrolling). The couple's names are in script,
  the details on ivory cards, and Celebrations shows each event's album
  cover with its name and date underneath. "Coming soon" pages use the same backdrop.
- **App (decision 96):** every signed-in page has the lotus backdrop, softened,
  with the lotuses exactly in the top-right and bottom-left corners; the
  sidebar and top bar let them show through, and menu names are black and
  bold.
- **Foreground (decision 97):** cards have a soft warm shadow; card titles,
  the countdown and the dashboard totals are maroon; the Get started bar is
  maroon.
- **New background (decision 98):** the owner's traditional design replaces
  the lotuses: ivory paper with banana leaves, jasmine, the brass lamp,
  parrots, Ganesha and lotuses pinned to the four corners; the website's
  content sits on its red woven panel.
- **Owner's pieces (decision 99):** the website is now the owner's invitation
  design, rebuilt from their separate ornament images (frame, banana plant,
  Ganesha and brass pots, white lotuses, parrots, kolam) placed as in their
  full design, at full clarity; the app uses the same pieces at the edges.
- **Red cloth website (decisions 99–100):** the whole wedding website is the
  owner's red linen cloth, softened to maroon, with no ivory; the app stays
  on the ivory paper.
- **App shell (decisions 100–102, 109):** a see-through maroon menu with a
  gold edge and grouped links (Plan, People, Money & vendors, Share); a
  menu button in its top-left corner hides it, uncovering the artwork, and
  the page re-centres with the ornaments showing on both sides; the top bar
  has a gold hairline and buttons a gold edge.
- **Dashboard (decisions 103–104, 106–108):** no "Get started" checklist
  and no task progress bar; a large countdown with the wedding's name in
  script and the owner's line drawing of the couple; a live Gallery card
  with album covers; a centred "Add a task" when nothing is assigned; the
  website link on one line with "Copy link".
- **Landing page (decision 105):** maroon serif headings, the hero's
  second line in script, gold accents, solid feature icons and a richer
  closing banner.
- Tested: typecheck, lint, format, unit tests and the dashboard, gallery,
  website and landing end-to-end tests.
- **Next:** guest-link and QR uploads.

### 2026-12-16: Event album covers (Done)

- **Built (decision 94):** every event album in the gallery has a cover: the
  owner's floral frame or the event's own photo (no names on covers). Admins and Managers add or change it in
  **Add event**, **Edit details** or on the album page, and can go back to
  the frame. The event page shows the cover. Album cards are smaller (3
  across on a phone).
- New API: `POST /events/{id}/cover/uploads`, `PUT` and `DELETE
/events/{id}/cover`.
- Tested: unit tests for reserving, setting, replacing and removing a cover,
  other weddings, and storage being down; the gallery end-to-end test adds
  a cover while creating an event and changes one from the edit page, with
  real uploads to the preview bucket.
- **Next:** the wedding website in the same festive style.

### 2026-12-16: Gallery screens for organisers (Done)

- Storage part 1 merged in PR #48.
- **Built (decision 93):** `/gallery` (an album per event, covers and
  counts, Unsorted), `/gallery/{event}` (Guest and Professional tabs, photo
  grid with Load more, full-size viewer with Download and, for Admins,
  Delete), **Add photos** (shrunk in the browser to 2,000 px, uploaded
  straight to R2), `GET /photos` and `GET /photos/albums`. The menu's
  Gallery item and the dashboard card's link are live.
- Tested: unit tests for paging, filters, Unsorted and the photographer's
  limits; an end-to-end test on a 360 px phone that uploads real JPEGs to
  the preview bucket, views, downloads and deletes.
- **Next:** guest-link and QR uploads, then the photographer area.

### 2026-12-16: Storage and uploads, part 1 (Done)

- **R2 set up** (decision 92): private buckets `mmm-prod` and `mmm-preview`,
  CORS for each site, one bucket-only token per environment (preview in
  `.env.local`, production in Vercel).
- **Built:** `src/platform/storage.ts` (signed links with aws4fetch), the
  photos collection and its indexes, `POST /photos/uploads`,
  `POST /photos/complete`, `GET /photos/{id}/download`,
  `DELETE /photos/{id}`, the `PHOTO_PURGE` and `UPLOAD_CLEANUP` jobs, the
  wedding's `storageBytes`, and event deletes moving photos to Unsorted.
- Tested: unit tests for signing and the upload rules; an end-to-end test
  that uploads from a browser tab straight to the real preview bucket.
- **Next:** the gallery screens (upload, browse, download, delete), then
  guest-link and QR uploads.

### 2026-12-12: Email limit released; background jobs set up

- Email limit over any 24 hours (decision 91) merged in PR #45 and
  released in PR #46; production health check ok.
- `JOB_SECRET` added in Vercel (Production) and a cron-job.org job calls
  `POST /api/jobs/run` every 5 minutes with `X-Job-Secret` (decision 78);
  its run history should show 200.
- **Next:** `pnpm db:indexes --database mmm_prod`, then Phase 3 (Cloudflare
  R2 storage and uploads).

### 2026-12-10: Email limit over any 24 hours (Done, PR #45)

- Production email is set up: Gmail `wedhub.invites@gmail.com`, checked
  with a password-reset email.
- **Built (decision 91):** the 450-email limit now counts the last 24
  hours, as Gmail does, instead of resetting at midnight; queued emails
  wait and go out automatically.
- Tested: unit tests of the rolling count around midnight; the invitations
  sending tests.
- **Next:** background jobs (`JOB_SECRET` and cron-job.org) and database
  indexes in production, then Phase 3.

### 2026-12-10: WedHub live

- Released in PR #43. Production now lives at
  https://weddinghub-app.vercel.app (the old `make-my-marriage-app`
  address was removed in Vercel); `NEXT_PUBLIC_APP_URL` points at it.
- **Next:** production setup (email, indexes, jobs), then Phase 3,
  starting with storage and uploads (Cloudflare R2).

### 2026-12-09: WedHub name and logo (Done, PR #42)

- **Built (decision 89):** the app is called **WedHub** everywhere people
  see it (header, tab titles, emails, invitation and website footers,
  exports). Log in and sign up now show the form on the left and the
  WedHub logo with what the app does on the right; phones show the logo
  above the form. The landing page now explains the app below the hero:
  why WedHub, features, how it works, what guests see, questions and a
  footer (decision 90).
- Tested: looked at on a 1440 px screen and a 360 px phone with no
  sideways scrolling; the unit and browser tests touching names and the
  sign-in pages.
- **Next:** Phase 3, starting with storage and uploads (Cloudflare R2).

### 2026-12-07: Phase 2 complete

- Headcount exports merged in PR #39, the last Phase 2 feature: guests and
  import, invitations, the wedding website, RSVP and headcounts are all
  in `dev`.
- **Next:** release RSVP and headcounts to production (`dev` → `main`),
  then Phase 3, starting with storage and uploads.

### 2026-12-06: Headcount exports (Done, PR #39)

- **Built (decision 88):** each event's page has a **Headcount** card:
  people attending and from how many households, households not answered
  yet (and up to how many more people), households not attending, and
  **Download Excel** / **Download PDF** for the caterer and the venue.
  The files list attending households A–Z with their side and people and
  a total, with no phone numbers or emails. Admins and Managers only. The
  dashboard's RSVP summary links each event to its headcount.
- Adds `pdf-lib` for the PDF.
- Tested: unit and database tests (the counts, other events and weddings
  kept out, the Excel rows, PDF pages, file names, letters the PDF can't
  show); a browser test of an Admin on a 360 px phone downloading both
  files, a Manager allowed, signed-out refused, the dashboard link.
- Also marks RSVP Done (PR #38) in this table.
- **Next:** with this merged, Phase 2 is complete; then release to
  production.

### 2026-12-05: RSVP (Done, PR #38)

- **Built (decision 87):** each household answers per event on its
  invitation page, Attending or Not attending and how many (up to the
  people invited), and can change it until the RSVP cutoff an Admin sets
  in Wedding settings; then the answers are read-only. Every change
  notifies the Admins and is logged as the household. The dashboard's
  RSVP summary card shows households replied and waiting, and people
  attending per event. Organisers' previews can't answer.
- Tested: unit and database tests (rules, cutoff in India time, events
  kept, notices and Activity only on a change, the summary); a browser
  test of a household answering and changing on a 360 px phone, the
  Admin's view, the dashboard, too many people and the cutoff; looked at
  on a phone.
- Also marks the wedding website Done (PR #36) in this table.
- **Next:** headcount exports, the last Phase 2 feature.

### 2026-12-05: Wedding website (Done, PR #36)

- **W2, the screens, is built (decision 86):** the **Website** page in
  the menu (Publish or Unpublish, show event names and dates, copy the
  link, share it on WhatsApp, preview, and what visitors see; Managers
  can only see and share), the dashboard's Wedding website card with
  the status and link, and the description on each household's
  invitation page.
- Tested: a browser test on a 360 px phone of publishing, the events
  switch, a Manager's limits and the invitation page; looked at on phone
  and desktop.
- **W1, the public page and API (decision 85):** `/w/<web
address>` shows the couple, tagline, date and city, the description
  and, if an Admin chooses, each event's name and date, never venues or
  times. Until published it says "coming soon"; the wedding's organisers
  see a preview. Admins publish, unpublish and choose whether events are
  listed through `PATCH /wedding/website`. Not indexed; 30 visits a
  minute per IP.
- Tested: unit and database tests (coming soon, preview, events only
  when chosen, nothing private, Activity); a browser test of every state
  on a 360 px phone; looked at on phone and desktop.
- W1 and W2 merged together in PR #36, with Invitations marked done.
- Released to production in PR #37 (5 December 2026).

### 2026-12-04: Invitations (Done, PRs #33, #34, #35)

- **I3, the screens, is built (decision 84):** each household's page
  shows how and when it was sent, with Email the invitation, Share on
  WhatsApp and, once invited, Remind by email or WhatsApp; Admins email
  invitations or reminders to the households selected on the guest list;
  the **Invitations** page (now in the menu) shows counts, lets Admins
  email everyone not sent yet or remind everyone who hasn't answered
  (by side or event, with a confirm), shows the email queue, and lists
  households without email to share on WhatsApp one tap at a time; the
  dashboard's Invitations card shows real counts; an event's page shares
  its details on WhatsApp.
- Tested: a browser test on a 360 px phone of every screen (WhatsApp
  answered locally, email off), the Manager's limits, and the event
  share; looked at on phone and desktop.
- I1 merged in PR #33, I2 in PR #34, I3 in PR #35.
- **I2, sending (decision 83):** email one household's
  invitation or a reminder (Admins and Managers); a WhatsApp link with
  the invitation or reminder typed in, which marks the household Sent;
  Admins bulk-email invitations or reminders to chosen households or a
  filter, counting those without email; the email queue (queued, sent
  today, failed, whether email is set up). Reminders only to invited,
  pending households, once in 3 days even if two organisers press
  Remind together. Uses the existing queue and daily limit.
- Tested: unit and database tests of the words, WhatsApp links, Sent
  status, double presses, reminder rules and bulk counts; a browser test
  of the API's roles, statuses and activity.
- **I1, the invitation page (decision 82):** each household's
  link (`/i/<token>`) opens, with no login, a page in the Stitch design:
  "Dear Sharma family", the couple, date and city, seats reserved, and
  only their events with time, muhurtham, venue, Directions, dress code
  and instructions. The first open marks the household **Link opened**;
  organisers opening it see a preview and aren't counted. No contact
  details on the page; not indexed; 30 visits a minute per IP.
- Tested: unit and database tests (only invited events, nothing private,
  first open once, previews not counted); browser tests of the page on a
  360 px phone, a replaced link, and the public API's privacy and rate
  limit; looked at on phone and desktop.
- **Next:** release to production; then the wedding website, then RSVP.

### 2026-12-03: Guests (Done, PRs #28, #29, #30)

- **G1, the data and API, is built:** households with phone (checked for
  duplicates), email, side, how many are invited and which events; search
  by name or phone; filters by side, event, RSVP, invitation status and
  "no email"; adding or removing many households from an event; stats by
  side and per event; a new invitation link (Admins). Deleting an event
  takes it off households' invitations.
- G1 merged in PR #28, G2 in PR #29, G3 in PR #30.
- **G3, import and export (decision 81):** Admins import an
  Excel or CSV file (up to 2 MB and 3,000 households): a check shows the
  rows ready to add, phones already on the list (skip or update them) and
  rows needing a fix with reasons, before anything is saved. **Download
  Excel** (Admins and Managers) gives the filtered list with each event's
  answers, in columns that import back. Uses ExcelJS.
- Tested: unit and database tests of the row checks, CSV and Excel
  reading, the size guards, saving, skipping, updating and the export; a
  browser test of the import on a 360 px phone, the download and a
  Manager's limits.
- **G2, the screens:** the guest list with totals, search and
  filters, select households and invite them to an event (or take them
  off); add and edit a household (the wedding-day event ticked for a new
  one); the household page with its events, answers and invitation link
  (Copy; a new link and delete for Admins). Guests is on in the menu; the
  dashboard's Guests tile and "Add guests" step count households.
- Tested: browser tests of the API and of the screens on a 360 px phone;
  looked at on desktop and phone.
- **Released** to production in PR #32 (4 December 2026). Run
  `pnpm db:indexes --database mmm_prod` for the guests indexes if not
  done yet.
- **QA** (`tests/e2e/guests-qa.spec.ts`, branch `qa/guests`): five more
  browser tests: another wedding's households, events and phones;
  bad input named by field; paging past 50 and odd filters in the
  address; what a Manager can and can't do on a phone, new links and
  deleted events; importing an Excel file with Hindi, Telugu, emoji and
  formula-like names, re-importing it, and the size, row and encoding
  limits. No bugs found.
- Decisions 80 and 81.

### 2026-12-02: Dashboard matches the new Stitch design (Done, PR #25)

- **Shell:** icons in the menu, a user card with your role, a top-bar
  subtitle (wedding and date), a **+ New** menu (event, task, expense,
  vendor, as your role allows) and an account avatar.
- **Cards:** countdown with "X of Y tasks completed" and status chips;
  totals tiles with icons, "Next: Haldi", vendors "booked · enquiring" and
  the pending badge; My tasks tabs (All / Overdue / This week); **Live now**
  on an event that is under way; recent activity full width.
- **RSVP summary, Invitations, Gallery and Wedding website** now hold their
  place and say which phase brings them (no made-up numbers).
- Left out until their features exist: the livestream banner, search and
  the storage meter.
- Tested: unit and database tests for the tab counts, live events and the
  vendor split; the dashboard browser tests; looked at 1440 px and 360 px.
- Decision 79.

### 2026-12-02: Notifications and jobs runner (Done, PR #25)

- **The bell** in the top bar works: an unread count, the latest notices,
  tap to open, Mark all as read; it checks every 60 seconds.
- **Notices:** a task assigned to you (with who, the event and the due
  date), a family member joined (to Admins), an email that kept failing
  (to Admins). Never for assigning yourself.
- **Task-assigned emails** go through the new job queue and are sent
  straight away; failed ones retry (1, 5, 30 minutes, up to 5 times) with a
  daily limit of 450 emails.
- **Job runner** `POST /api/jobs/run` with `JOB_SECRET`; a scheduler should
  call it every 5 minutes (setup steps in decision 78).
- Tested: queue (duplicates, backoff, failing for good, waiting for
  tomorrow, crashed runs, the daily limit), notices and emails with real
  accounts, privacy between people, a browser test of the bell and the
  runner; checked at 360 px and on desktop. Testing found two queue bugs,
  fixed. 223 unit and database tests pass.
- Merged into `dev` with the dashboard redesign in PR #25 (2026-12-02).
- **QA after release (2026-12-02):** five more browser tests (API rules,
  who gets a notice and when, privacy between weddings, paging, the bell on
  a 360 px phone) all pass; live checks without a login pass. Found and
  fixed: `GET /api/jobs/run` answered 405, showing the runner exists; every
  method but a correct `POST` now answers 404.
- **Waiting for:** the release to `main`; then
  `pnpm db:indexes --database mmm_prod` (notifications, jobs, counters),
  `JOB_SECRET` in Vercel, and the cron job.
- Decision 78.

### 2026-11-18: Activity log (Done, PR #23)

- **Activity** in the sidebar: every change to events, tasks, expenses,
  vendors, members and the wedding, as a sentence with who did it ("Priya
  completed 'Order return gifts'"), newest first and grouped by day, with
  filters by person, area and date. Rows open what changed.
- The dashboard's **Recent activity** shows the last 10: every Phase 1
  dashboard card is now real; only the Guests tile waits for Phase 2.
- No email addresses or private values in the log; recording never breaks
  the change itself.
- Tested: helpers, filters, paging, privacy, each module's sentences, other
  weddings and a failed write (unit and database tests); a browser test
  with Admin and Manager; QA (a script in names, other weddings, phone
  width). QA found a plain-data bug and several long-name overflows on
  phones; fixed, and a new browser test opens eleven pages at 360 px with
  the longest names.
- Released with the clearer checklist in PR #24. Run `pnpm db:indexes
--database mmm_prod` for the `activityLog` indexes if not done yet.
- Decision 77.

### 2026-11-18: Clearer "Get started" checklist (Done, PR #22)

- The owner read the crossed-out "Add events" and "Add tasks" as
  cancelled. Finished steps now keep a green tick and normal text, say what
  was added ("1 event added", "2 tasks added") and link to it with
  **View**. Checked at 360 px and on desktop; a unit test covers the notes
  and links.
- Decision 76.

### 2026-11-18: Vendors (Done, PR #20)

- **Vendors** in the sidebar: save vendors (service, phone, booking status,
  quote, agreed cost, notes, wedding-day contact), grouped by service with
  filters; each vendor's page shows paid vs agreed from its expenses and
  **Record payment**. **Wedding-day contacts** has a page with Call
  buttons. **Find nearby** opens Google Maps for a service near an event's
  venue, on the Vendors page and each event's page.
- Expenses take a vendor (picker, filter, rows, pages); the dashboard's
  **Vendors** tile, **Wedding-day contacts** card and pending payments'
  vendor names are now real.
- Deleting a vendor keeps its payments as expenses. Documents wait for file
  storage.
- Tested: phone parsing, Maps links, schema, permission and database tests
  (filters, paid vs agreed, the contact-needs-phone rule, other weddings,
  delete); a browser test of key flow F4 end to end; a QA pass (bad and
  boundary input, other weddings, CSRF, a script in names, phone width).
  QA found long service and venue names widening three pages; fixed.
  204 unit and database tests and 22 end-to-end tests pass; the audit is
  clean. End-to-end tests now retry once locally, as in CI (decision 75).
- Released with the real dashboard and Expenses in PR #21;
  `pnpm db:indexes` on `mmm_prod` added the `expenses` and `vendors`
  indexes.
- Decision 75.

### 2026-11-17: Expenses (Done, PR #19)

- **Expenses** in the sidebar: record what's spent or still due (amount in
  rupees, date, event, optional task, category, description, paid by, Paid
  or Pending with a due date), totals (spent, pending, per event, per
  category), filters and sorts, Mark as paid in one tap, edit and delete.
  Each event's page lists its expenses.
- The dashboard's **Spent** tile and **Pending payments** card are now
  real; payment rows open the expense.
- An event with a Pending payment can't be deleted; Paid ones move under
  "No event". Deleting a task keeps its expenses.
- The vendor link comes with Vendors (next); receipts with file storage.
- Tested: rupee parsing, schema, permission and database tests (filters,
  sorts, paging, totals, the due-date rule, other weddings, event and task
  deletes); a browser test as Admin and Manager including the dashboard; a
  QA pass (bad and boundary amounts up to ₹10 crore, February 30, other
  weddings, CSRF, injected fields, phone width). QA found two bugs, fixed:
  big totals widened the event page on phones (card notes now wrap), and
  overdue payments read "Overdue · Overdue".
- Released in PR #21.
- Decision 74.

### 2026-11-17: Dashboard on real data (Done, PR #18)

- The live dashboard showed sample data (made-up tasks, events and
  payments) for the owner's real wedding. At the owner's suggestion it now
  shows real data: the countdown, task progress, My tasks (overdue first),
  the next 3 events, and the members and events totals. Cards whose
  feature isn't built yet say what they come with instead of a zero.
- My tasks and upcoming events rows open the task or event. "Get started"
  offers each step to whoever can do it and hides once those are done.
- `GET /api/v1/dashboard` (Admin, Manager) returns the same data, with
  `null` for unbuilt parts. The sample data and `?sample=` are gone from the
  app; the sample is now a test fixture.
- Order from here: Expenses, Vendors, the activity log, then notifications
  and the jobs runner, each switching on its card.
- Tested: schema tests, database tests of the real dashboard (counts,
  overdue order, events under way and over, a Manager's view), checklist
  tests, and browser tests (unbuilt cards, a new wedding filling in, rows
  opening their pages, the API). Checked at 360 px and on desktop. QA:
  other weddings see none of it, a Manager gets no storage figure, signed
  out is refused, `?sample=` is ignored, a script in names stays text, and
  a Manager's checklist offers only "Add tasks". 185 unit and database
  tests and 20 end-to-end tests pass; the audit is clean.
- Decision 73.

### 2026-11-17: Next.js security upgrade (Done, PR #16)

- `pnpm audit --prod` found one moderate advisory in Next.js 16.4.3
  (GHSA-mfr8-8qww-v76h, information disclosure through `'use cache'` with
  `unstable_cache()`), fixed in 16.4.5. The app uses neither, so it wasn't
  exposed; upgraded anyway.
- `next` and `eslint-config-next` pinned to 16.4.5 (two weeks old; 16.4.6
  is too new). The audit is clean, and `next dev` no longer stops at the
  upgrade notice.
- 192 unit and database tests, 20 end-to-end tests and a production build
  pass.
- Decision 72.

### 2026-11-17: Tasks (Done, PR #14)

- **Tasks** in the sidebar: All tasks, My tasks and Overdue, with filters
  (status, priority, assignee, event, title search, sort). Admins and
  Managers add tasks (title, event or general, assignee, due date,
  priority, notes), move them To Do → In Progress → Completed in one tap,
  edit and delete them. Overdue shows in red. Each event's page lists its
  tasks and adds tasks to it.
- Removing a member unassigns their tasks; deleting an event is blocked
  while one of its tasks is In Progress, otherwise its tasks become general
  tasks (one transaction each).
- API: `GET`/`POST /tasks`, `GET`/`PATCH`/`DELETE /tasks/{id}`,
  `GET /tasks/assignees`. Indexes added to `pnpm db:indexes`.
- Notifying the assignee comes with notifications and the jobs runner (next).
- Tested: schema, permission and database tests (filters, sorts, cursor
  paging, overdue, statuses, other weddings, member removal, event delete);
  a browser test as Admin and Manager; a QA pass (bad and boundary input,
  other weddings, CSRF, injected fields, tampered cursors, 126 tasks paged
  with no gaps, a script in the title, long titles at 360 px, keyboard).
  A long event name in the new "No tasks for …" message widened the event
  page on phones; empty-state titles now wrap. 192 unit and database tests
  and 20 end-to-end tests pass (three full runs in a row).
- Owner's check on the local app: "Add task" showed "Something went
  wrong." on `localhost:3000`. The same task saved on a fresh second dev
  server (`localhost:3200`, same dev database): `POST /api/v1/tasks` 201,
  then two status changes 200. The code was fine; the dev server on port
  3000 had run for days across many branch switches and was stale. Restart
  it (Ctrl + C, then `pnpm dev`).
- The dev server on port 3000 was restarted (the second server on 3200
  stopped). `next dev` stopped once at its upgrade notice before starting;
  starting it again worked.
- Second QA run on the test server after the restart: about 40 API checks
  (bad and boundary input, February 30, other weddings, CSRF, signed out,
  injected fields, tampered cursors, the assignee list showing only id,
  name and relation, literal search, two Admins at once, 126 tasks in 3
  pages with no gaps) and the pages (360 px and desktop, a script in the
  title, adding "Book a Mehendi artist" through the form as the owner did,
  filters, keyboard, 404s, no browser errors). All passed, with the 13 task
  unit tests and the Tasks browser test.
- Released to `main` (PR #15); `pnpm db:indexes` on `mmm_prod` added the
  three `tasks` indexes.
- Decision 71.

### 2026-11-17: Events (Done, PR #12)

- **Events** in the sidebar: the schedule grouped by day, earliest first,
  in India time. Admins add events (name, start and end, which may be the
  next day, muhurtham, venue and address, map link, dress code,
  instructions for guests, livestream link) and delete them after a check
  that lists what changes. Admins and Managers edit details; only Admins set
  the livestream link. Without a map link, the event links to a Google Maps
  search for the venue.
- API: `GET`/`POST /events`, `GET`/`PATCH`/`DELETE /events/{id}`,
  `GET /events/{id}/delete-check`. Indexes added to `pnpm db:indexes`.
- The QR code, WhatsApp share, cover image, the event page's counts and
  activity entries arrive with Gallery, Invitations, photo storage and the
  features that own them; the dashboard's upcoming events stay on sample
  data until "Dashboard on the real wedding".
- Tested: schema, permission and database tests for creating, listing,
  editing, clearing, the time rules, other weddings and deleting; a browser
  test as Admin and Manager; checked at 360 px and on desktop.
- QA pass: about 50 extra checks (bad and boundary input, February 30,
  `javascript:` and fake YouTube links, injected fields, other weddings,
  roles, CSRF, signed out, two Admins at once, a script in the name,
  keyboard use, 404s, the Manager's view). It found one bug, fixed: an
  80-character name with no spaces widened the page (865 px on a phone);
  long text now wraps, and a browser test checks it. 179 unit and database
  tests and 19 end-to-end tests pass.
- Released to `main` (PR #13); `pnpm db:indexes` run on `mmm_prod` added the
  `events` indexes. The owner added Haldi on the live site.
- Decision 70.

### 2026-11-17: Emailed links never use localhost on Vercel (Done, PR #10)

- An invite email reached the owner with a `localhost:3000` link. On Vercel
  the app now ignores a localhost (or missing) `NEXT_PUBLIC_APP_URL` and uses
  the deployment's own address; a trailing slash is dropped too. Unit tests
  cover Production, Preview, a custom domain and local use.
- Reminder: send family invites from the live site; invites sent from
  `localhost:3000` go to the development database with localhost links.
- Released to `main` (PR #11). Checked by the owner on the live site: a new
  invite's link uses the live address.
- Decision 69.

### 2026-11-16: Database indexes in production (Done, PR #9)

- Found while starting Events: production runs with `autoIndex` off and the
  setup script Database Design names didn't exist, so the live database had
  no unique or TTL indexes. Everyday use was still protected by the code's
  own checks; two requests at the same instant could have made a duplicate,
  and expired sessions and tokens weren't being deleted.
- Added `pnpm db:indexes --database <name>`, built from each module's
  `model.ts`. Tried on a test database in production mode: it built exactly
  Database Design's indexes. A database test checks them; 161 unit and
  database tests and 17 end-to-end tests pass.
- Run on `mmm_prod` by the owner: all 7 collections got Database Design's
  indexes, with no duplicate-key errors, so no duplicates had slipped in.
  Released to `main` in PR #11.
- Decision 68.

### 2026-11-16: Deployment to Vercel (Done, PR #8)

- **Live at https://make-my-marriage-app.vercel.app**, on Vercel's free
  Hobby plan, functions in Mumbai (`bom1`), database `mmm_prod` on Atlas.
- `main` is the Production branch (created from `dev`). Features still
  merge into `dev`; a PR from `dev` into `main` releases.
- Variables set: `MONGODB_URI`, `NEXT_PUBLIC_APP_URL` and the Gmail ones.
  `SESSION_SECRET` and `JOB_SECRET` aren't used by any code yet, so they
  wait for the job runner.
- First deploy couldn't reach the database (`db: down`) until Atlas Network
  Access allowed `0.0.0.0/0`.
- Automated QA on the live site, creating no accounts and sending no email:
  HTTPS redirect and HSTS, signed-out refusals, the CSRF header, sign-up
  validation, wrong password, protected pages, 404 and bad invite links,
  360 px, no browser errors. All passed.
- Checked by the owner on the live site: sign up, the verification email
  (link on the live address), Create wedding, Wedding details, and inviting
  a member who joined.
- **Follow-ups:** a production-only Atlas user (the first deploy reuses the
  development one, on the separate `mmm_prod` database); an uptime monitor
  on `/api/health`; a fake password-reset link could say it's invalid
  before the form is filled in.
- Decision 67.

### 2026-11-16: Wedding settings (Done, PR #7)

- **Settings → Wedding details** (Admin only): change the couple's names,
  wedding name, date, city, website address, tagline and description. Only
  the changed fields are saved; a taken address offers free ones; a new date
  can't be in the past. The sidebar's name and monogram follow at once.
- `GET /api/v1/wedding` (Admins, Managers, photographer) and
  `PATCH /api/v1/wedding` (Admins).
- The RSVP cutoff, upload cap and cover image wait for RSVP, the gallery and
  photo storage.
- Create wedding and Wedding details now share the website address field
  and its "is it free" check.
- Tested: schema and database tests for saving, past dates, addresses and
  roles; an end-to-end test on its own wedding (Admin edits in the browser, a
  Manager can read but not change, CSRF, taken address). Checked at 360 px
  and on desktop. New browser tests also cover the website address (taken,
  suggested, free, saved) and Undo on Wedding details, and the Create
  wedding form, whose address field is now shared.
- A QA pass found that an impossible date such as 30 February was accepted
  (JavaScript rolls it over to 1 March); dates must now read back unchanged,
  for Create wedding too. It also checked limits, bad input, a script in the
  name, two Admins saving at once, two weddings taking one address, keyboard
  use and 360 px. All 160 unit and database tests and 17 end-to-end tests
  pass.
- Checked by the owner in the browser on the test server (port 3100).
- Small follow-ups: the Settings cards' links are all named "Open" for
  screen readers; one end-to-end run of Create wedding failed once and
  passed in the next 7 runs.
- Decision 66.

### 2026-11-15: Email through Gmail or Resend (Done, PR #6)

- Verification, password-reset and invite emails are sent through a free
  Gmail account with an app password (`GMAIL_USER`, `GMAIL_APP_PASSWORD`,
  sender name `EMAIL_FROM_NAME`), or through Resend if Gmail isn't set up. No
  domain is bought. Development still prints emails in the terminal. A failed
  email is logged and never undoes the action.
- Resend without a domain refused an invite to another address (it only
  reaches the Resend account's own email), which is why Gmail is used.
- Tested by hand with real inboxes: password reset, member invite, resend
  invite and joining through the new link all work. Email links use
  `NEXT_PUBLIC_APP_URL`, so it must match the port the app runs on.
- End-to-end tests now start their own server on port 3100 instead of
  reusing `pnpm dev` on 3000, which has the real database and email
  (decision 65).
- Tests never send real email. All 151 unit and database tests and 15
  end-to-end tests pass.
- **Not yet:** the email queue in the `jobs` collection (Database Design);
  needed for bulk guest invitations in Phase 2.
- Decisions 64–65.

### 2026-11-13: Members and invites (Done, PR #5)

- **Settings → Wedding members** (Admin only): invite family by email as Admin
  or Manager with a relation ("Bride's mother").
  - **Pending invitations:** listed with role, relation, Pending or Expired,
    the link's expiry and who sent it.
  - **Revoke an invitation:** Cancel invite stops the link at once (no
    confirm step, since it can be sent again). Resend gives a new link for 7
    more days and stops the old one.
  - **Change roles:** Make Admin or Make Manager; the member is logged out
    so the new role applies.
  - **Remove a member, or Leave the wedding,** each with a confirm step
    ("Remove Meena?", "Leave this wedding?").
- **Invite link** `/invite/<token>`: shows who invited whom to which wedding;
  sign up with the invited email (locked) or log in, then join. Joining
  confirms the email. Wrong account, used, expired and cancelled links each
  get their own message.
- Rules from the PRD: one wedding per person, at least one Admin always,
  role changes and removals log the member out at once, links work once for
  7 days. Managers can't see Settings or the members API.
- Tested: 12 database tests against Atlas (including two Admins demoting or
  removing each other at the same instant), 5 permanent end-to-end tests
  (`tests/e2e/members.spec.ts`), and 28 checks in Edge on desktop and phone
  (invite, join, Manager limits, role change, remove, Leave, expired, wrong
  account, already in a wedding, cancelled). On 2026-11-15, with real email:
  invite, resend, join, and remove checked again by the owner.
- Matched to two new Stitch designs generated for these pages (decision 62).
- Auth review fixes: **Your account** page (change name or password) and the
  verification link now logs you in, as PRD F1 says (decision 63).
- Decisions 61–63.

### 2026-11-11: Landing page knows who's signed in (Done, PR #4)

- A signed-in visitor sees their name and **Go to dashboard** (or **Continue
  setup** before verifying or creating a wedding) instead of Log in and Sign
  up, in the header and the hero. Public pages still load when the database
  can't be reached.
- Code review fixes: the browser's session cookie now slides with use
  (it expired 30 days after logging in, decision 60); the header button hides
  on the page it would open; unexpected session errors are logged; an
  end-to-end test covers the landing page logged out and logged in.
- Decisions 59–60.

### 2026-11-06: The app is protected (Done, PR #3)

- Logged-out visitors are sent to log in and brought back afterwards;
  unverified users go to verify, users without a wedding to Create wedding.
- Log out in the sidebar and mobile menu, beside the user's name.
- Manual test in Edge of every auth flow (sign up, verify, log in, lockout,
  rate limit, forgot and reset, create wedding, log out): all pass. One bug
  found and fixed on the way (an old address error hid "This address is free").
- End-to-end tests log in with a seeded account in their own database.
- **Known:** the dashboard's cards, including the countdown, still show the
  sample wedding.
- Decision 58.

### 2026-11-06: Forgot and reset password (Done, PR #3)

- "Forgot password?" on log in opens `/forgot`; the emailed link
  `/reset?token=…` sets a new password, logs out every other device and
  logs in. Links work once, for an hour, and only the newest counts.
- Emails print in the server terminal until Resend is set up.
- Decision 57.

### 2026-11-06: Create wedding (Done, PR #3)

- `/wedding/new`: the PRD's setup fields (bride, groom, wedding name, date,
  city, website address, tagline, description); the address is checked while
  typing, with suggestions when taken. The cover image waits for photo
  storage.
- `POST /api/v1/wedding` creates the wedding and the Admin membership in one
  transaction; `GET /api/v1/wedding/slug-available` checks an address.
- Log-in now remembers the user's wedding; the sidebar shows its name and
  monogram.
- **Still open:** the dashboard isn't protected yet and still shows sample
  data.
- Decision 56.

### 2026-11-05: Accounts API (Done, PR #3)

- `src/modules/auth`: users, sessions and authTokens models; sign-up,
  log-in, log-out and current-user logic. Passwords use bcrypt (cost 12);
  sessions are 32 random bytes stored as a SHA-256 hash, 30 days, sliding at
  most once a day; 5 wrong passwords lock the account for 15 minutes.
- Routes: `POST /api/v1/auth/signup`, `/login`, `/logout` and
  `GET /api/v1/auth/me`, with the `mmm_session` cookie, the CSRF header and
  per-IP rate limits.
- Sign-up "sends" the verification email by printing it in the server
  terminal (decision 51).
- **Email verification:** `/verify` asks a signed-in user to check their inbox
  (with "Resend email", at most 3 an hour, and "Log out"); the emailed link
  `/verify?token=…` confirms the email once, within 24 hours. Routes
  `POST /api/v1/auth/verify` and `/verify/resend`.
- **Connected to MongoDB Atlas** (free cluster MMM, Mumbai). All 19 database
  tests pass against it; sign-up and log-in work in the browser.
- Decisions 51–53.
- Also on this branch: the Make My Marriage logo (linked rings with shine lines, decision 54) and a drawn mandap illustration with "what's waiting" information on log in and sign up (decision 55).

### 2026-11-05: Permission checks and rate limits (Done, PR #3)

- `src/platform/rbac.ts`: `authorize(session, policy, action)` applies API
  Design's caller rules in order: 401 UNAUTHENTICATED, 403
  EMAIL_NOT_VERIFIED, 403 NO_WEDDING, 403 FORBIDDEN. It returns the
  `{ userId, weddingId, role }` context that services filter by.
- `src/platform/rate-limit.ts`: per-IP limits counted in the `rateLimits`
  collection, one atomic update per request; `AUTH_RATE_LIMIT` is 10 per 15
  minutes. Errors answer 429 RATE_LIMITED with a `Retry-After` header (also
  used later for 423 ACCOUNT_LOCKED).
- **Not yet tested against a real database:** the MongoDB counter runs once
  `MONGODB_URI` is set, with the accounts work.
- Decision 50.

### 2026-11-05: Landing page, sign up and log in (Done, PR #2)

- **Landing page `/`:** the Make My Marriage header (Features, How it works,
  For guests, Log in, Sign up), the hero ("From Haldi to Reception, nothing
  slips through."), an example-wedding dashboard picture and the ceremony
  strip. Built from the Stitch designs.
- **Sign up `/signup` and log in `/login`:** styled like the landing page,
  with the intro on the left and the form on the right. They check fields
  as API Design specifies, and show every error message from the PRD and API
  Design.
- **Not working yet:** submitting shows "Accounts aren't switched on yet."
  until the auth API exists.
- Make My Marriage is the product and "KaLi's era" is one wedding (decision
  48).
- Decisions 47–49.

### 2026-11-04: Dashboard on sample data (Done, PR #1)

- `/dashboard` with every card from the PRD:
  - countdown and task progress, and my tasks;
  - upcoming events, totals, and pending payments;
  - wedding-day contacts and recent activity;
  - the new-wedding checklist.
- Loading and error states, plus empty states (`?sample=empty`).
- Shared UI pieces: card, stat, progress bar, badge and empty state.
- Rupee and Asia/Kolkata date helpers in `src/lib/format.ts`.
- **Runs on sample data** (`src/modules/dashboard/sample.ts`). It shows real
  wedding data once accounts and weddings exist.
- Decisions 37–46.

### 2026-11-03: Foundation scaffold (Done)

- Next.js 16 App Router, TypeScript, Tailwind design tokens, MongoDB
  (Mongoose) connection, Zod, Vitest and Playwright.
- Folder layout from System Design: `(auth)`, `(app)`, `w/[slug]`,
  `i/[token]`, `u/[eventToken]`, `photographer`, `api/v1` and
  `api/jobs/run`.
- `{ data }` / `{ error }` response helpers and `AppError`.
- An ESLint rule that modules import each other only through
  `@/modules/<name>`.
- The health check returns 503 when the database is down.
- GitHub Actions CI (`.github/workflows/ci.yml`).
- `AGENTS.md` project rules.
- Stitch designs saved in `docs/stitch/`.
- **Still missing from System Design's foundation step:** Vercel Preview
  and Production environments, which haven't been checked yet.

## Up next

1. **Guest uploads** (PRD F7): U1 event QR codes (in progress), U2 the
   guest's personal link (view, upload, download, delete own), U3 the
   Admins' hourly summary; then run `db:indexes` on production for the new
   photos index. Then the photographer area.
2. **Production housekeeping:** a production-only Atlas user, and an
   uptime monitor on `/api/health` (decision 67).
3. **Publish the website** from the Website page when ready (production
   email is set up: Gmail `wedhub.invites@gmail.com`).
4. **Phase 3, later:** livestream, final exports, load test.

## Roadmap

From System Design, "Build order". Each item gets a summary row once work on
it starts.

| Phase                         | Features                                                                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foundation (Nov 2026)         | Scaffold ✔, rbac and rate limits ✔, Production on Vercel ✔ (Preview copies per PR)                                                                         |
| Phase 1 (Dec 2026 – Apr 2027) | Auth ✔ → wedding and members ✔ → events ✔ → tasks ✔ → notifications and jobs runner ✔ → expenses ✔ → vendors ✔ → activity log ✔ → dashboard on real data ✔ |
| Phase 2 (May – Sep 2027)      | Guests and CSV import ✔ → invitations ✔ → public and personal website ✔ → RSVP ✔ → headcount exports ✔                                                     |
| Phase 3 (Oct – Dec 2027)      | Storage and uploads ✔ → gallery (organisers ✔) and QR codes → photographer area → livestream → final exports → load test                                   |
| Jan 2028                      | Freeze on 1 Jan; fixes only until the wedding on 28 Jan                                                                                                    |

The dashboard UI and the landing page were built ahead of this order, at the
owner's request, so the family could see the look early.
The dashboard switched to real data after Tasks (decision 73); from there
the order was expenses → vendors → activity log, each switching on its
dashboard card. Notifications and the jobs runner came last; Phase 1 was
released on 2 December 2026 (PR #26), months ahead of plan.

## Temporary until a later feature

| What                                                                       | Goes away with                                         |
| -------------------------------------------------------------------------- | ------------------------------------------------------ |
| Verification, reset and invite emails skip the job queue                   | A later change (decision 78)                           |
| Receipts, vendor documents and the wedding's cover image can't be uploaded | File storage (R2, Phase 3)                             |
| Wedding-day contacts list only vendors                                     | Phone numbers on accounts (not in Database Design yet) |
| The event QR code and livestream banner                                    | Gallery and Website                                    |

## Housekeeping

- **Production indexes:** done. `pnpm db:indexes --database mmm_prod`
  (decision 68) builds every collection's indexes; run it after each release
  that adds a collection or index.
- **Next.js security notice:** resolved by upgrading to 16.4.5 (decision
  72). Run `pnpm audit --prod` when checking a release.
- **Local dev server:** after switching branches or many hours of running,
  restart `pnpm dev` if pages or saves fail with "Something went wrong."
  for no clear reason (seen on 2026-11-17). If `pnpm typecheck` fails inside
  `.next/dev/types/`, that generated folder was corrupted while being
  rewritten; delete it and the dev server rebuilds it.
- **CI test database:** add `MONGODB_TEST_URI` as a GitHub secret so CI runs
  the database and logged-in end-to-end tests.
- **Production database user:** the live site still uses the development
  Atlas user (on its own `mmm_prod` database); create a production-only user
  and update `MONGODB_URI` in Vercel (decision 67).
- **Uptime monitor:** a free monitor (e.g. UptimeRobot) on
  `https://make-my-marriage-app.vercel.app/api/health`, alerting after two
  failures in a row (decision 23).
- **Small improvement:** a fake or used password-reset link shows the form
  and fails only on saving; it could say the link isn't valid straight away
  (found in the deployment QA).
- **End-to-end tests** retry once, locally as in CI; Playwright marks any test
  that needed it as flaky (decision 75).

- **Rotate the Stitch API key.** It was shared in a chat. The key lives only
  in the user-level Claude settings and must never be committed.
- **Resend key:** the Gmail app password and the Resend key were rotated on
  2026-11-15 after being shared in a chat. The new Resend key has Full
  access; swap it for a Sending access key, or clear `RESEND_API_KEY`,
  since Gmail does the sending.
- **Old branches:** `feature/foundation-platform`, `feature/dashboard`,
  `feature/landing`, `feature/auth-api`, `feature/landing-session`,
  `feature/members`, `feature/email`, `feature/wedding-settings`,
  `feature/deploy`, `docs/deployment-done`, `fix/db-indexes`, `fix/app-url`,
  `feature/events`, `feature/tasks`, `fix/next-security`,
  `feature/dashboard-real`, `feature/expenses`, `feature/vendors`,
  `fix/getting-started` and `feature/activity-log` are fully merged into `dev` and can be deleted on
  GitHub.
