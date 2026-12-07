import { useEffect, useState } from "react";
import { LineChart, Line, ResponsiveContainer, XAxis, Tooltip } from "recharts";
import { api } from "./api";
import type { Check, Monitor } from "../shared/schema";
type Context = {
  https: string;
  domain: string;
  expires: number | null;
  warning_days: number;
  incidents: {
    id: number;
    started: number;
    resolved: number | null;
    reason: string;
  }[];
};
export function MonitorEvidence({ m, rows }: { m: Monitor; rows: Check[] }) {
  const [context, set] = useState<Context | null>(null),
    [error, err] = useState("");
  useEffect(() => {
    let alive = true;
    api<Context>("monitor-context/" + m.id)
      .then((v) => alive && set(v))
      .catch((e) => alive && err(e.message));
    return () => {
      alive = false;
    };
  }, [m.id, m.checked]);
  const times = rows
    .flatMap((r) => (r.ms === null ? [] : [r.ms]))
    .sort((a, b) => a - b);
  const eligible = rows.filter(
    (r) => !r.maintenance && r.classification !== "unknown" && r.code !== null,
  );
  const statuses = new Map<number, number>();
  for (const r of rows)
    if (r.code !== null) statuses.set(r.code, (statuses.get(r.code) ?? 0) + 1);
  const points = [...rows]
    .reverse()
    .map((r) => ({ ...r, time: new Date(r.at * 1000).toLocaleTimeString() }));
  const days =
    context?.expires == null
      ? null
      : Math.ceil((context.expires - Date.now() / 1000) / 86400);
  return (
    <>
      <h3>
        Observation history <em>{rows.length}</em>
      </h3>
      <small>Latest {rows.length} observations · measured latency</small>
      <div className="microStats">
        {[
          ["Min", times[0]],
          [
            "Mean",
            times.length
              ? Math.round(times.reduce((a, b) => a + b, 0) / times.length)
              : null,
          ],
          ["P95", times[Math.ceil(times.length * 0.95) - 1]],
          ["Max", times.at(-1)],
        ].map(([label, n]) => (
          <div key={label}>
            <small>{label}</small>
            <b>{n == null ? "—" : n + " ms"}</b>
          </div>
        ))}
      </div>
      {times.length > 0 && (
        <ResponsiveContainer width="100%" height={100}>
          <LineChart data={points}>
            <XAxis dataKey="time" hide />
            <Tooltip
              contentStyle={{
                background: "var(--panel)",
                borderColor: "var(--border)",
              }}
            />
            <Line
              dataKey="ms"
              stroke="var(--accent)"
              dot={points.length < 3}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
      <small>
        Availability ·{" "}
        {eligible.length
          ? (
              (100 * eligible.filter((r) => r.ok).length) /
              eligible.length
            ).toFixed(2) + "%"
          : "—"}
      </small>
      <div className="segments">
        {points.map((r) => (
          <span
            key={r.id}
            title={
              r.time +
              " · " +
              (r.maintenance ? "maintenance" : r.classification)
            }
            className={
              r.maintenance || r.classification === "unknown"
                ? ""
                : r.ok
                  ? "pass"
                  : "fail"
            }
          />
        ))}
      </div>
      <div className="tags">
        {[...statuses].map(([code, n]) => (
          <code key={code}>
            HTTP {code} × {n}
          </code>
        ))}
      </div>
      <details>
        <summary>Transport & domain</summary>
        {error && <p role="alert">{error}</p>}
        {context && (
          <div className="detailGrid">
            <div>
              <small>HTTPS</small>
              {context.https}
            </div>
            <div>
              <small>Certificate expiry</small>Unavailable from probe
            </div>
            <div>
              <small>Registry · {context.domain}</small>
              {context.expires
                ? new Date(context.expires * 1000).toLocaleDateString()
                : "Expiration unavailable"}
            </div>
            <div>
              <small>Domain validity</small>
              <span
                className={
                  days !== null && days <= context.warning_days ? "danger" : ""
                }
              >
                {days === null
                  ? "—"
                  : days + " days · warn at " + context.warning_days}
              </span>
            </div>
          </div>
        )}
      </details>
      <details>
        <summary>Incident history ({context?.incidents.length ?? "…"})</summary>
        {context?.incidents.map((i) => (
          <div className="row" key={i.id}>
            <b>{i.reason}</b>
            <small>
              {new Date(i.started * 1000).toLocaleString()} ·{" "}
              {i.resolved ? "Resolved" : "Active"}
            </small>
          </div>
        ))}
      </details>
    </>
  );
}
