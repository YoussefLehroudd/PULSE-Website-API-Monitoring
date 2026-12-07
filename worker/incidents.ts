// Conservative classification: a transport failure cannot prove an origin outage.
export function classify(r: {ok: boolean; code: number | null}) {
  return r.ok ? "pass" : r.code === null ? "unknown" : "http_failure";
}
export function transition(r: {ok:boolean;code:number|null;ms:number|null}, m: {slow:number;confirmed_failures:number;confirmed_failure_at:number|null}, at:number) {
  const classification = classify(r);
  const failures = classification === "http_failure" ? m.confirmed_failures + 1 : 0;
  const first = failures ? m.confirmed_failure_at ?? at : null;
  const status = classification === "unknown" ? "unknown" : r.ok ? (r.ms !== null && r.ms > m.slow ? "degraded" : "online") : failures >= 2 ? "down" : "verifying";
  return {classification, failures, first, status};
}
