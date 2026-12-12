# PULSE deployment

Production is https://pulse-8nd.pages.dev on the operator-confirmed Workers Free account. Pages project pulse connects to pulse-monitoring-engine using the ENGINE service binding. Its DB binding points to pulse-db (708831ef-58d9-40fd-8c1d-263a3e922c35). The scheduler uses one * * * * * trigger. The owner key is supplied separately.

## Release

Run npm ci, npm run build, npm test and npm run e2e (install the Playwright Chromium shell, or specify CHROMIUM_PATH). For the existing deployment, export the three Cloudflare release variables in .env.example, then run node scripts/release.mjs. Scope the deployment token to the PULSE account for Workers, Pages and D1 edits. The script validates the database identity, reapplies the idempotent initial schema, updates the engine, preserves the existing owner digest and publishes a Pages deployment. Review migration compatibility before adding schema changes. Reload /api/health, sign in and verify a recent scheduled row before declaring a release healthy.

The GitHub Actions workflow is manually dispatched. Set repository variables CLOUDFLARE_ACCOUNT_ID and PULSE_DB_ID plus the secret PULSE_CLOUDFLARE_TOKEN before choosing its publish option. The initial release used connected accounts. Verify available GitHub Actions minutes before dispatching a hosted job.

## Free limits checked 2026-12-07

Workers Free includes 100,000 requests/day, 10 ms CPU per invocation, 50 subrequests per invocation and five cron triggers per account. D1 Free includes 5 million rows read/day, 100,000 rows written/day and 5 GB of total storage. Pages Free permits 500 builds/month. These limits are shared with other applications. Index maintenance and retention deletes consume row writes. The Phase 1 budget leaves headroom and makes no 100-monitor capacity claim. Use D1 Metrics and Workers Analytics to inspect actual account usage.

- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/pages/platform/limits/

The custom domain pulse.youssefhrd.com is scheduled for Phase 4. At that stage, add it under the existing Pages project's Custom domains and follow the generated DNS instructions for that subdomain only.

## Phase 2B release

The existing workflow supports manual dispatch and a main-branch commit explicitly marked [pulse-release]. Both paths verify before publishing. Releases are serialized. The release script preflights the Phase 2A incident schema/indexes, checks all additive 0003 objects and its completion ledger, and refuses partial migration states. Migration 0003 preserves existing observations, sessions, monitor IDs and incident records. After migration the release reuses all existing bindings and adds HEADER_KEY only when absent and no stored ciphertext exists. Keep that secret through rollbacks and do not rerun historical SQL by hand. Existing authentication and Cloudflare account credentials serve their original roles.

## Phase 3 release gate
Verify branch CI before merging. Release validates migrations 0004/0005 object names, columns, indexes and ledger entries; partial schemas fail closed. Preserve existing HEADER_KEY and owner session bindings. Channels start disabled; configure only authorized sender/API key or bot token/chat ID through owner settings after release. Mocked acceptance is not evidence of real delivery. Verify production owner login and actual monitoring before reporting release complete.

Phase 3D uses the existing release workflow. It checks the migration ledger, notification and outbox uniqueness, the channel foreign key and index column order before publishing. New external channels default to disabled. Configure a restricted Resend sending key and authorized sender/recipient or a Telegram bot and authorized chat in Alert Settings. A queued test consumes the same attempt budget as an incident alert. Provider acceptance is recorded separately from recipient delivery confirmation.

## Accounts release
The release job checks 0006 schema objects and ledger before publishing. Retain HEADER_KEY. Never roll back to a pre-0006 Worker after enabling users because earlier queries do not isolate workspaces. Use forward fixes. Sign in with the original owner key, choose Users, create an invitation and share the link privately. No email is sent. Revoke unused or expired invites before inviting the same address again.

Migration 0007 is checked against sqlite_master and the migration ledger during release. Keep the Vercel CSP restricted to the exact Pages visit endpoint for cross-origin reporting. Verify the LinkedIn launch URL with utm_source=linkedin, then check Analytics in the owner workspace. No analytics vendor or new credentials required.
