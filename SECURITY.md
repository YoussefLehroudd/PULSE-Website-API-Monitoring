# Security model

The single owner authenticates with a machine-generated 256-bit key. Only its SHA-256 digest is bound as a Worker secret. Do not use a human password with this scheme. D1 stores hashes of opaque 12-hour session tokens. The host-only cookie uses Secure, HttpOnly, SameSite=Strict and Path=/. The API requires an exact Origin and JSON content type on mutations, limits request bodies, and throttles login attempts per hashed source IP and 15-minute window. Audit records cover configuration changes. No public registration or anonymous monitor execution is exposed.

Targets accept HTTP/HTTPS, a hostname and the protocol's standard port. Credentials, query strings, IP literals and local names are rejected. Redirects are returned for status validation and are never followed. All destinations resolve through a fixed HTTPS DNS resolver. Both A and AAAA results must contain only permitted public addresses. An eight-second deadline covers DNS and HTTP. For arbitrary hostnames, a TCP socket connects directly to a vetted numerical address. The HTTP Host header retains the hostname, and TLS requests hostname validation. DNS rebinding cannot change that numeric destination. Workers can restrict TCP egress to CDN edges and SNI support varies by origin; such targets may return a probe error even when a browser can reach them.

Known platform-controlled tenant names (one label on vercel.app or pages.dev, or two labels on workers.dev) and exact operator-trusted hostnames in TRUSTED_FETCH_HOSTS use public Worker fetch with no redirects or forwarded credentials. DNS preflight still applies. The provider or operator must control these DNS records. The production allowlist contains www.youssefhrd.com. No web UI can add trusted hostnames. Never add untrusted or wildcard DNS to this list. The Worker has no private-network or tunnel binding. The public fetch compatibility flag is enabled. The eight-second deadline covers DNS and HTTP. No probe reads the response body beyond the status line for a socket or headers for public fetch.

Headers containing secrets and response-body matching are outside Phase 1.

For key rotation, generate a fresh cryptographically random key, replace OWNER_KEY_HASH on the engine and clear the sessions table. Store the new key in a password manager. Keep Cloudflare credentials and test fixtures out of source control.

## Phase 2B request policy

Owner-configured header values are write-only. AES-256-GCM uses a fresh 96-bit IV and binds ciphertext to the exact monitor ID and canonical URL. HEADER_KEY is a Worker secret provisioned once on release. Losing it requires re-entry of stored headers. Existing ciphertext survives deploys. An endpoint change removes stored headers unless replacements are supplied. HTTPS and an explicit header-name allowlist are required; cookies, routing overrides, redirects, proxy headers and arbitrary methods are disallowed.

POST sends an empty body, requires owner acknowledgement on every save and is limited to deployment-trusted exact HTTPS hostnames with a minimum five-minute interval between executions. All methods retain DNS checks, leases, timeouts and the global budget. Text and JSON assertions inspect up to 16 KiB on native public fetch transports. Pinned TCP targets support status and headers; body inspection is rejected at configuration time. Timeouts and oversize responses remain inconclusive. JSON accepts a valid document ($) or an existing own-property path. No response body or request header value is written to logs, check history, or API responses.

Registry queries use a fixed Verisign RDAP destination for .com and .net with a bounded payload, no redirects and a daily cache. Registry expiration describes the registered domain, not a subdomain. Certificate expiry and peer certificate dates are unavailable from the current probe API. A verified HTTPS response demonstrates successful TLS at check time.

Favicons are optional and fetched only from native-fetch HTTPS hosts with fresh public DNS checks. Icons have a separate 20-request daily cap, a 32 KiB ceiling, PNG/ICO signature checks, and no forwarded credentials. Missing or unsuitable images fall back to service initials. Browser delivery requires an owner session.

## Notification delivery
Owner session and origin checks protect channel APIs. AES-GCM credentials use the existing HEADER_KEY with channel-specific associated data; neither token nor destination is returned. Fixed HTTPS provider endpoints reject redirects. Provider errors are sanitized. Resend retries use stable idempotency keys; Telegram retries explicit 429 only and fails closed on uncertain outcomes, including expired leases. In-flight sends cannot be revoked. Each channel has 50 attempts per UTC day; test requests are limited to one per five-minute window.

Provider POST requests use fixed HTTPS endpoints with manual redirect handling. A redirect is terminal and its destination never receives credentials. An ambiguous Telegram outcome is terminal even if more expired leases exist than can be cleaned up in one pass. CI gates release on the full npm audit at high severity, including the local Workers emulator.
