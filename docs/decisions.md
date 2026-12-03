# Decisions

Decisions not covered by the project docs (`PRD_v1.md`, `System Design v1.md`, `Database Design v1.md`, `API Design v1.md`, `design-system.md`), or that differ from them. Newest last. Add an entry whenever you decide something the docs don't cover.

## Foundation scaffold (November 2026)

### Versions and tooling

1. **TypeScript 6.0.3, not 7.0.2.** `typescript-eslint`, which `eslint-config-next` uses, supports only TypeScript below 6.1.0. Upgrade when it supports 7.
2. **Node 24.22.1** (Maintenance LTS, supported until 30 April 2028, after the wedding). This is the version already installed for development. Node 26 became Active LTS on 28 October 2026; move to it after the wedding or when a dependency needs it.
3. **Other versions:** the latest stable at setup (Next.js 16.4.3, React 19.3.1, Tailwind CSS 4.3.3, ESLint 10.14.0, Vitest 5.0.5, Playwright 1.64.1, pnpm 12.16.1), pinned exactly. The lockfile is committed.
4. **pnpm build scripts:** only `unrs-resolver` (used by ESLint's import resolver) may run its install script, as approved in `pnpm-workspace.yaml`.
5. **`typecheck` runs `next typegen` before `tsc --noEmit`.** Without it, `tsc` fails on a clean checkout because `next-env.d.ts` and the route types don't exist yet. Next.js documents this pairing.
6. **Vitest resolves the `@/*` alias natively** (`resolve.tsconfigPaths`, Vite 8), so `vite-tsconfig-paths` isn't needed. `server-only` is replaced by an empty stub in unit tests.
7. **Files are written by hand, not with `create-next-app`,** so no template pages, images or colours come along.
8. **File naming:** React components in PascalCase (`Sidebar.tsx`). Every other file in kebab-case (`request-id.ts`, later `rate-limit.ts`, not System Design's `rateLimit.ts`).

### Architecture and boundaries

9. **Module import rule is stricter than "no model imports".** System Design says files in `modules/a` "may import only `modules/b/index.ts`". ESLint therefore blocks any import of a file inside another module (`model`, `service`, `schemas`, `policy`), from anywhere in the app. Only `@/modules/<name>` is allowed. A module may import its own files.
10. **The platform layer starts with** `env`, `public-env`, `errors`, `http`, `request-id` and `db`. System Design's `storage`, `jobs`, `email`, `rbac` and `rate-limit` will be added with the features that use them. `rbac` and rate limits open Feature 1 (auth), their first users.
11. **No UI component library yet.** System Design names shadcn/ui. It will be adopted with the first real forms (auth), with its colour variables pointed at our tokens. `components/ui/` stays empty until then.
12. **The `(public)` route group** holds the landing page at `/`, so it doesn't use the app shell. It doesn't change any URL.

### Configuration

13. **Two env files.** `platform/env.ts` holds the server-only secrets and imports `server-only`, so importing it from browser code fails the build. `platform/public-env.ts` holds only `NEXT_PUBLIC_APP_URL`, which browser code may read.
14. **Missing credentials never crash the app, in any environment.** A service with missing variables is "not configured". Code that needs it calls `requireService()`, which fails with `503 SERVICE_NOT_CONFIGURED`. Values that are set but malformed always throw. Variables are read on first use, so `next build` runs without secrets. When auth lands, `MONGODB_URI` and `SESSION_SECRET` become required in production.
15. **A partly configured service** (for example two of the four R2 variables) counts as not configured and logs a warning.
16. **`SESSION_SECRET` signs the professional-album cookie (`mmm_pro`).** Organiser sessions are random ids stored hashed in MongoDB (Database Design), so they aren't signed. "Session secret" here means System Design's "cookie signing key".
17. **`NEXT_PUBLIC_APP_URL`** defaults to `http://localhost:3000` outside production and must be set in production.
18. **Email provider: Resend** (Database Design names it). There are no variables yet for Sentry or the email sender address; they come with those features.

### API

19. **New error code `SERVICE_NOT_CONFIGURED` (503)**, for a feature whose service isn't configured. API Design has no code for this.
20. **The error envelope always includes `details`,** set to `null` when there are none, so the shape never changes.
21. **Every API response carries an `X-Request-Id` header** (`req_` + 24 hex characters). API Design puts `requestId` only in error bodies. The header makes any request traceable from the browser and in logs.
22. **`Content-Type: application/json; charset=utf-8`** is set explicitly on every API response, as API Design specifies.
23. **`GET /api/health` returns 503 only when MongoDB is configured but unreachable** (`data.db` is `down`), as API Design specifies, so an uptime monitor can alert on the status code alone. With `up` or `not_configured` it returns 200: a missing database is normal in development and CI (decision 14), not an outage. The body always has the same `data` shape, including on 503. Because of the cold-start effect in decision 25, a single 503 right after a deploy can be a false alarm; set monitors to alert after two consecutive failures. It sends `Cache-Control: no-store` and answers within 2 seconds (1.5-second cap on the database check).
24. **`POST /api/jobs/run` returns `404 NOT_FOUND`** until the job runner is built. That matches how API Design says it treats a missing secret.

### Database

25. **Mongoose connection:** cached on `globalThis`, `maxPoolSize: 2`, `serverSelectionTimeoutMS: 5000`, `bufferCommands: false`, and `autoIndex` off in production (Database Design: indexes come from a setup script). A failed connection is retried on the next call. Mongoose is imported on first use, not when the file loads: the import alone took 1.3–1.5 s on a cold start in local testing, which would otherwise push the first health check past 2 seconds. A side effect: on a cold start, a reachable but slow-to-connect database can show as `down` on the first health check while the connection finishes in the background. The next check shows `up`.
    - **Why 5 s and not 1.5 s:** `serverSelectionTimeoutMS` applies to every query, not just the health check. At 1.5 s, a brief Atlas primary switch (maintenance, failover) would fail real requests such as logins instead of letting them wait a moment. 5 s rides out short switches and stays well inside a serverless request (the driver default of 30 s is too long). The health check has its own 1.5-second cap, so it still answers within 2 seconds.
26. **Local development:** a local MongoDB must run as a replica set, because the app uses transactions. Atlas always provides one.

### Design and UI

27. **Design tokens are enforced by Tailwind.** `globals.css` removes Tailwind's default colours, font sizes and radii, so only the tokens in `design-system.md` can be used. Spacing uses Tailwind's default 4px scale, because the design system defines no spacing tokens.
28. **Fonts:** Inter is the default interface font. Fraunces is used for the brand, titles and headings. Both are self-hosted with `next/font`.
29. **Navigation covers every organiser screen in the PRD.** Two items beyond the initial list were added: **Wedding-day contacts** (a PRD screen) and the **notifications bell** in the top bar (the PRD specifies a bell).

    | Item                 | PRD screens                                                                 |
    | -------------------- | --------------------------------------------------------------------------- |
    | Dashboard            | Dashboard                                                                   |
    | Events               | Events list, event detail, QR codes per event                               |
    | Tasks                | Tasks list, task detail                                                     |
    | Guests               | Guests list, add/edit guest, import, RSVP summary and headcount export      |
    | Invitations          | Send invitations                                                            |
    | Expenses             | Expenses list, add/edit expense                                             |
    | Vendors              | Vendors list, vendor detail                                                 |
    | Wedding-day contacts | Wedding-day contacts                                                        |
    | Gallery              | Guest and professional albums                                               |
    | Website & livestream | Website settings and publish, livestream links                              |
    | Activity             | Activity log                                                                |
    | Settings (bottom)    | Wedding settings, members, photographer access, professional album password |
    | Bell (top bar)       | Notifications                                                               |

    The photographer's upload area (`/photographer`) is separate and not in this menu. Hiding Admin-only items (Settings, website editing) from Managers comes with auth.

30. **Unbuilt pages aren't links.** Only Dashboard links anywhere today. The other items show as unavailable with a "Soon" caption, so nobody hits a 404. Each becomes a link when its page is built.
31. **Mobile navigation:** below 768px the sidebar is hidden and the top bar shows a menu button. It opens the same navigation in a drawer built on the native `<dialog>` (focus trap, Esc, backdrop click, screen-reader support). It closes when you pick an item or the window widens to 768px. The page doesn't scroll behind it.

### CI and formatting

32. **CI also runs the Playwright test,** because System Design requires Playwright on every pull request. It runs against the production build (`pnpm start`) and needs no browser download, since it uses only Playwright's HTTP client.
33. **Prettier skips `docs/*v1.md`** (the source documents are kept exactly as provided), `pnpm-lock.yaml`, and `AGENTS.md` (generated by `next dev`).

### Conflicts between the docs

34. **Email-verification and password-reset tokens live in one `authTokens` collection, as Database Design specifies.** System Design names the auth collection `passwordResets` instead. Database Design wins because it is the more detailed source: it defines the fields (`userId`, `type: VERIFY_EMAIL | RESET_PASSWORD`, `tokenHash`, `expiresAt`, `usedAt`) and the indexes. Both token kinds have the same shape, lifecycle and errors (`410 TOKEN_EXPIRED`, `410 TOKEN_USED`). `passwordResets` would leave verification tokens with no home. Organiser invites stay in their own `invites` collection (wedding module), as both docs say.
35. **The job runner wraps its result in `data`, like every other endpoint.** API Design shows `POST /api/jobs/run` returning `{ "processed": 37, "failed": 1, "remaining": 120 }` unwrapped. It will return `{ "data": { "processed": …, "failed": …, "remaining": … } }`, so every JSON response has the same shape.
36. **Errors include `requestId`, following API Design.** System Design's error example omits it.

## Dashboard (November 2026)

The Stitch designs are in [`docs/stitch/`](stitch/README.md). The dashboard follows `dashboard-desktop-1440px-updated`, adjusted as below.

37. **Our design system wins over Stitch's.** Stitch's palette is nearly ours (maroon `#7A1F3D` vs our `#7A263A`, ivory `#FBF8F4` vs `#FAF7F2`, the same 14px and 10px radii and 44px controls), so the Stitch look is built from the tokens in `design-system.md`, whose contrast is measured. Headings stay in Fraunces (decision 28), not Stitch's Newsreader. Stitch's hard-coded badge colours become our `success`, `warning` and `danger` tokens, and nothing goes below the 12px `caption` size.
38. **Only Phase 1 cards are built now:** countdown, task progress, my tasks, upcoming events, totals, pending payments, wedding-day contacts and recent activity. Stitch's RSVP summary, invitations, gallery, wedding website and "Live now" banner wait for their features (Phases 2 and 3). The guests total shows "Soon" until guests exist.
39. **"Spent" is the sum of Paid expenses; "pending" is the sum of Pending ones.** The PRD says expenses track "what was actually spent, with no budget system", so Stitch's "of ₹35.0 L planned budget" is dropped.
40. **The dashboard response extends API Design's** (the PRD needs these and the API shape lacks them):
    - New top-level `today`: the Asia/Kolkata date that `daysLeft`, the `overdue` flags and every due label are measured from. Cards never compute their own "today", so they can't disagree (for example around midnight, or with fixed sample data).
    - `countdown` adds `title`, `city` and `coverUrl` (the PRD's countdown card shows the wedding name and cover image).
    - `myTasks` items add `eventName`, shown as a chip.
    - `upcomingEvents` items add `endAt` and `dressCode`.
    - `money` adds `pendingPayments`: up to 3 Pending expenses, nearest due first, each with `id`, `description`, `vendorName`, `amountPaise` and `dueDate`. `nextDue` stays for compatibility.
    - New `weddingDayContacts`: up to 4, with `id`, `name`, `role` and `phone`, from vendors flagged as wedding-day contacts plus organisers (the PRD's Wedding-day contacts screen).
    - `recentActivity` items add `id` (the `activityLog` document id, used as the list key) and `actorName`, for the avatar initial.
      Dropped from Stitch because no data backs them: "pacing on schedule", "% contact details added", the vendor booked/in-inquiry split, and the invitation counts.
41. **No checkbox on dashboard tasks.** Tasks move To Do → In Progress → Completed (PRD), so a tick that jumps straight to Completed would skip a step. Each row opens the task instead (shown as "Soon" until the Tasks page exists, decision 30). This also avoids Stitch's 16px checkbox, which is below the 44px touch target.
42. **The dashboard has a `dashboard` module** (`src/modules/dashboard/`) with a service, schemas and index but no model: it owns no collections and builds its response by calling other modules' services. Until those exist, its service returns sample data that matches the schema exactly, so swapping in real data changes no UI code.
43. **Mobile layout is ours, not Stitch's** (Stitch has no mobile dashboard): one column, cards in PRD order, using the existing app shell.
44. **No real data reaches the dashboard before auth.** `/dashboard` has no login yet, so anyone with a Preview URL can open it. It shows only sample data (fake names, and phone numbers in the unassigned `+91 00000` range so call buttons ring nobody) until auth protects it; `getDashboard()` switches to real data only after that.
45. **The new-wedding checklist.** The PRD's empty-state checklist (key flow F1: invite members, add events, add tasks, add guests) is a "Get started" card under the countdown. Each step ticks itself off from the dashboard totals, so `totals` gains `members` (organisers, including the viewer). The card disappears once all four are done. The other cards show their own empty states meanwhile. While the dashboard uses sample data, `/dashboard?sample=empty` shows a brand-new wedding and, in development only, `/dashboard?sample=error` the error state ("Couldn't load the dashboard" with Try again); the parameter goes away with the sample data.
46. **The Admin storage figure is deferred to Phase 3.** System Design's dashboard shows Admins their storage used against the free-tier limit, and the dashboard response already carries `storage.usedBytes`, but nothing displays it yet: storage only grows once photo uploads exist (Phase 3). It will show with the gallery, probably in the sidebar as in the Stitch design.

## Landing page (November 2026)

47. **The landing page follows Stitch's `landing-page-desktop` and `landing-page-mobile`, with its copy corrected to what the PRD and System Design actually promise.**
    - The hero's dashboard picture is a static illustration whose figures match the dashboard sample, never live data: the page is public.
    - Photos: "original raw resolution" and "without compression" are dropped; System Design resizes photos in the browser to about 2,000px.
    - Guests receive their link by WhatsApp or email (PRD), not SMS. RSVP is per event with a headcount; there are no dietary notes.
    - Family team: roles give access to tasks, expenses, vendors and guests; there are no budgets (decision 39).
    - Dropped because nothing backs them: the "Privacy" footer link (no privacy page yet), the fake `kalis-era.workspace/live` address, and the mobile bottom tab bar ("Overview, Suites, Concierge, Inquire").
    - Icons are inline SVG, not Google's Material Symbols font, so the page makes no requests to Google (decision 28). No drop shadows (design system: cards have none).
48. **"Make My Marriage" is the product; "KaLi's era" is a wedding.** The PRD names the product Make My Marriage, and F1 has a visitor sign up and then create a wedding with a title (for us, "KaLi's era"). The scaffold had treated KaLi's era as the app's brand; that is corrected here. Public pages (landing, sign up, log in) carry the **Make My Marriage** wordmark, the landing page's main action is **Create your wedding** (→ sign up) with **Log in** beside it, and its dashboard picture is labelled as an example wedding. Inside the app, the sidebar and mobile menu still show "KaLi's era" and its LK monogram; they switch to the signed-in wedding's own title and initials once the Create wedding step exists. The landing page itself is not in the PRD's screen list; it was added at the owner's request as the intro before sign up.

## Sign up and log in (November 2026)

49. **Sign up and log in follow Stitch's log-in layout** (`log-in-*` screens) **dressed like the landing page**: the landing header, cream background, the landing's intro on the left and the form card on the right; on phones the intro is hidden so the form sits under the header. Stitch has no sign-up design, so sign up reuses the log-in layout. The header's section links point to `/#features` etc. so they work from these pages too.
    - Branded Make My Marriage (decision 48), not "KaLi's era · by Make My Marriage".
    - **No "Keep me signed in".** Every session lasts 30 days and slides while in use (System Design), so the checkbox would change nothing. Stitch's "30-day session", "256-bit encrypted space", "Executive suite" and "Concierge" are dropped as unbacked claims.
    - Field rules come from API Design (name required; password 10–128 characters and not the email) and live in `src/lib/auth-rules.ts`, shared by the forms and, later, the API, so the two can't disagree.
    - A wrong email or password shows one message for both (API Design), an already-registered email shows "Log in instead" (PRD F1), and a locked account says it is locked for 15 minutes.
    - After signing up or logging in, an unverified account goes to `/verify` (System Design's `(auth)/verify`; without a token it says "check your email", with one it verifies), a verified one with no wedding to `/wedding/new` (the docs name the Create wedding screen but not its path), and everyone else to `/dashboard` (PRD F1). Until the auth API exists, the forms say "Accounts aren't switched on yet."
    - Verify and reset tokens are stored in `authTokens` as Database Design specifies; System Design's module table calls the collection `passwordResets`, an older name.
    - "Forgot password?" showed "Soon" until password reset was built (decision 57).

## Platform (November 2026)

50. **`authorize` takes the module's policy as an argument:** `authorize(session, guestsPolicy, "guests.delete")` rather than System Design's `authorize(ctx, 'guests.delete')`. A single list of every action would make `platform/` import every module, the wrong way round for the module boundary; passing the policy keeps `platform/` independent and still type-checks the action name.
    - It applies API Design's caller rules in order: no session → 401 UNAUTHENTICATED, unverified email → 403 EMAIL_NOT_VERIFIED, no wedding → 403 NO_WEDDING, role not allowed → 403 FORBIDDEN. An action missing from a policy allows nobody.
    - Rate limits use a fixed window per key ("login:ip:1.2.3.4"), counted with one atomic MongoDB update. The wait goes in `details.retryAfterSeconds`, which the error helper also sends as the `Retry-After` header.
    - Decision 10 planned these with auth; they were built just before it, so the auth work can start from them.

## Accounts (November 2026)

51. **Emails are printed in the server terminal until Resend is set up.** In development, `sendEmail` (`src/platform/email.ts`) prints the recipient, subject and text, so the verification link can be opened by hand; in production it logs that nothing was sent. Real sending through Resend replaces it with email verification and password reset. Agreed with the owner so sign-up can be tested before an email account exists.
52. **Tests that need MongoDB run against `MONGODB_TEST_URI`** and are skipped when it is empty. The test database is dropped at the start of each run. mongodb-memory-server was tried first, but its Windows MongoDB download is about 780 MB, too heavy for every machine and CI run.
53. **Auth API details the docs leave open:**
    - The CSRF header is `X-Requested-With: mmm`, as API Design's header table says; the client had been sending `fetch`. Without it a mutation answers 403 FORBIDDEN.
    - The fifth wrong password in a row already answers 423 ACCOUNT_LOCKED (with `Retry-After`), and the counter restarts after the lock. A correct password during the lock is still refused.
    - An unknown email is checked against a dummy bcrypt hash, so it takes as long to reject as a wrong password and the two can't be told apart.
    - The session cookie is `Secure` in production only: development runs on plain http.
    - Signup and login count against the per-IP limit before the body is validated, so malformed requests are limited too.
    - `wedding` in the auth responses stays `null` until Create wedding exists.

## Brand (November 2026)

54. **Make My Marriage has a logo:** two linked oval wedding rings with shine lines above them (from the owner's sketch), in a filled maroon circle beside the name (owner's request). Stitch has logos only for the KaLi's era wedding, so this one is new. The circle is filled so it can't be mistaken for a wedding's monogram, which is initials in a thin outlined circle. It is inline SVG in `Wordmark.tsx`, drawn in design-system colours.
55. **Log in and sign up have drawn illustrations and a few lines on what's waiting** (owner's request; the owner chose drawings over photos). The artwork is inline SVG in `src/components/art/MandapScene.tsx`: a mandap with a kalash, two lit diyas and the logo's linked rings. It needs two illustration-only colours, `marigold` and `marigold-deep`, added to the design system and never used for text or status. A first version also had marigold garlands and mango leaves; the owner found them too busy, so they were removed.
    - From 1024px the left column is a card with the mandap and, on log in, what's waiting (today's tasks, payments due, the countdown); on sign up, the three steps (account, wedding, invite the family) and PRD highlights. On phones the card is hidden, so the form stays near the top.
    - Every line names something the PRD plans; nothing promises what the app won't do.
    - Each page now renders both columns itself (`AuthShowcase` plus its form), so the two pages can say different things; the layout keeps only the header and the grid.

## Create wedding (November 2026)

56. **Create wedding (`/wedding/new`, `POST /api/v1/wedding`, `GET /api/v1/wedding/slug-available`)** follows PRD F1 and API Design, with these choices:
    - **The cover image waits for photo storage** (Phase 3, decision 46); every other PRD field is on the form. The wedding name starts as "<groom> weds <bride>" and the web address follows it, until the user types their own. The address is checked as they type, and a taken one offers three free alternatives (year, city, then a number), as PRD F1 asks.
    - The wedding and the creator's ADMIN membership are written in **one transaction**. The user's existing sessions are pointed at the wedding straight away, so no new log-in is needed.
    - **Auth doesn't import the wedding module** (the wedding module depends on auth, System Design). Log-in and session loading take a `membershipOf` lookup that the wedding module supplies; `src/lib/session.ts` (`readSession`, cached per request) wires them for pages and route handlers.
    - `/auth/me` and log-in return `wedding.monogram`, the couple's initials (bride first, "LK"), an additive field (API Design allows additive fields in v1). The app's sidebar and mobile menu show the signed-in wedding's name and monogram; logged-out visitors still see the example "KaLi's era" until the app is protected.
    - The page sits in its own `(setup)` group with a header showing only the logo and Log out, since the user has no app menu yet.
    - Database tests each use their own database (`<MONGODB_TEST_URI>_<file>`), run one file at a time when a remote test database is set, and retry a slow first connection.

57. **Forgot and reset password (`/forgot`, `/reset?token=…`, `POST /api/v1/auth/forgot` and `/reset`)** follow API Design and Database Design:
    - `/forgot` always answers the same ("if an account exists…", 202), so it can't reveal who has an account. Rate limited per IP like log-in.
    - A reset link works once, for 1 hour, and asking again makes earlier links stop working ("newer reset", Database Design).
    - Saving a new password applies the sign-up rules (10–128 characters, not the email), ends every session of the user (System Design) and logs them in here. It also clears a lockout, and confirms an unverified email, since the link proves the address.
    - Until Resend is set up, the reset email is printed in the server terminal like the verification email (decision 51).
    - Confirm email, forgot and reset share one centred card (`AuthCard`).

## Protecting the app (November 2026)

58. **Only members of a wedding can open the app.** Two layers, as the Next.js docs advise:
    - `src/proxy.ts` is a quick first check on the organiser pages (System Design's `(app)` list plus `/wedding/new`): with no `mmm_session` cookie it redirects to `/login?next=<page>`.
    - The `(app)` layout checks the session itself: logged out → log in, unverified → verify, no wedding → Create wedding. `/wedding/new` checks the same way.
    - After logging in, a fully set-up user returns to `next`, but only a path on this site (`safeNext` refuses `//…`, `https://…` and backslashes), so the link can't send people to another website.
    - Visiting log in or sign up while logged in goes straight on to where the user belongs.
    - **Log out** sits at the bottom of the sidebar and the mobile menu, beside the user's name; the logged-out visitor no longer sees the example "KaLi's era".
    - End-to-end tests seed their own database (`<MONGODB_TEST_URI>_e2e`) with one verified organiser and a wedding, point the app at it, and log in through the API. Without `MONGODB_TEST_URI` the tests that need an account are skipped, which is the case in CI until it gets a test database.

59. **The landing page knows who's signed in.** Opening Log in or Sign up while logged in skips ahead (decision 58), which looked like the buttons ignored the visitor. So for a signed-in visitor the header shows their name and one button, **Go to dashboard**, or **Continue setup** when they still have to verify or create a wedding; the hero's "Create your wedding" becomes that button and "Already planning? Log in" is hidden. The same header is on the confirm-email, forgot and reset pages. A database that can't be reached counts as logged out, so public pages never fail because of it; the failure is logged unless the database simply isn't configured. The button hides on the page it would open (for example "Continue setup" on the confirm-email page).
60. **The browser's session cookie slides too** (fixes PR #3). Sessions last 30 days and slide while in use (System Design), but pages can't set cookies in Next.js and nothing called `GET /auth/me`, so the browser's cookie still expired 30 days after logging in. `proxy.ts` now sets the cookie again with a fresh 30 days on every organiser page visit. The database's expiry, which the pages slide at most once a day, stays the authority, so a cookie that outlives its session is simply refused.

## Members and invites (November 2026)

61. **Members and invites follow PRD F2, "Rules" and "Member management", and API Design's member endpoints.** Choices the docs leave open:
    - **Pages:** Settings (`/settings`, Admin only, hidden from Managers) lists the PRD's Settings screens; Wedding members (`/settings/members`) has the invite form, members and pending invites. The invite link is `/invite/<token>` (System Design's `(auth)/invite/[token]`).
    - **Joining:** opened logged out, the link shows who invited whom to which wedding and a sign-up form with the invited email locked; "Log in to join" returns to the link afterwards, ahead of verify and Create wedding. Signing up through it (`POST /auth/signup?invite=<token>`) checks the invite first, sends no verification email and joins straight away: the link already proves the inbox, so accepting an invite also confirms the email.
    - **One live invite per email:** inviting the same email again cancels the earlier link; resend gives a new link and 7 more days. Expired invites stay on the page as Expired until resent or cancelled. Unknown and cancelled links show "isn't valid" (404, so links can't be probed).
    - **Roles:** invites give Admin or Manager; the photographer's role can't be changed here. Changing a role or removing a member ends their sessions at once. The last Admin can't be demoted, removed or leave; the check runs in a transaction that also touches the wedding, so two Admins demoting each other at the same moment can't leave none.
    - A removed member keeps their account; logging in then leads to Create wedding. Their tasks become unassigned once tasks exist.
    - The server's error messages are shown as they are on the members page (API Design: messages are safe to show).
62. **Stitch designs for members and invites.** The Stitch project had no Settings, members or invite screens, so two were generated there (`docs/stitch/screens/wedding-members-settings.png`, `you-are-invited.png`) from prompts that give the app's real content and design-system tokens, then compared with the built pages. Adopted: round count badges on the Members and Pending invites cards, a tick before "Invite sent", thin dividers between row actions, the remove question in a bordered box, and a border on the invite page's wedding panel. Not adopted: Stitch's footer with Privacy Policy, Terms of Service, Security and Contact Support (none of those pages exist; a footer comes with landing step L2), and its sidebar icons and "Make My Marriage" subtitle under the wedding name, which would change every page and need a decision of their own.

## Auth review fixes (November 2026)

63. **Two gaps from reviewing auth against the docs, closed:**
    - **Your account** (`/account`, opened from your name at the bottom of the sidebar) uses API Design's `PATCH /auth/me`: change your name, or your password with the current one. The docs don't name the page, so it is `/account`. A wrong current password is a field error, not `INVALID_CREDENTIALS`, so it never counts towards the log-in lockout; the endpoint is rate limited per user instead (10 per 15 minutes), so the current password can't be guessed. A new password follows the sign-up rules and logs out every other device, keeping this one, as reset does. The email can't be changed (no spec for it).
    - **The verification link logs you in** (PRD F1: "user clicks the link → logged in"). It used to confirm the email and then ask to log in when opened on another device. Now `POST /auth/verify` also starts a session unless that person is already logged in on the device; if someone else was, their session there ends. The link proves the inbox, as with reset links.

## Email (November 2026)

64. **Email is sent through a free Gmail account; Resend stays as an option.**
    - **Why not Resend alone:** without a verified domain, Resend sends only from its test address and only to the Resend account's own email (confirmed: it refused an invite to another address with "You can only send testing emails to your own email address"). The PRD needs emails to many people (member invites, verification, password reset, later guest invitations), and the owner chose to stay free with no custom domain, as the PRD and System Design say. Buying a domain (`kalisera.in` was considered) is deferred.
    - **Gmail** (Nodemailer 10.2.1, pinned to a release over two weeks old): a Gmail account made for the wedding, with 2-Step Verification and an **app password** (`GMAIL_USER`, `GMAIL_APP_PASSWORD`; never the account's own password). Free, no domain, reaches anyone, about 500 emails a day, and lands in inboxes because the mail really comes from Gmail. Emails come from `EMAIL_FROM_NAME` (default "Make My Marriage") at that Gmail address. System Design named "Resend or Brevo"; Gmail is a third free option, chosen for deliverability without a domain.
    - **Resend** (`RESEND_API_KEY` with a sending-only key, `RESEND_FROM_EMAIL`) is used only when Gmail isn't set up; useful later with a verified domain. Decision 18 is narrowed to this.
    - **Sending never throws:** a failed or refused email is logged and doesn't undo the sign-up, invite or reset that caused it; the user can ask again (Resend, Resend email). Each send has a 10-second limit.
    - **Development** still prints every email in the server terminal, also when it is sent, so links stay usable. **Production** never prints emails, since their links are secrets.
    - **Tests never send:** unit tests replace the network and the Gmail connection; the end-to-end server runs with `RESEND_API_KEY` and `GMAIL_APP_PASSWORD` empty, since its made-up addresses would bounce. Manual checks against the dev server must use real test inboxes (or Resend's test addresses), not made-up ones, once email is set up.
    - **Not yet:** the PRD's send queue for daily limits (needed for bulk guest invitations in Phase 2); auth and invite emails are sent one at a time, well within Gmail's limit.
65. **End-to-end tests run their own server on port 3100, beside `pnpm dev`.** Playwright reuses a server already on its port, so with `pnpm dev` on 3000 the tests ran against it: the real database and real email, which could create test users in the family's data and send email to made-up addresses from the wedding Gmail. Tests now default to port 3100 (`PORT` still overrides it) with `NEXT_PUBLIC_APP_URL` to match, and locally build into `.next-e2e` (`NEXT_DIST_DIR`, read by `next.config.ts`'s `distDir`), because Next.js 16 locks its build folder and refuses a second dev server in the same one. CI is unchanged apart from the port. `.env.local`'s `NEXT_PUBLIC_APP_URL` must match the port `pnpm dev` runs on (3000), or email links point nowhere.

## Wedding settings (November 2026)

66. **Wedding details (`/settings/wedding`, `GET` and `PATCH /api/v1/wedding`)** follow PRD "Wedding setup (Admin only, editable later)" and API Design, with these choices:
    - **Fields:** the PRD's setup fields (bride, groom, wedding name, date, city, tagline, description) and the **website address**, which PRD "Wedding website" says Admins can edit. A new address is checked while typing, as on Create wedding, and a taken one offers free alternatives (409 `SLUG_TAKEN`). The old address is not kept or redirected (no spec for it); the page says links to it stop working.
    - **Only changed fields are sent and saved**, so two Admins editing different fields at once don't undo each other.
    - **The date:** a new date can't be in the past; an unchanged one may be, so details stay editable after the wedding day.
    - An empty description clears it; an empty tagline goes back to the default "invite you to celebrate with us".
    - **Not yet:** API Design's `PATCH /wedding` also takes the RSVP cutoff and the guest upload cap; they arrive with RSVP (Phase 2) and the gallery (Phase 3), where they take effect. The cover image waits for photo storage (decision 56). Deleting a wedding (PRD "Roles and permissions") has no endpoint in API Design and isn't built. Recording edits in the activity log comes with the activity log.
    - `GET /wedding` is open to Admins, Managers and the photographer (API Design); the Settings pages stay Admin only.
    - Create wedding and Wedding details share the website address field and its check (`SlugField`) and the description field.

67. **Deploying to Vercel's free Hobby plan, Production from `main`** (System Design "Deployment, environments and monitoring"):
    - **Host:** Vercel Hobby, as System Design plans. Netlify, Cloudflare and Render were compared: Cloudflare's runtime is awkward for Mongoose and Nodemailer's TCP connections, and Render's free tier sleeps (30–60 s first load). Hobby is for personal use, which fits the family wedding; opening to other couples needs a paid plan (System Design assumption).
    - **Branches:** `main` was created from `dev` on 2026-11-16. Features merge into `dev` by PR; merging `dev` into `main` releases to Production. Pull requests get Vercel Preview deployments.
    - **Databases:** Production uses `mmm_prod` with its own Atlas user; Preview uses `mmm_preview`. Atlas Network Access allows `0.0.0.0/0`, because Vercel's outgoing addresses change and fixed ones are paid; a strong, production-only database password protects it.
    - **Settings:** Node.js 24.x (`.nvmrc`); functions in the region nearest the Atlas cluster (Mumbai `bom1` for an `ap-south-1` cluster), not the US default.
    - **Variables:** Production sets `MONGODB_URI`, new `SESSION_SECRET` and `JOB_SECRET` (never the development ones), `NEXT_PUBLIC_APP_URL` (the `.vercel.app` address, no trailing slash; it is built into the pages, so changing it needs a redeploy) and the Gmail variables. Preview sets no email variables, so test copies never email real people. R2 waits for photos.
    - **First deploy (2026-11-16):** `SESSION_SECRET` and `JOB_SECRET` are left unset because no code uses them yet (sessions are random tokens stored hashed); they are set with the job runner. The first deploy reuses the development Atlas user on the separate `mmm_prod` database; a production-only user is a follow-up.
    - **Not yet:** the 5-minute scheduler (cron-job.org calling `/api/jobs/run` with `X-Job-Secret`) arrives with the first feature that queues jobs; Hobby cron runs only daily. An uptime monitor (UptimeRobot on `/api/health`, alerting after two failures, decision 23) is set up after the first deploy. Sentry and weekly backups come later.

68. **Indexes are built by `pnpm db:indexes`, the setup script Database Design names.** Database Design says indexes "are declared in each module's model.ts and created by a setup script, with autoIndex off in production", and decision 25 turned `autoIndex` off in production, but the script was never written. Mongoose's `Model.init()` skips index building when `autoIndex` is off, so the live database (`mmm_prod`) was running without its unique indexes (one account per email, one wedding per user, one website address per wedding) and without the TTL indexes that delete expired sessions, tokens and rate-limit windows. The code's own checks still refused duplicates in ordinary use; only two requests racing at the same instant could slip through.
    - Each module that owns collections exports a builder from its `index.ts` (`createAuthIndexes`, `createWeddingIndexes`; `createRateLimitIndexes` from the platform), which calls `createIndexes()` on its models, so indexes stay declared in `model.ts` only. New modules add their own builder and a line in `scripts/create-indexes.ts`.
    - `pnpm db:indexes --database <name>` takes the connection string from `MONGODB_URI` or `.env.local` and always needs the database named on the command line. It only adds indexes (never drops any), so it is safe to run again, and it prints each collection's indexes afterwards. Run it on `mmm_prod` once now, and again after any feature that adds indexes, before or right after releasing it.
    - The script runs with `tsx` 4.20.3 (dev dependency) and Node's `react-server` condition, so `server-only` modules load outside Next.js. esbuild's install script is listed as not allowed in `pnpm-workspace.yaml`; tsx uses its prebuilt binary.
    - A database test checks the builders against Database Design's index table and that running them twice is harmless.

69. **On Vercel, emailed links never use localhost.** Every verify, reset and invite link is built from `NEXT_PUBLIC_APP_URL`. An invite reached the owner with a `http://localhost:3000/invite/…` link, which nobody else can open. It may have been sent from the local copy (where localhost is right, decision 65) or from a live site whose variable was copied from `.env.local`; the invite no longer existed to tell which. Either way a family member must never get such a link, so the app no longer depends on that one variable being typed correctly:
    - On Vercel (`VERCEL_ENV` set), when `NEXT_PUBLIC_APP_URL` is missing or points at this computer (`localhost`, `127.0.0.1`, `[::1]`, `0.0.0.0`), links use the deployment's own address from Vercel's system variables: `VERCEL_PROJECT_PRODUCTION_URL` in Production, the branch address (`VERCEL_BRANCH_URL`, else `VERCEL_URL`) in Preview. A warning is logged. A real address, such as a custom domain later, is kept.
    - A trailing slash is dropped, so `https://…app/` doesn't make `//invite` links.
    - Off Vercel nothing changes: development uses localhost, and CI and the e2e tests set their own localhost address.
    - Vercel exposes its system variables to the server by default ("Automatically expose System Environment Variables"); links are built only on the server.
    - **Invites must be sent from the live site.** Invites sent from `localhost:3000` live in the development database and always carry localhost links, by design.

70. **Events (`/events`; API `GET`/`POST /events`, `GET`/`PATCH`/`DELETE /events/{id}`, `GET /events/{id}/delete-check`)** follow PRD "Events", key flow F3 and API Design, with these choices:
    - **Built now:** the schedule (grouped by day, earliest first), add (Admin), the event page, edit (Admins and Managers; the livestream link Admins only, `403 FORBIDDEN` if a Manager sends it), and delete (Admin) after the delete check, with a confirm step listing what changes.
    - **Later, with the features that use them:** the QR code and `POST /events/{id}/upload-token` (Gallery; each event already gets its random `uploadToken`), the WhatsApp share link (Invitations), the cover image (photo storage, decision 56), the photographer's delivery link (photographer account), the event page's counts of tasks, expenses, invited households, attending people and photos (each from its feature), and activity-log entries (activity log). The dashboard's "Upcoming events" stays on sample data until "Dashboard on the real wedding".
    - **Times:** the API takes ISO instants with an offset and returns UTC. Forms use `datetime-local` read as India time (+05:30; India has no daylight saving) and pages show India time, saying so. An event may end the next day ("(next day)" beside the time), as the PRD allows for late-night muhurthams.
    - **Muhurtham must fall within the event** (not in the specs): a time outside it is almost always a typo, such as the wrong day. Past events are allowed (no spec), so a ceremony already held can be recorded.
    - **Map link:** stored only when an organiser pastes one; otherwise the event shows a Google Maps search for "venue name, address", computed when shown, so it follows address edits (PRD "auto-generated from address if left empty"). The API returns the link in use plus `mapUrlCustom`. Only `http(s)` links are accepted.
    - **Livestream:** an `https` link on `youtube.com` (any subdomain) or `youtu.be` (Database Design "Field rules").
    - **Lengths** (Database Design: names ≤ 80, titles ≤ 200, notes ≤ 2,000): event name 80, venue name 200, venue address 500, dress code 200, instructions 2,000.
    - **Order:** `startAt`, then `sortOrder` (the number of events when it was added), so events starting together keep the order they were added in. There is no reordering screen.
    - **`uploadUrl`** is returned to Admins only, since the link lets anyone upload to the event's album.
    - **`GET /events`** returns every event in one page (`{ data, page }` with `nextCursor: null`); a wedding has about ten.
    - **Delete check:** tasks, expenses, photos and guests don't exist yet, so nothing blocks a delete and nothing is unlinked. Each of those features adds its part to `checkEventDelete` and to the delete, which becomes a transaction then (Database Design "What happens on delete").
    - The photographer can read `GET /events` (API Design); the Events pages are for Admins and Managers, like the rest of the organiser app.

71. **Tasks (`/tasks`; API `GET`/`POST /tasks`, `GET`/`PATCH`/`DELETE /tasks/{id}`, `GET /tasks/assignees`)** follow PRD "Tasks", key flow F3 and API Design, with these choices:
    - **Built now:** the list with the PRD's views (All tasks, My tasks, Overdue; by event through the Event filter and each event's page) and filters (status, priority, assignee, event, overdue, title search, sort), add, the task page with one-tap status (To Do, In Progress, Completed), edit, and delete with a confirm step. Admins and Managers can do all of it (API Design). Each event's page lists its tasks, with "Add task" choosing that event.
    - **Notifying the assignee** (in-app and one email, PRD "Notifications") arrives with the next feature, notifications and the jobs runner; System Design sends emails through the job queue. Activity-log entries come with the activity log, and the "Find nearby" button with Vendors.
    - **Status moves freely** between the three steps, so a mistake is easy to undo; Completed records `completedAt`, and leaving Completed clears it. New tasks always start To Do.
    - **Overdue** is computed from the due date and today in India time, never stored (PRD); every task in a response carries `overdue`.
    - **Assignees** are the wedding's Admins and Managers (not the photographer), shown by name and relation only (`GET /tasks/assignees`).
    - **How modules connect without importing each other** (System Design: tasks calls notifications and activity; events and wedding don't call tasks). Tasks reads organisers from the wedding module and event names from the events module. Removing a member and deleting an event must also change tasks, so their route handlers pass tasks' part in: `removeMember(ctx, id, unassignTasksOf)` unassigns the member's tasks in the removal's transaction (PRD "Rules"), and `deleteEvent(ctx, id, [taskEventLinks])` blocks while any of the event's tasks is In Progress and otherwise turns them into general tasks in the delete's transaction, re-checking inside it (Database Design, API Design). Expenses, photos and guests join the same `EventLinks` list later.
    - **Sorting and paging:** a wedding has hundreds of tasks, and the default sort puts tasks without a due date last, which a MongoDB sort can't, so the service sorts the filtered tasks (at most 2,000) itself and pages them with a cursor of the last item's sort key and id (API Design: 50 by default, at most 100). Ties sort by priority (for due date), then id.
    - **Title search** matches the text literally, ignoring case.
    - **Deleting a task** doesn't touch expenses yet; expenses unset their `taskId` when they exist (API Design: "linked expenses keep their data").
    - **Lengths:** title 200 (Database Design), notes 2,000.
    - **Status buttons show the new status as soon as the save succeeds**, before the page refreshes the rest, so a tap feels instant.
    - **End-to-end tests:** the suite now signs up more people than sign-up's limit of 10 per 15 minutes per address, so each test sign-up sends its own made-up `X-Forwarded-For` (`tests/e2e/support/client-ip.ts`); the limit itself stays covered by unit tests, and on Vercel that header is set by Vercel. Locally, assertions wait up to 10 seconds (CI 5), since the dev server builds each page on its first visit.
    - The dashboard's "My tasks" card links to the Tasks page's My tasks view; the cards themselves stay on sample data until "Dashboard on the real wedding".

72. **Next.js 16.4.3 → 16.4.5 for a security advisory.** On 2026-11-17 `next dev` reported that 16.4.3 is affected by a known vulnerability, and stopped once at that notice before starting. `pnpm audit --prod` found one moderate advisory, [GHSA-mfr8-8qww-v76h](https://github.com/advisories/GHSA-mfr8-8qww-v76h): information disclosure across root params when a `'use cache'` function is called through `unstable_cache()`, affecting 16.3.0–16.4.4 and fixed in 16.4.5.
    - The app uses neither `'use cache'` nor `unstable_cache`, so it wasn't exposed, but the patch release is upgraded to anyway, so the audit stays clean and the dev server starts without stopping.
    - **16.4.5, not 16.4.6:** 16.4.5 (3 November) is two weeks old, as the project requires of pinned versions; 16.4.6 (9 November) isn't yet. `next` and `eslint-config-next` move together and stay pinned exactly.
    - Afterwards `pnpm audit --prod` reports no known vulnerabilities; typecheck, lint, format, 192 unit and database tests, 20 end-to-end tests and a production build pass.
    - Running `pnpm audit --prod` is now part of checking a release.

73. **The dashboard shows real data now, filled in card by card** (API `GET /api/v1/dashboard`). System Design's build order puts "dashboard on real data" last in Phase 1. The dashboard UI was built first (decisions 38–46) and kept showing sample data, so the live site showed made-up tasks, events and payments for the owner's real wedding. At the owner's request it now shows the signed-in wedding's real data, and each later feature switches on its card:
    - **Real now:** the countdown (wedding date, name, city), task progress (To Do, In Progress, Completed, Overdue), My tasks (the viewer's open tasks, overdue first, longest overdue at the top, then by due date; up to 10), upcoming events (the next 3 not yet over, so an event under way still shows), and the members and events totals.
    - **`null` until its feature exists:** vendors, households and people totals, `rsvp`, `money`, `weddingDayContacts` and `recentActivity`. Their cards say what they come with ("Comes with expenses", "Comes with vendors", "Comes with the guest list", "Comes with the activity log") rather than showing a misleading zero; their links stay "Soon". API Design's example has numbers there; `null` is used until the data exists.
    - **Rows open their page:** My tasks rows open the task (decision 41's promise) and upcoming events open the event. Upcoming events show "(next day)" like the Events page.
    - **"Get started"** (decision 45): inviting and adding events are offered to Admins (PRD roles), adding tasks to everyone, adding guests shows "Soon". The card disappears once every step the viewer can do today is done, instead of all four, so a busy wedding doesn't see "3 of 4" until the guest list exists.
    - **Sample data is gone from the app** (decisions 42, 44 and 45): `sample.ts` moved to `tests/unit/fixtures/` for component tests, and `/dashboard?sample=…` no longer exists. The error page stays for real failures.
    - The photographer is sent to `/photographer`; the dashboard is for Admins and Managers (API Design).
    - **Order after this,** each switching on a card: Expenses (pending payments, spent), Vendors (vendors total, wedding-day contacts), the activity log (recent activity), then notifications and the jobs runner (the bell, task-assigned emails). The cover image waits for photo storage, and guests and RSVP for Phase 2.

74. **Expenses (`/expenses`; API `GET`/`POST /expenses`, `GET /expenses/summary`, `GET`/`PATCH`/`DELETE /expenses/{id}`)** follow PRD "Expense fields", key flow F4, Database Design and API Design, and switch on the dashboard's Spent tile and Pending payments card (decision 73):
    - **Built now:** record an expense (amount, date, event, optional task, category, description, paid by, Paid or Pending with a due date), the list with API Design's filters (event or "No event", task, category, status, from/to, due before) and sorts (newest, due date, largest), totals (spent, pending, recorded in all; spent per event and per category, each with what's still pending), the expense page with **Mark as paid** in one tap, edit and delete with a confirm step. Admins and Managers can do all of it (API Design). Each event's page lists its expenses with an "Add expense" that picks the event.
    - **Later:** the vendor link and `vendorId` filter arrive with Vendors (next); receipts (`POST /expenses/{id}/receipt…`) wait for file storage (R2, Phase 3), and the expense page says so. Activity-log entries come with the activity log.
    - **Money:** stored and sent as integer paise (Database Design). Forms take rupees as typed ("45,000", "1,50,000.50", "₹ 999") and turn them into paise in the browser (`parseRupees`), so the server only ever receives whole paise. One expense is at most ₹10 crore, which catches extra zeros.
    - **Totals** (decision 39): "Spent" is the sum of Paid expenses and "Pending" the sum of Pending ones; "Recorded in all" adds both. Per-event and per-category rows show what's spent with any pending amount beside it. API Design's summary is extended with `paidPaise` per row, `pendingPayments` (the dashboard's three nearest due) and `count`.
    - **Pending needs a due date** (Database Design "Field rules"), checked in the browser, the schema and the service (against the saved expense on edit), and by the model. A Pending payment whose due date has passed is shown as Overdue.
    - **"Paid by"** is free text, defaulting to the signed-in organiser's name, with the organisers' names offered (PRD: "organiser name or free text"). For a Pending expense the field reads "Will be paid by".
    - **The task picker** shows the chosen event's tasks and general ones; changing the event drops a task from another event. The task must belong to the wedding.
    - **Deletes** (Database Design "What happens on delete"): an event with a **Pending** expense can't be deleted (the event's delete check lists it); its **Paid** expenses move under "No event" in the delete's transaction. Deleting a task keeps its expenses and unsets their `taskId`, in the task delete's transaction (the task route passes expenses' part in, as for members and events, decision 71).
    - **Category labels** live in `src/lib/expense-labels.ts`, shared by the service ("Catering · Haldi" when an expense has no description) and the screens; browser code doesn't import module services.
    - **Cards:** a card's side note now wraps under its title on narrow phones (found in QA: big totals on an event's Expenses card widened the page by 62 px).

75. **Vendors (`/vendors`, `/vendors/contacts`; API `GET`/`POST /vendors`, `GET`/`PATCH`/`DELETE /vendors/{id}`, `GET /vendors/contacts`, `GET /vendors/find-nearby`)** follow PRD "Vendors", key flow F4, Database Design and API Design, and switch on the dashboard's Vendors tile and Wedding-day contacts card (decision 73):
    - **Built now:** save a vendor (name, service, phone, booking status Enquired → Quoted → Booked → Advance paid → Fully paid or Cancelled, quote, agreed cost, notes, wedding-day contact), the list grouped by service with filters (service, booking status, name or phone), the vendor page with **paid vs agreed** from its Paid expenses and **Record payment** (an expense with the vendor chosen), edit and delete with a confirm step, the Wedding-day contacts page with Call buttons, and **Find nearby** on the Vendors page and each event's page. Expenses now take a vendor (picker, filter, shown on rows and pages), and the dashboard's pending payments show the vendor's name.
    - **Later:** vendor documents (quotations, contracts, receipts) wait for file storage (R2, Phase 3); the vendor page says so. Activity-log entries come with the activity log.
    - **How vendors and expenses connect:** System Design has vendors call expenses for paid totals, but expenses must also check and name an expense's vendor, and two modules can't import each other. So expenses imports vendors (`vendorNamesOf`, to check a `vendorId` belongs to the wedding and show its name), and vendors receives what's been paid as a parameter: the vendor routes and pages call `paidByVendor` from expenses and pass it in, as the dashboard composes modules. Deleting a vendor keeps its expenses and unsets their `vendorId` in the delete's transaction (Database Design), with expenses' part passed in by the route, as for tasks and events (decisions 71 and 74).
    - **Booking status is set by organisers.** PRD F4 says the vendor "becomes Fully paid" once paid; the vendor page shows "Paid in full" when the Paid expenses reach the agreed cost, but the status changes only when someone sets it, since part payments, extras and refunds make automatic changes wrong as often as right.
    - **Phones** are stored in E.164 (`src/lib/phone.ts`): "98765 43210", "098765-43210" and "+91 98765 43210" all become `+919876543210`; +91 numbers need 10 digits; other country codes are kept. Shown as "+91 98765 43210" with `tel:` links.
    - **Wedding-day contacts** are vendors flagged as such, and a flagged vendor must have a phone (checked on create and edit). PRD and API Design also list organisers with phones, but accounts have no phone number in Database Design's `users`, so organisers join when they do. The dashboard shows the first 4.
    - **Find nearby** builds the Google Maps search in the browser (`src/lib/maps.ts`, shared with events' map link), and `GET /vendors/find-nearby` returns the same URL; no Google API is called (PRD).
    - **No paging on the vendor list:** a wedding has a few dozen vendors (`{ data, page }` with `nextCursor: null`). Search matches the name, or the phone's digits, literally.
    - **Lengths:** name and service 80 (names ≤ 80), notes 2,000; amounts in whole paise, at most ₹10 crore, as for expenses.
    - **QA found and fixed:** a long service name with no spaces widened the Vendors page and the dashboard's contacts card, and a long venue name widened the event page's new Find nearby card; card headings, contact rows and Find nearby now wrap.
    - **End-to-end tests retry once, locally as in CI.** With the dev server, a test sometimes got `ECONNRESET` on a POST that reused a connection the server had closed after a slow first build; POSTs aren't retried by themselves. Playwright reports any test that needed the retry as flaky, so it stays visible.

76. **Finished "Get started" steps say what was added instead of being crossed out.** The owner read the struck-through "Add events" and "Add tasks" as cancelled. A finished step now keeps its green tick and normal text, with a green note of what was added ("1 event added", "2 tasks added", "1 family member joined") and a **View** link to the list (Events, Tasks, or Settings → Wedding members for Admins; Managers get no link to Settings). Unfinished steps keep their description and **Start**, or "Soon". This refines decision 45's checklist; it still disappears once every step the viewer can do is done (decision 73).

77. **The activity log (`/activity`; API `GET /activity`)** follows PRD "Activity log", API Design and Database Design's `activityLog`, and switches on the dashboard's Recent activity, the last Phase 1 card (decision 73):
    - **What's recorded:** every create, edit and delete on events, tasks, expenses and vendors; members (invited, invite cancelled, joined, role changed, relation set, removed, left); and the wedding (created, details edited). Guests and photos join with their features. Each entry stores who (name copied at the time), the action, the record (type, id, label), a one-line summary, and for edits which fields changed.
    - **Summaries are full sentences**, as in API Design's example ("Priya completed 'Order return gifts'"): "Likhitha added the event 'Sangeet'", "Venu marked ₹90,000 for 'Caterer balance' as paid", "Venu moved 'Bloom Decor' to Booked", "Likhitha edited 'Sangeet' (venue, dress code)". A task's status change reads "completed" or "moved … to In Progress"; reassigning reads "assigned … to Priya".
    - **Privacy:** the log is shown to every organiser, so it keeps no email addresses (an invite reads "invited Priya as a Manager"), and long or private values (notes, descriptions, instructions, phone numbers, links) are named as changed without their values.
    - **Recording never breaks the change:** each service records after the change succeeds, and a failure to write the entry is logged, not thrown. System Design lists activity as calling nothing; it reads people's names from auth (which imports no module), so callers pass only who and what.
    - **Reading:** newest first, filtered by person (`actorId`), area (`entityType`) and date (`from`/`to`, India dates, `to` including the whole day), with cursor paging by entry id (50 by default). The Activity page groups entries by day, and rows open the event, task, expense or vendor while it exists. Admins and Managers see it (API Design).
    - **QA found and fixed:** an edit's list of changes came back as Mongoose subdocuments rather than plain values; a long title in Recent activity, badges with long event names (Tasks, Expenses), and the dashboard's grid cards could each widen a page on phones. Badges now shorten long text with "…" (full text as a tooltip), activity summaries wrap, and the dashboard's grid cards may shrink. A browser test now opens eleven pages at 360 px with every name at its longest.

78. **Notifications and the jobs runner** follow PRD "Notifications", System Design "Background jobs, email queue and notifications", Database Design (`notifications`, `jobs`, `counters`) and API Design (`GET /notifications`, `POST /notifications/read`, `POST /api/jobs/run`):
    - **The bell** in the top bar shows an unread count and opens the list (newest 20). It checks every 60 seconds while the tab is visible and again when it comes back (System Design: polling, no websockets). Tapping a notice marks it read and opens it; "Mark all as read" clears the rest. Every organiser has it, the photographer included (API Design).
    - **Notices now:** "New task: …" to the assignee when a task is added with an assignee or reassigned (never for assigning yourself), with who assigned it, the event and the due date; "Priya joined as a Manager" to the Admins when an invite is accepted; and, to the Admins, an email that failed five times. RSVP and upload-summary notices come with their features. The wedding module passes its Admins in, so notifications doesn't read memberships (no import cycle).
    - **One email per assignment** (PRD) goes through the job queue as an `EMAIL_SEND` job with an idempotency key (`TASK_ASSIGNED:<assignee>:<notice>`), so a retry never sends twice. **The job is run straight away after it's queued**, instead of waiting up to 5 minutes for the scheduler; if that try fails, the queued job is retried by the runner (after 1, 5, then 30 minutes, up to 5 attempts, then FAILED and the Admins are told). The daily limit is 450 emails (Gmail allows about 500); past it, emails wait until 00:05 tomorrow, India time, without using an attempt.
    - **Verification, password-reset and invite emails still send directly**, as before. System Design routes every email through the queue; moving those is a separate change, and they work today.
    - **The runner** (`POST /api/jobs/run`) needs `JOB_SECRET` in the `X-Job-Secret` header; with no secret set, or a wrong one, it answers 404 (API Design). It claims one job at a time atomically, stops after about 40 seconds, and returns `{ data: { processed, failed, remaining } }` (decision 35). It's set to run for up to 60 seconds on Vercel.
    - **Fixed while testing:** a job with an idempotency key could be inserted twice before its unique index existed on a new database (the queue now waits for the index, as wedding addresses do), and the "failed for good" callback received an empty copy of the job.
    - **Setting up the scheduler (owner):** add `JOB_SECRET` (32+ random characters) in Vercel and redeploy, then create a free cron job (cron-job.org) that sends `POST https://make-my-marriage-app.vercel.app/api/jobs/run` with the `X-Job-Secret` header every 5 minutes. Until then, emails still go out straight away; only retries wait.
    - End-to-end tests use a test-only `JOB_SECRET` set in `playwright.config.ts`.

79. **The dashboard follows Stitch's newest design** (`dashboard-desktop-1440px-live-event-state`, the owner's screenshot of 1 December 2026), as far as Phase 1 data allows. This revisits decisions 38 and 41 at the owner's request; everything still shows real data only (decision 73).
    - **App shell:** an icon beside every menu item; the menu's foot is a user card (initial, name, role) beside Log out. The top bar gains a subtitle (the wedding's title and date, from 640 px), a **+ New** menu (Event for Admins; Task, Expense, Vendor for Admins and Managers, as each module's policy allows) on every page, and an account avatar from 768 px. Icons are inline SVG (`components/ui/Icon.tsx`), drawn like the bell, so no icon package or font is added.
    - **Countdown:** labelled "Wedding countdown"; "31 of 86 tasks completed" with the percentage; the counts by status as a row of chips. On phones the wedding's title moves into the countdown's date line, since the top-bar subtitle is hidden there.
    - **Totals tiles** have icons and a one-line breakdown: Events "Next: Haldi" (or "Now: …" while it's on); Vendors "11 booked · 3 enquiring" (booked = Booked, Advance paid, Fully paid; enquiring = Enquired, Quoted; cancelled count only in the total), so `totals` gains `vendorsBooked` and `vendorsEnquiring`; Spent shows the pending amount as a badge beside the paid total. Stitch's "86% contact details added" and "of ₹35.0 L planned budget" stay out (no guests yet; no budget, decision 39).
    - **My tasks** has Stitch's **All / Overdue / This week** tabs with counts. "This week" is open tasks due today through the next 6 days that aren't overdue. Counts come from the new `myTaskCounts` (not capped at 10 like the list); when a tab has more than the card holds, its footer links to that view of the Tasks page. Overdue tasks carry an "Overdue" badge. Still no checkboxes (decision 41).
    - **Upcoming events:** an event that has started and not ended is highlighted with **Live now** (`upcomingEvents[].live`), computed from the event's own times. Stitch's site-wide "Sangeet is live now · Watch stream" banner waits for the livestream (Phase 3).
    - **Stitch's Phase 2 and 3 cards now hold their places** in the lower grid (RSVP summary, Invitations, Gallery, Wedding website) and say which phase they come with, instead of being left out (decision 38). They show no sample numbers. Grid order follows Stitch: RSVP, Invitations, Pending payments; Gallery, Wedding website, Wedding-day contacts; then Recent activity full width with the log link in its header.
    - **Still left out:** the top-bar search (the PRD has search only inside lists, such as guests), the Admin storage meter (decision 46), Stitch's "Pacing on schedule" line, and the guest-photo, invitation and RSVP figures until their features exist.

80. **Guests (`/guests`; API `GET`/`POST /guests`, `GET`/`PATCH`/`DELETE /guests/{id}`, `POST /guests/bulk-events`, `POST /guests/{id}/token`, `GET /guests/stats`)** follow PRD "Guests, invitations and RSVP", key flow F5, Database Design's `guests` and API Design "Guests". Built in three steps: G1 the data and API (this entry), G2 the screens and the dashboard's Guests tile and "Add guests" step, G3 Excel/CSV import and export. Choices the specs leave open:
    - **Search matches any part** of the name, or 3+ digits of the phone ("sha" finds "Sharma"), as for vendors. The text index Database Design lists is still built, but a text index only matches whole words, so the search box doesn't use it.
    - **The list loads up to 3,000 households and pages in memory** (50 a page, at most 100), sorted by name ignoring case, or by last change, with the keyset cursor tasks use (decision 71), now shared in `src/lib/cursor.ts`. A wedding has at most 1,500 households (PRD).
    - **A household keeps at least one event.** Bulk "take off" skips a household it would leave with none and returns `{ updated, skipped }` (API Design shows only `updated`). Deleting an event is the one case that can leave a household with no events; its page will say so.
    - **Taking an event off a household also removes its answer for that event**, and **the allowed count can't go below the people already confirmed for any event** (Database Design: `rsvp.count ≤ allowedCount`); the error names the event.
    - **"Main wedding event selected by default"** (PRD): events have no "main" flag, so the add-household form (G2) pre-selects the event(s) on the wedding date.
    - **Every household gets its link (`/i/<token>`) when it's added**, as the PRD says; the invitation page itself comes with Invitations, so the link doesn't open anything yet.
    - **Names up to 100 characters** (Database Design gives no limit); notes up to 2,000, as elsewhere.
    - **Activity:** "added the household 'Ramesh Sharma family' (Groom's side, 4 people)"; phone, email and notes changes are logged without their values. A bulk change writes one line per event ("invited 12 households to 'Sangeet'"), not one per household.
    - **G2 screens** (`/guests`, `/guests/new`, `/guests/{id}`, `/guests/{id}/edit`): the list shows totals (households, people, each side), a "Search and filter" form in the address like Tasks, and rows with side, people, phone, events and invitation status. **Bulk select** works on the rows of the current page ("Select all on this page"), then **Invite to event** or **Take off event**. The household page shows details, an answer per invited event, and the invitation link with **Copy**; Admins also get **Make a new link** and **Delete household**. "People invited" is a 1–20 picker. The dashboard's Guests tile, the "Add guests" step (for Admins and Managers) and the Guests area in Activity switch on.
