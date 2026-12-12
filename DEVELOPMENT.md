# Development log

## Phase 1 · deployed 2026-12-07

Built the owner console, CRUD, manual execution, a shared scheduled engine, retry verification, pause/resume, upstream HTTP status and latency observations, D1 history, hourly/daily aggregates and retention. The interface has responsive navigation, light and dark modes, date filters, availability strips, a latency chart, recent activity and monitor configuration dialogs. No demo records are loaded into production.

## Operating decisions

- Single owner using a generated high-entropy access key. Production sessions remain server-revocable.
- One five-minute monitor for the owner's portfolio and one for STOCKLY. The production preflight recorded failed portfolio probe attempts during TLS transport setup before a successful HTTP 200. These are probe observations and do not establish an actual site outage.
- Use the native public fetch path for explicitly trusted owner DNS and constrained hosted tenant domains. Other origins use a numerical peer address. Edge TCP restrictions can prevent a check for a reachable custom-hostname site. See SECURITY.md.
- Set the default five-minute interval, 2,880 planned checks/day, and a 3,600 hard daily ceiling. Cap batch size at three and concurrency at two.
- Only Phase 1 functionality is enabled. Incident records, notifications and public status pages belong to later phases.

## Resources and validation

Repository YoussefLehroudd/PULSE-Website-API-Monitoring. Pages project pulse, Worker pulse-monitoring-engine, D1 pulse-db. Production URL https://pulse-8nd.pages.dev. The Cloudflare account owner verified Workers Free. Build and TypeScript checks passed. Thirty Vitest cases, one workerd/D1 integration scenario and one Playwright Chromium workflow passed. Browser coverage exercised owner sign-in, monitor creation, manual execution, pause, delete and mobile navigation against an isolated D1 database. Production accepted owner login and monitor creation, rejected anonymous API access and returned real HTTP 200 observations from both monitored services.

A production Cloudflare Cron invocation persisted a new STOCKLY HTTP 200 at 01:15:45 UTC (968 ms) after the earlier manual check. The live desktop console displayed both real services; the 390 px mobile view passed the horizontal-overflow check. The integration suite also exercised private DNS refusal, the hard daily throttle and admission control.

## Next phase

Evaluate incident lifecycle and recovery events using the verified monitoring data. Custom domain configuration is scheduled for Phase 4. The release workflow can be enabled for future deploys with repository-scoped credentials documented in DEPLOYMENT.md.

## Phase 2A · implementation branch (not deployed)

Branch phase-2a-incidents adds incident records and timelines, two consecutive unexpected HTTP observations to open an incident, two successful observations to confirm recovery, and an owner-only incidents API and workspace. Transport failures are inconclusive, not confirmed outages. Availability excludes known inconclusive observations, including backfilled retained raw checks; older aggregates without raw history cannot be fully corrected. Incident duration is observational, not exact downtime. The existing daily check ceiling and SSRF policy remain unchanged.

Unit and integration test changes are written but have not been executed. Before release, verify build, tests and browser behavior, review incident behavior on monitor edits and pauses, and ensure the production release script applies migration 0002 exactly once before publishing the worker. Do not run the current release script as-is: it only applies 0001. Production remains Phase 1.

### Release preparation

The branch now includes schema preflight and migration 0002 application in scripts/release.mjs. It refuses partially migrated schemas. Monitor editing is blocked during an open incident; pause/resume resets confirmation counters without resolving the incident. Release script and these changes still require integration testing. Run the existing Verify and release workflow on phase-2a-incidents with publish disabled. Do not publish until verification and migration review pass. No production changes have been made.

## Phase 2B · deployed 2026-12-07

Phase 2A was deployed from 2012045c4752f925ae17307d740c50c0f42b0b52 in successful Actions run 47733411109. That deployment supersedes the historical branch notes above.

Phase 2B adds bounded text/JSON assertions, encrypted write-only headers, opt-in restricted POST, timeouts and incident thresholds, project groups/tags, bulk pause/resume, measured latency distributions, per-service incident history, maintenance windows and registry expiration evidence. The existing scheduler and both daily monitoring limits remain in force. See ARCHITECTURE.md and SECURITY.md for exclusions, transport limitations and sampling semantics. Production deployment and verification are recorded below.

Local release verification passed the production build and type check, 33 Vitest cases, isolated Worker/D1 regression and advanced feature suites, a populated Phase 2A migration fixture, and desktop/mobile Playwright workflows. Tests exercised credential write-only behavior, POST consent, response assertions, timeouts, maintenance exclusions, RDAP fixtures and quota enforcement.

GitHub Actions run 47840488925 verified and deployed commit e781b41b1f289da5a76b06b58e756b276c5e6a85. Cloudflare Pages reported a successful production deployment at 14:21:56 UTC. D1 contains exactly one migration-3 ledger entry; its foreign-key check returned no violations. The existing single minute cron remains active.

The live owner console passed Chromium navigation at 1400 px (dark) and 390 px (light), opening real monitor history and transport details with no horizontal page overflow or browser runtime errors. Post-release observations at 14:22 UTC returned HTTP 200 for STOCKLY (362 ms) and the portfolio (383 ms). The next planned phase is notifications.

## Phase 3A · implementation branch (not deployed)

Migration 0004 adds a persistent in-app notification inbox and global outage/recovery preferences. New confirmed incident transitions create notifications inside the existing D1 observation batch; historical events are not replayed. Owner-only endpoints list notifications and mark them read. Retention is 90 days with bounded cleanup. External providers, UI and delivery retries are not included in this increment. CI verification and deployment remain pending.

Phase 3B adds the authenticated inbox, navigation bell, unread indicator, alert history filters, and persistent global outage/recovery switches. Browser coverage is written but has not run. Email and Telegram delivery are not yet implemented.

## Phase 3C · implementation branch (not deployed)

Adds Resend and Telegram channel settings, write-only AES-GCM credentials using the existing header encryption binding with separate associated data, atomic incident outbox creation, channel revision cancellation, delivery history, queued tests, four-attempt retry limit, 50 provider attempts per channel/day and two jobs per existing cron invocation. Resend uses stable idempotency keys; ambiguous Telegram transport outcomes are not retried because Telegram has no idempotency key. Migration 0005 is additive. No production provider credentials are configured by this change. CI verification is required before release.

## Phase 3D · verification fixes (not deployed)

Run 47852158892 failed on TS2339 before tests. Corrected D1 count typing; Telegram retries only explicit HTTP 429, never ambiguous 5xx or transport outcomes. Added mocked delivery regression and desktop/mobile channel tests, strengthened migration checks. Original npm ci reported four high-severity advisories; audit details are collected in CI for review, not automatically force-upgraded. Release remains gated on verification.

### Phase 3D release candidate

Reproduced the zero-call provider failure in workerd. Manual redirect handling restores calls to both mocks. Added a concurrent scheduler regression for ambiguous Telegram leases, strengthened migration verification and made the dependency audit a release gate. Updated the Miniflare dependency overrides for sharp, undici and ws. The application shell, sign-in, channel forms and mobile layouts share revised surfaces and focus states. Alert Settings now resolves its encoded URL fragment on navigation and reload. Live external sends require owner-configured destinations.

The release candidate also adds 30-day service availability from indexed aggregates, recent observation strips, group search and maintenance filtering. Isolated verification passed 33 unit cases, six integration and migration cases, and six Chromium scenarios. The browser matrix covers eight routes at 1440, 1024, 768, 390 and 320 px in both themes.

### Phase 3D production verification

Released commit 98ae7aa2a4963b293f4780d6041bbe71a7182c05 through GitHub Actions run 47942495505 after branch run 47942277466 passed. The production browser audit covered owner sign-in, eight workspace routes and monitor details at 1440 and 390 px in dark and light themes. No page errors or horizontal overflow were observed. On December 9, 2026 D1 showed a single ledger entry for each of migrations 0004 and 0005, no foreign-key violations, 1,697 observations and HTTP 200 for both portfolio and STOCKLY. The existing cron remained active. Both external channels were disabled and unconfigured; provider behavior was tested with isolated mocks.

### Public homepage and workspace redesign

Branch `design/public-workspace` starts at the verified Phase 3D release documentation commit. The Vite entry loads separate public and private bundles. The public route has local, labelled sample observations and makes zero monitoring API calls. Owner pages use /dashboard plus their previous fragments, with migration of root workspace bookmarks. Vercel serves the static product site and hands owner access to Cloudflare Pages. Cloudflare retains its existing Pages-to-Worker binding, scheduler, auth and D1 schema. No provider credentials are needed by Vercel.

Run npm run build, npm test and npm run e2e with Chromium. The browser suite covers keyboard focus, responsive navigation, sample controls, isolation from live data, themes and owner actions at widths from 320 to 1920 pixels.

## Invite-only multi-user workspaces
Added registration, member sign-in, owner user management, suspension and restoration, scoped monitoring and in-app notifications. External delivery remains owner-only. Migration 0006 is additive. Verification includes two isolated members, owner regression tests, mocked scheduled outages, denied cross-account access, and a browser registration on a 320px viewport. Release status is tracked in the main branch Verify and release workflow.

### Owner traffic analytics
Migration 0007 adds traffic and two indexes. The dashboard loads the report on demand at /dashboard#Analytics. Use the LinkedIn link button for tagged launch posts. Counts begin at deployment. Country comes from Cloudflare. Referrer classification, device and country are approximate. No visitor identity is inferred. Session estimates split across origins, sign-in changes and UTC midnight. Anonymous and signed-in events are intentionally separate. A view is a page open or workspace navigation, not a LinkedIn impression or a verified human click.
