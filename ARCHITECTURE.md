# Phase 1 architecture

Pages serves immutable Vite assets. Only /api/* requests enter a Pages Function, which forwards the original request through the private ENGINE service binding. Hono handles owner sessions and monitor configuration. No browser contacts D1 directly. One cron invokes the engine every minute independently of the web application.

## Execution

A due-time index selects up to three monitors per tick, with at most two in flight. A conditional UPDATE atomically acquires a 40-second lease. Manual runs share this mechanism and enforce a 15-second minimum spacing. An expiring daily counter reserves one observation before network I/O. First failure becomes verifying and is due again in one minute. A subsequent failure becomes down. A successful response restores online or degraded according to the latency threshold. Pause, edit and delete invalidate in-flight results through a lease token checked in the final transaction.

## Statistics

One D1 batch stores the observation, updates UTC hourly and daily counters, and schedules the next run. Availability is passed observations divided by all completed observations. Latency measures elapsed time through the HTTP status line or response headers, including DNS and TLS. The average excludes checks without an HTTP response. Dashboard windows use the current UTC hour/day and preceding calendar buckets. Recent activity is the latest 30 observations. Detailed history keeps the latest 100 per monitor visible and approximately 30 days stored, with bounded cleanup every ten minutes. Daily aggregates persist across raw-data cleanup. Deleting a monitor cascades to its statistics.

## Capacity

The workspace accepts 20 definitions and up to 2,880 planned observations daily (ten five-minute services). Paused definitions reserve capacity so they can resume safely. Manual checks and verification retries share the hard 3,600 daily reservation ceiling. At exhaustion a due monitor is deferred until the next UTC day. Ignored or missed slots never queue an unbounded backlog. Account-wide usage by other projects is outside this reservation. Free-tier exhaustion can interrupt monitoring.

## Phase 2B

Opening and recovery thresholds are configurable per monitor (one to six consecutive qualifying observations). Incorrect response content is a confirmed check failure. Transport uncertainty, inspection limits and resolver restrictions are inconclusive. Excessive response latency degrades an otherwise successful check.

Maintenance targets are a snapshot of selected monitors and group members at scheduling time. All times are UTC instants with local entry/display. The half-open interval [start,end) uses check start time. During maintenance, checks continue, raw samples retain their classifications, and the engine suppresses incident transitions and clears confirmation streaks. Existing incidents remain open. Planned observations contribute neither passes nor failures to availability. Response times remain real measurements during maintenance. Hourly/daily totals retain separate planned and inconclusive counts; historical aggregates preserve their original Phase 2A interpretation.

Group statistics cover 30 UTC calendar days for current members. Detail distributions, nearest-rank p95, min/max/mean and availability strips use up to 100 recent observations; missing response times have no numeric value. Registry lookups run on demand, behind owner authentication, at most once per domain/day and 20 lookups per workspace/day. No additional scheduler is used.

## Phase 3 notifications
Confirmed transitions persist inbox and unique event/channel outbox entries in the observation batch. Existing cron drains at most two jobs per invocation after monitoring, with lease-based claims, four attempts, one-hour expiry and 90-day terminal history. Channel revisions invalidate queued deliveries after settings changes. Provider calls are separate from monitoring capacity; no new cron or paid queue is required.

### Phase 3D delivery and dashboard

The cron dispatcher claims at most two jobs per pass. A pending job can be claimed once with a conditional update. After a lease expires only email is eligible for replay. Its delivery ID supplies the same Resend idempotency key on every attempt. Telegram leases with unknown outcomes are retired in batches of ten. The overview reads incident counts and project groups in its existing D1 batch.

## Accounts
The authenticated session chooses the workspace. The owner manages up to 20 invited accounts. Member-owned monitors, maintenance and groups use a server-assigned account column. Derived metrics and incidents follow the monitor. Member events and preferences are isolated from the owner outbox. Suspension stops scheduling without deleting data. The shared quotas remain in force. Each member may create two monitors (GET/HEAD, minimum five minutes), attempt 20 manual checks and issue 100 mutation requests per UTC day. Invites and suspended accounts still consume capacity.

The Vercel landing page sends a credential-free simple POST to the Pages /api/visit route. Workspace views stay same-origin. Migration 0007 limits storage through indexed admission queries in the Worker (1,500 events per UTC day globally, 20 per session per minute). The existing cron removes up to 32 expired records every ten minutes after 30 days. Analytics is best effort and shares provider limits. Reports run only on demand.
