// Conservative classification: a transport failure cannot prove an origin outage.
export function classify(r: {
  ok: boolean;
  code: number | null;
  classification?: string;
}) {
  return r.classification === "content_failure"
    ? "content_failure"
    : r.ok
      ? "pass"
      : r.code === null
        ? "unknown"
        : "http_failure";
}
export function transition(
  r: { ok: boolean; code: number | null; ms: number | null },
  m: {
    slow: number;
    confirmed_failures: number;
    confirmed_failure_at: number | null;
    failures_needed?: number;
  },
  at: number,
) {
  const classification = classify(r);
  const failures = ["content_failure", "http_failure"].includes(classification)
    ? m.confirmed_failures + 1
    : 0;
  const first = failures ? (m.confirmed_failure_at ?? at) : null;
  const status =
    classification === "unknown"
      ? "unknown"
      : r.ok
        ? r.ms !== null && r.ms > m.slow
          ? "degraded"
          : "online"
        : failures >= (m.failures_needed ?? 2)
          ? "down"
          : "verifying";
  return { classification, failures, first, status };
}
