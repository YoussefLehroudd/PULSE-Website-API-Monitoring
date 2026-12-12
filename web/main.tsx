import { ServiceHealth } from "./service-health";
import {
  PanelLeft,
  RefreshCw,
  CalendarDays,
  ChartSpline,
  Pencil,
  Trash2,
  Play,
  Pause,
  ArrowUpRight,
  TriangleAlert,
  ListFilter,
  ArrowDownUp,
  FolderOpen,
  CircleCheck,
  CircleDashed,
  Clock,
  UserRound,
  ChevronDown,
  Save,
  Zap,
} from "lucide-react";
import { api } from "./api";
import {
  NotificationBell,
  NotificationCenter,
  AlertSettings,
  useInbox,
} from "./notifications";
import { Bell, Settings2, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { Groups, Maintenance } from "./organization";
import { MonitorEvidence } from "./monitor-evidence";
import { CalendarClock } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowRight,
  Check,
  ChevronRight,
  Clock3,
  Globe2,
  LayoutDashboard,
  LogOut,
  MonitorDot,
  Moon,
  Plus,
  Radio,
  Search,
  Sun,
  Timer,
  X,
} from "lucide-react";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  Monitor,
  Overview,
  Settings,
  Check as Observation,
} from "../shared/schema";
import "./style.css";
import "./workspace.css";
import { periods, Availability } from "./availability";
const stamp = (n: number | null) =>
  n ? new Date(n * 1000).toLocaleString() : "Awaiting check";
function ServiceMark({ m }: { m: Monitor }) {
  const [failed, hide] = useState(false);
  return (
    <span className="serviceGlyph">
      {m.name.slice(0, 2).toUpperCase()}
      {!failed && (
        <img
          loading="lazy"
          alt=""
          src={"/api/favicon/" + m.id}
          onError={() => hide(true)}
        />
      )}
    </span>
  );
}
function Brand() {
  return (
    <a href="/" className="brand" aria-label="PULSE home">
      <img src="/pulse.svg" alt="" />
      PULSE
    </a>
  );
}
function Login({ done }: { done: () => void }) {
  const [key, set] = useState(""),
    [visible, reveal] = useState(false),
    [error, err] = useState(""),
    [busy, wait] = useState(false);
  return (
    <main className="login ownerLogin">
      <section>
        <Brand />
        <div className="loginMark">
          <ShieldCheck size={22} />
        </div>
        <h1>Owner sign-in</h1>
        <p>Enter your access key to open the workspace.</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            try {
              await api("login", "POST", { key });
              done();
            } catch (e) {
              err((e as Error).message);
            } finally {
              wait(false);
            }
          }}
        >
          <label>
            Owner access key
            <span className="secretField">
              <input
                aria-label="Owner access key"
                autoFocus
                required
                type={visible ? "text" : "password"}
                autoComplete="current-password"
                value={key}
                onChange={(e) => {
                  set(e.target.value);
                  err("");
                }}
              />
              <button
                type="button"
                aria-label={visible ? "Hide key" : "Show key"}
                aria-pressed={visible}
                onClick={() => reveal(!visible)}
              >
                {visible ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </span>
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? "Opening workspace…" : "Open workspace"}{" "}
            <ArrowRight size={16} />
          </button>
        </form>
      </section>
    </main>
  );
}
function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef(document.activeElement);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    const previous = opener.current;
    return () => {
      d.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog aria-label={title} ref={ref} onCancel={close}>
      <header>
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X size={16} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
const defaults: Settings = {
  name: "",
  url: "",
  interval: 5,
  method: "GET",
  expected: 200,
  slow: 1500,
};
function Editor({
  item,
  groups,
  close,
  done,
}: {
  item: Partial<Monitor>;
  groups: Overview["groups"];
  close: () => void;
  done: () => void;
}) {
  const [v, set] = useState({ ...defaults, ...item }),
    [headers, writeHeaders] = useState(""),
    [postConsent, consent] = useState(false),
    [error, err] = useState(""),
    [busy, wait] = useState(false);
  return (
    <Dialog title={item.id ? "Edit monitor" : "New monitor"} close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          try {
            await api(
              "monitors" + (item.id ? "/" + item.id : ""),
              item.id ? "PUT" : "POST",
              {
                ...v,
                authorize_post: postConsent,
                ...(headers.trim() ? { headers: JSON.parse(headers) } : {}),
              },
            );
            done();
          } catch (e) {
            err((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        <label>
          Service name
          <input
            autoFocus
            maxLength={64}
            required
            value={v.name}
            onChange={(e) => set({ ...v, name: e.target.value })}
            placeholder="Portfolio"
          />
        </label>
        <label>
          Public endpoint
          <input
            type="url"
            required
            value={v.url}
            onChange={(e) => set({ ...v, url: e.target.value })}
            placeholder="https://www.example.com/health"
          />
        </label>
        <div className="pair">
          <label>
            Method
            <select
              value={v.method}
              onChange={(e) =>
                set({ ...v, method: e.target.value as Settings["method"] })
              }
            >
              <option>GET</option>
              <option>HEAD</option>
              <option>POST</option>
            </select>
          </label>
          <label>
            Interval
            <select
              value={v.interval}
              onChange={(e) =>
                set({ ...v, interval: +e.target.value as Settings["interval"] })
              }
            >
              {[1, 5, 10, 15, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {n} min
                </option>
              ))}
            </select>
          </label>
          <label>
            Expected HTTP status
            <input
              required
              type="number"
              min={200}
              max={599}
              value={v.expected}
              onChange={(e) => set({ ...v, expected: +e.target.value })}
            />
          </label>
          <label>
            Slow above (ms)
            <input
              required
              type="number"
              min={50}
              max={30000}
              value={v.slow}
              onChange={(e) => set({ ...v, slow: +e.target.value })}
            />
          </label>
        </div>
        {v.method === "POST" && (
          <label className="tick">
            <input
              type="checkbox"
              required
              checked={postConsent}
              onChange={(e) => consent(e.target.checked)}
            />
            I authorize recurring empty POST requests to this HTTPS endpoint.
          </label>
        )}
        <div className="pair">
          <label>
            Project group
            <select
              value={v.group_id ?? ""}
              onChange={(e) => set({ ...v, group_id: e.target.value || null })}
            >
              <option value="">Ungrouped</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tags
            <input
              value={v.tags ?? ""}
              placeholder="api, production"
              onChange={(e) => set({ ...v, tags: e.target.value })}
            />
          </label>
        </div>
        <details className="advanced">
          <summary>Advanced check settings</summary>
          <div className="pair">
            {(
              [
                ["timeout_ms", "Timeout (ms)", 8000, 500, 12000],
                ["failures_needed", "Failures to confirm", 2, 1, 6],
                ["recoveries_needed", "Passes to recover", 2, 1, 6],
                ["warning_days", "Domain warning (days)", 30, 1, 180],
              ] as const
            ).map(([k, label, def, min, max]) => (
              <label key={k}>
                {label}
                <input
                  type="number"
                  min={min}
                  max={max}
                  value={v[k] ?? def}
                  onChange={(e) => set({ ...v, [k]: +e.target.value })}
                />
              </label>
            ))}
          </div>
          <label>
            Expected text
            <input
              maxLength={256}
              value={v.expect_text ?? ""}
              onChange={(e) => set({ ...v, expect_text: e.target.value })}
            />
          </label>
          <label>
            Required JSON path
            <input
              placeholder="$ for valid JSON, or status.ready"
              value={v.json_rule ?? ""}
              onChange={(e) => set({ ...v, json_rule: e.target.value })}
            />
          </label>
          <label>
            Private headers (JSON)
            <input
              type="password"
              autoComplete="new-password"
              value={headers}
              placeholder={
                v.has_headers
                  ? "Stored · enter {} to remove"
                  : '{"Authorization":"Bearer …"}'
              }
              onChange={(e) => writeHeaders(e.target.value)}
            />
          </label>
          <small>
            HTTPS only. Supports Authorization, Accept, Accept-Language,
            X-Api-Key, X-Client-Id, X-Request-Id and X-Monitor-*.
          </small>
        </details>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          <Save size={15} /> Save monitor
        </button>
      </form>
    </Dialog>
  );
}
const badge = (m: Monitor) => (
  <span
    className={
      "badge " +
      (m.paused ? "paused" : m.maintenance_active ? "maintenance" : m.status)
    }
  >
    {m.paused ? "paused" : m.maintenance_active ? "maintenance" : m.status}
  </span>
);
function Observations({ rows }: { rows: Observation[] }) {
  return rows.length ? (
    <div>
      {rows.map((r) => (
        <div className="row observation" key={r.id}>
          <span
            className={
              "checkGlyph " +
              (r.maintenance || r.code == null
                ? "unknown"
                : r.ok
                  ? "online"
                  : "down")
            }
          >
            {r.maintenance ? (
              <Clock size={16} />
            ) : r.code == null ? (
              <CircleDashed size={16} />
            ) : r.ok ? (
              <CircleCheck size={16} />
            ) : (
              <TriangleAlert size={16} />
            )}
          </span>
          <div className="grow">
            <b>
              {r.name ??
                (r.ok
                  ? "Check passed"
                  : r.code === null
                    ? "Inconclusive probe"
                    : "HTTP check failed")}
            </b>
            <small>{stamp(r.at)}</small>
          </div>
          <code
            className={
              r.maintenance || r.code === null
                ? "unknown"
                : r.ok
                  ? "online"
                  : "down"
            }
          >
            {(r.maintenance ? "Maintenance · " : "") +
              (r.error ?? "HTTP " + r.code)}
          </code>
          <span>{r.ms === null ? "—" : r.ms + " ms"}</span>
        </div>
      ))}
    </div>
  ) : (
    <div className="empty">
      Check results will appear here after the first run.
    </div>
  );
}
function Details({
  m,
  close,
  edit,
  refresh,
  toast,
}: {
  m: Monitor;
  close: () => void;
  edit: () => void;
  refresh: () => Promise<void>;
  toast: (s: string) => void;
}) {
  const [rows, set] = useState<Observation[]>([]),
    [busy, wait] = useState(false),
    [error, err] = useState(""),
    [deleting, confirm] = useState(false);
  useEffect(() => {
    let active = true;
    api<Observation[]>("monitors/" + m.id + "/history")
      .then((v) => active && set(v))
      .catch((e) => active && err(e.message));
    return () => {
      active = false;
    };
  }, [m.id, m.checked]);
  async function act(method: string, path: string, body?: unknown) {
    wait(true);
    err("");
    try {
      await api("monitors/" + m.id + path, method, body);
      await refresh();
      toast("Monitor updated");
      if (method === "DELETE") close();
    } catch (e) {
      err((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog title={m.name} close={close}>
      {badge(m)}
      <p className="url">{m.url}</p>
      <div className="detailGrid">
        {Object.entries({
          "Last check": stamp(m.checked),
          "Next check": m.paused ? "Paused" : stamp(m.due),
          "HTTP status": m.code ?? "—",
          "Response time": m.ms === null ? "—" : m.ms + " ms",
          Schedule: m.interval + " min",
          Request: m.method + " · expects " + m.expected,
          Timeout: (m.timeout_ms ?? 8000) + " ms",
          Thresholds:
            (m.failures_needed ?? 2) +
            " failures / " +
            (m.recoveries_needed ?? 2) +
            " passes",
          Assertions:
            [m.expect_text ? "text" : "", m.json_rule ? "JSON" : ""]
              .filter(Boolean)
              .join(" + ") || "HTTP status",
        }).map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <div className="actions">
        <button
          disabled={busy || !!m.paused}
          onClick={() => act("POST", "/check")}
        >
          <Zap size={15} /> Run check
        </button>
        <button
          disabled={busy}
          onClick={() => act("PATCH", "", { paused: !m.paused })}
        >
          {m.paused ? <Play size={15} /> : <Pause size={15} />}
          {m.paused ? "Resume" : "Pause"}
        </button>
        <button onClick={edit}>
          <Pencil size={15} />
          Edit
        </button>
        <button
          className="danger"
          disabled={busy}
          onClick={() => (deleting ? act("DELETE", "") : confirm(true))}
        >
          <Trash2 size={15} />
          {deleting ? "Confirm deletion" : "Delete"}
        </button>
      </div>
      {deleting && <small>Deletion also removes this monitor’s history.</small>}
      {error && <p role="alert">{error}</p>}
      <MonitorEvidence m={m} rows={rows} />
      <h3>Recent checks</h3>
      <Observations rows={rows} />
    </Dialog>
  );
}
type Incident = {
  id: number;
  monitor_name: string;
  started: number;
  detected: number;
  resolved: number | null;
  reason: string;
  recovery_count: number;
};
type IncidentEvent = {
  id: number;
  at: number;
  kind: string;
  detail: string | null;
};
function Incidents() {
  const [state, setState] = useState("all");
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<Incident[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, refresh] = useState(0);
  const [selected, select] = useState<number | null>(null);
  const [detail, setDetail] = useState<{
    incident: Incident;
    events: IncidentEvent[];
  } | null>(null);
  const [detailError, setDetailError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    api<Incident[]>("incidents?state=" + state)
      .then((v) => {
        if (active) setRows(v);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [state, revision]);
  useEffect(() => {
    if (selected === null) return;
    let active = true;
    setDetail(null);
    setDetailError("");
    api<{ incident: Incident; events: IncidentEvent[] }>(
      "incidents/" + selected,
    )
      .then((v) => {
        if (active) setDetail(v);
      })
      .catch((e) => {
        if (active) setDetailError(e.message);
      });
    return () => {
      active = false;
    };
  }, [selected, revision]);
  const filtered = rows.filter((r) =>
    (r.monitor_name + " " + r.reason)
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const duration = (r: Incident) => {
    const seconds = Math.max(
      0,
      (r.resolved ?? Math.floor(Date.now() / 1000)) - r.started,
    );
    return (
      Math.floor(seconds / 3600) +
      "h " +
      Math.floor((seconds % 3600) / 60) +
      "m " +
      (seconds % 60) +
      "s"
    );
  };
  return (
    <section className="panel">
      <header>
        <h2>
          <Activity size={17} /> Incident history
        </h2>
        <div className="filters">
          <label>
            <Search size={14} />
            <input
              aria-label="Search incidents"
              placeholder="Search incidents"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            aria-label="Incident state"
            value={state}
            onChange={(e) => setState(e.target.value)}
          >
            <option value="all">All incidents</option>
            <option value="active">Active</option>
            <option value="resolved">Resolved</option>
          </select>
          <button onClick={() => refresh((n) => n + 1)}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </header>
      {loading ? (
        <div className="empty" role="status">
          Loading incidents…
        </div>
      ) : error ? (
        <div className="empty" role="alert">
          {error}
        </div>
      ) : filtered.length ? (
        filtered.map((r) => (
          <button
            className="row incidentLine"
            key={r.id}
            onClick={() => select(r.id)}
          >
            <Activity size={17} />
            <div className="grow">
              <b>{r.monitor_name}</b>
              <small>
                {r.reason} · {stamp(r.detected)}
              </small>
            </div>
            <span
              className={
                "badge " +
                (r.resolved !== null
                  ? "online"
                  : r.recovery_count
                    ? "verifying"
                    : "down")
              }
            >
              {r.resolved !== null
                ? "Resolved"
                : r.recovery_count
                  ? "Recovering"
                  : "Active"}
            </span>
            <code>{duration(r)}</code>
            <ChevronRight size={15} />
          </button>
        ))
      ) : (
        <div className="empty">
          <CircleCheck size={25} />
          {query ? "No matching incidents" : "No incidents in this view"}
        </div>
      )}
      {selected !== null && (
        <Dialog
          title={detail?.incident.monitor_name ?? "Incident details"}
          close={() => select(null)}
        >
          {detailError ? (
            <p role="alert">{detailError}</p>
          ) : !detail ? (
            <p role="status">Loading timeline…</p>
          ) : (
            <>
              <div className="detailGrid">
                <div>
                  <small>First failed check</small>
                  <b>{stamp(detail.incident.started)}</b>
                </div>
                <div>
                  <small>Detected</small>
                  <b>{stamp(detail.incident.detected)}</b>
                </div>
                <div>
                  <small>Resolved</small>
                  <b>
                    {detail.incident.resolved === null
                      ? "Not resolved"
                      : stamp(detail.incident.resolved)}
                  </b>
                </div>
                <div>
                  <small>Observed incident duration</small>
                  <b>{duration(detail.incident)}</b>
                </div>
              </div>
              <p>{detail.incident.reason}</p>
              <h3>Timeline</h3>
              {detail.events.map((e) => (
                <div className="row timelineEvent" key={e.id}>
                  <Clock3 size={15} />
                  <div className="grow">
                    <b>{e.kind.replaceAll("_", " ")}</b>
                    <small>
                      {stamp(e.at)}
                      {e.detail ? " · " + e.detail : ""}
                    </small>
                  </div>
                </div>
              ))}
            </>
          )}
        </Dialog>
      )}
    </section>
  );
}
const nav = [
  ["Overview", LayoutDashboard],
  ["Monitors", MonitorDot],
  ["Activity", Activity],
  ["Incidents", TriangleAlert],
  ["Groups", FolderOpen],
  ["Maintenance", CalendarClock],
  ["Notifications", Bell],
  ["Alert Settings", Settings2],
] as const;
function currentPage() {
  return (
    nav.find(
      ([name]) => "#" + encodeURIComponent(name) === location.hash,
    )?.[0] ?? "Overview"
  );
}
function App() {
  const [auth, sign] = useState<boolean | null>(null),
    [data, set] = useState<Overview | null>(null),
    [days, range] = useState(1),
    [page, view] = useState(currentPage),
    [collapsed, collapse] = useState(localStorage.sidebar === "compact"),
    [drawer, showDrawer] = useState(false),
    [light, theme] = useState(localStorage.theme === "light"),
    [editor, edit] = useState<Partial<Monitor> | null>(null),
    [selected, select] = useState(""),
    [filter, search] = useState(""),
    [group, groupBy] = useState(""),
    [sort, sortBy] = useState("name"),
    [selection, choose] = useState<string[]>([]),
    [status, filterStatus] = useState("all"),
    [error, err] = useState(""),
    [message, toast] = useState("");
  const drawerRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = drawerRef.current;
    if (drawer && dialog) dialog.showModal();
    else dialog?.close();
    const closeOnResize = () => {
      if (innerWidth > 800) showDrawer(false);
    };
    window.addEventListener("resize", closeOnResize);
    return () => window.removeEventListener("resize", closeOnResize);
  }, [drawer]);
  const inbox = useInbox(auth === true, data);
  const [refreshing, setRefreshing] = useState(false);
  const generation = useRef(0);
  async function refresh() {
    const ticket = ++generation.current;
    try {
      const v = await api<Overview>("overview?days=" + days);
      if (ticket === generation.current) {
        set(v);
        sign(true);
        err("");
      }
    } catch (e) {
      if (ticket === generation.current) err((e as Error).message);
    }
  }
  useEffect(() => {
    const out = () => {
      generation.current++;
      sign(false);
      set(null);
      select("");
      edit(null);
      err("");
    };
    window.addEventListener("signed-out", out);
    return () => window.removeEventListener("signed-out", out);
  }, []);
  useEffect(() => {
    if (auth === false) return;
    void refresh();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 60000);
    return () => {
      clearInterval(t);
      generation.current++;
    };
  }, [days, auth]);
  useEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    localStorage.theme = light ? "light" : "dark";
  }, [light]);
  useEffect(() => {
    const go = () => view(currentPage());
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => toast(""), 3200);
      return () => clearTimeout(t);
    }
  }, [message]);
  if (auth === false) return <Login done={() => sign(true)} />;
  if (!data)
    return (
      <main className="login">
        <section>
          <Brand />
          <p role="status">{error || "Loading workspace…"}</p>
          {error ? (
            <button onClick={refresh}>Retry</button>
          ) : (
            <div className="skeleton" />
          )}
        </section>
      </main>
    );
  const monitors = data.monitors,
    current = monitors.find((m) => m.id === selected),
    sum = (key: "total" | "passed" | "latency" | "measured") =>
      data.series.reduce((n, b) => n + b[key], 0);
  const total = sum("total"),
    passed = sum("passed"),
    measured = sum("measured"),
    active = monitors.filter((m) => !m.paused),
    visible = monitors
      .filter(
        (m) =>
          (
            m.name +
            " " +
            m.url +
            " " +
            (m.tags ?? "") +
            " " +
            (data.groups.find((g) => g.id === m.group_id)?.name ?? "")
          )
            .toLowerCase()
            .includes(filter.toLowerCase()) &&
          (!group || (m.group_id ?? "-") === group) &&
          (status === "all" ||
            (m.paused
              ? "paused"
              : m.maintenance_active
                ? "maintenance"
                : m.status) === status),
      )
      .sort((a, b) =>
        sort === "latency"
          ? (b.ms ?? -1) - (a.ms ?? -1)
          : sort === "status"
            ? a.status.localeCompare(b.status)
            : a.name.localeCompare(b.name),
      );
  const series = periods(data.series, days);
  const healthy =
    active.length > 0 &&
    !data.activeIncidents &&
    active.every((m) => m.status === "online" && !m.maintenance_active);
  const HealthIcon = healthy
    ? CircleCheck
    : data.activeIncidents
      ? TriangleAlert
      : CircleDashed;
  const statusText = healthy
    ? "All services operational"
    : data.activeIncidents
      ? data.activeIncidents +
        " active incident" +
        (data.activeIncidents === 1 ? "" : "s")
      : active.length
        ? "Monitoring " +
          active.length +
          " active service" +
          (active.length === 1 ? "" : "s")
        : "Awaiting active services";
  return (
    <div className={"shell " + (collapsed ? "compact" : "")}>
      <aside>
        <Brand />
        <small className="sectionLabel">Monitoring</small>
        <nav aria-label="Workspace">
          {nav.map(([name, Icon]) => (
            <React.Fragment key={name}>
              {name === "Notifications" && (
                <small className="sectionLabel navGroup">Alerts</small>
              )}
              <a
                key={name}
                href={"#" + name}
                aria-label={name}
                title={name}
                aria-current={page === name ? "page" : undefined}
                className={page === name ? "chosen" : ""}
              >
                <Icon size={18} />
                <span>{name}</span>
                {name === "Monitors" && (
                  <span className="navCount">{monitors.length}</span>
                )}
                {name === "Incidents" && !!data.activeIncidents && (
                  <span className="navCount danger">
                    {data.activeIncidents}
                  </span>
                )}
              </a>
            </React.Fragment>
          ))}
        </nav>
        <footer>
          <button
            aria-label={light ? "Dark theme" : "Light theme"}
            title={light ? "Dark theme" : "Light theme"}
            onClick={() => theme(!light)}
          >
            {light ? <Moon /> : <Sun />}
            <span>{light ? "Dark" : "Light"} theme</span>
          </button>
          <button
            aria-label="Sign out"
            title="Sign out"
            onClick={async () => {
              try {
                await api("logout", "POST");
                sign(false);
                set(null);
              } catch (e) {
                err((e as Error).message);
              }
            }}
          >
            <LogOut />
            <span>Sign out</span>
          </button>
        </footer>
      </aside>
      <dialog
        className="mobileDrawer"
        ref={drawerRef}
        aria-label="Workspace menu"
        onCancel={() => showDrawer(false)}
      >
        <header>
          <Brand />
          <button
            aria-label="Close navigation"
            onClick={() => showDrawer(false)}
          >
            <X size={18} />
          </button>
        </header>
        <nav aria-label="Pages">
          {nav.map(([name, Icon]) => (
            <a
              key={name}
              href={"#" + name}
              className={page === name ? "chosen" : ""}
              onClick={() => showDrawer(false)}
            >
              <Icon size={17} />
              {name}
            </a>
          ))}
        </nav>
        <button onClick={() => theme(!light)}>
          {light ? "Dark" : "Light"} theme
        </button>
      </dialog>
      <main className="content">
        <div className="top">
          <button
            aria-label="Toggle navigation"
            aria-expanded={window.innerWidth <= 800 ? drawer : !collapsed}
            onClick={() => {
              if (window.innerWidth <= 800) {
                showDrawer(true);
                return;
              }
              localStorage.sidebar = collapsed ? "expanded" : "compact";
              collapse(!collapsed);
            }}
          >
            <PanelLeft size={18} />
          </button>
          <a className="homeLink" href="/">
            PULSE
          </a>
          <span>Workspace</span>
          <ChevronRight size={14} />
          <b>{page}</b>
          <div className="toolbar">
            <button
              className={refreshing ? "syncing" : ""}
              aria-label="Refresh workspace"
              title="Refresh workspace"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await refresh();
                } finally {
                  setRefreshing(false);
                }
              }}
            >
              <RefreshCw size={17} />
            </button>
            <NotificationBell state={inbox} />
          </div>
          <div className="account">
            <button
              className="owner"
              popoverTarget="account-menu"
              aria-label="Owner account"
            >
              <span className="avatar">
                <UserRound size={17} />
              </span>
              Owner
              <ChevronDown size={14} />
            </button>
            <div popover="auto" id="account-menu">
              <b>Owner workspace</b>
              <a
                href="#Alert Settings"
                onClick={() =>
                  document.getElementById("account-menu")?.hidePopover()
                }
              >
                Alert settings
              </a>
              <button
                onClick={async () => {
                  try {
                    await api("logout", "POST");
                    sign(false);
                    set(null);
                  } catch (e) {
                    err((e as Error).message);
                  }
                }}
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
        <div className="canvas" data-page={page} key={page}>
          <header className="heading">
            <div>
              <h1>{page === "Overview" ? "Service overview" : page}</h1>
              {page === "Overview" && (
                <span
                  className={
                    "healthChip " +
                    (healthy
                      ? "online"
                      : data.activeIncidents
                        ? "down"
                        : "unknown")
                  }
                >
                  <HealthIcon size={15} />
                  {statusText}
                </span>
              )}
            </div>
            <div className="headActions">
              {page === "Overview" && (
                <div className="withIcon">
                  <CalendarDays size={16} />
                  <select
                    aria-label="Date range"
                    value={days}
                    onChange={(e) => range(+e.target.value)}
                  >
                    {[1, 7, 30, 90].map((n) => (
                      <option value={n} key={n}>
                        {n === 1 ? "Last 24 hours" : "Last " + n + " days"}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {["Overview", "Monitors"].includes(page) && (
                <button className="primary" onClick={() => edit({})}>
                  <Plus size={16} />
                  New monitor
                </button>
              )}
            </div>
          </header>
          {error && (
            <p role="alert">
              {error} <button onClick={refresh}>Retry</button>
            </p>
          )}
          {page === "Overview" && (
            <>
              <div className="metrics">
                {[
                  [
                    Radio,
                    "Availability",
                    total ? ((100 * passed) / total).toFixed(2) + "%" : "—",
                    total +
                      " conclusive · " +
                      data.series.reduce(
                        (n, b) => n + (b.inconclusive ?? 0),
                        0,
                      ) +
                      " unknown",
                  ],
                  [
                    Timer,
                    "Response time",
                    measured
                      ? Math.round(sum("latency") / measured) + " ms"
                      : "—",
                    "Average across measured checks",
                  ],
                  [
                    Globe2,
                    "Online services",
                    String(active.filter((m) => m.status === "online").length),
                    active.length +
                      " active monitor" +
                      (active.length === 1 ? "" : "s"),
                  ],
                  [
                    TriangleAlert,
                    "Active incidents",
                    String(data.activeIncidents ?? "—"),
                    active.filter((m) => m.status === "down").length +
                      " offline · " +
                      active.filter((m) => m.status === "degraded").length +
                      " degraded · " +
                      (monitors.length - active.length) +
                      " paused",
                  ],
                ].map(([I, k, v, s]) => {
                  const Icon = I as typeof Radio;
                  return (
                    <article key={String(k)}>
                      <small>
                        <span className="metricIcon">
                          <Icon size={18} />
                        </span>
                        {String(k)}
                      </small>
                      <strong>{String(v)}</strong>
                      <small>{String(s)}</small>
                    </article>
                  );
                })}
              </div>
              <div className="analytics">
                <section className="panel chart">
                  <header>
                    <h2>
                      <ChartSpline size={18} />
                      Response time
                    </h2>
                    <small>
                      <i />
                      Mean latency
                    </small>
                  </header>
                  {data.series.length ? (
                    <ResponsiveContainer width="100%" height={207}>
                      <AreaChart
                        data={series}
                        margin={{ right: 20, left: 0, top: 12 }}
                      >
                        <defs>
                          <linearGradient
                            id="latencyFill"
                            x1="0"
                            x2="0"
                            y1="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="var(--success)"
                              stopOpacity={0.24}
                            />
                            <stop
                              offset="100%"
                              stopColor="var(--success)"
                              stopOpacity={0.015}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          vertical={false}
                          stroke="var(--border)"
                          strokeDasharray="3 4"
                        />
                        <XAxis
                          axisLine={false}
                          tickLine={false}
                          tickMargin={8}
                          minTickGap={28}
                          dataKey="label"
                          tick={{ fill: "var(--muted)", fontSize: 11 }}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          tickMargin={8}
                          width={63}
                          unit=" ms"
                          tick={{ fill: "var(--muted)", fontSize: 10 }}
                        />
                        <Tooltip
                          contentStyle={{
                            background: "var(--panel)",
                            borderColor: "var(--border)",
                          }}
                        />
                        <Area
                          dataKey="ms"
                          name="Mean latency"
                          type="monotone"
                          stroke="var(--success)"
                          fill="url(#latencyFill)"
                          dot={series.filter((b) => b.ms != null).length < 2}
                          strokeWidth={2}
                          activeDot={{ r: 4 }}
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="empty chartEmpty">
                      <Activity />
                      Waiting for the first measurement
                    </div>
                  )}
                  <Availability series={series} />
                </section>
                <ServiceHealth monitors={monitors} />
              </div>
            </>
          )}
          {page === "Groups" && <Groups refresh={refresh} />}
          {page === "Maintenance" && <Maintenance data={data} />}
          {page === "Incidents" && <Incidents />}
          {page === "Notifications" && <NotificationCenter state={inbox} />}
          {page === "Alert Settings" && <AlertSettings state={inbox} />}
          {["Overview", "Monitors"].includes(page) && (
            <section className="panel monitorPanel">
              <header>
                <h2>
                  <MonitorDot size={18} />
                  Monitors <em>{monitors.length}</em>
                </h2>
                <div className="filters">
                  <label>
                    <Search size={14} />
                    <input
                      aria-label="Search monitors"
                      value={filter}
                      onChange={(e) => search(e.target.value)}
                      placeholder="Find monitor"
                    />
                  </label>
                  <div className="withIcon">
                    <ListFilter size={15} />
                    <select
                      aria-label="Status filter"
                      value={status}
                      onChange={(e) => filterStatus(e.target.value)}
                    >
                      {[
                        "all",
                        "online",
                        "degraded",
                        "down",
                        "verifying",
                        "recovering",
                        "unknown",
                        "maintenance",
                        "pending",
                        "paused",
                      ].map((s) => (
                        <option key={s} value={s}>
                          {s === "all"
                            ? "All statuses"
                            : s[0].toUpperCase() + s.slice(1)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="withIcon">
                    <FolderOpen size={15} />
                    <select
                      aria-label="Group filter"
                      value={group}
                      onChange={(e) => groupBy(e.target.value)}
                    >
                      <option value="">All groups</option>
                      <option value="-">Ungrouped</option>
                      {data.groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="withIcon">
                    <ArrowDownUp size={15} />
                    <select
                      aria-label="Sort monitors"
                      value={sort}
                      onChange={(e) => sortBy(e.target.value)}
                    >
                      <option value="name">Name A–Z</option>
                      <option value="latency">Latency ↓</option>
                      <option value="status">Status</option>
                    </select>
                  </div>
                </div>
              </header>
              {page === "Monitors" && selection.length > 0 && (
                <div className="actions bulk">
                  <b>{selection.length} selected</b>
                  {[true, false].map((paused) => (
                    <button
                      key={String(paused)}
                      onClick={async () => {
                        try {
                          await api("bulk", "POST", { ids: selection, paused });
                          choose([]);
                          await refresh();
                        } catch (e) {
                          err((e as Error).message);
                        }
                      }}
                    >
                      {paused ? "Pause selected" : "Resume selected"}
                    </button>
                  ))}
                </div>
              )}
              {!!visible.length && (
                <div className="columnNames" aria-hidden="true">
                  <span>Service</span>
                  <span>Recent checks</span>
                  <span>30-day uptime</span>
                  <span>Status</span>
                  <span>Latency</span>
                  <span />
                </div>
              )}
              {visible.map((m) => (
                <div className="serviceLine" key={m.id}>
                  {page === "Monitors" && (
                    <input
                      type="checkbox"
                      aria-label={"Select " + m.name}
                      checked={selection.includes(m.id)}
                      onChange={(e) =>
                        choose(
                          e.target.checked
                            ? [...selection, m.id]
                            : selection.filter((x) => x !== m.id),
                        )
                      }
                    />
                  )}
                  <button
                    className="monitor row"
                    key={m.id}
                    onClick={() => select(m.id)}
                  >
                    <ServiceMark m={m} />
                    <div className="grow">
                      <b>{m.name}</b>
                      <small>
                        {new URL(m.url).hostname}
                        {m.tags ? " · " + m.tags : ""}
                      </small>
                    </div>
                    <div
                      className="rowHistory"
                      role="group"
                      aria-label="Recent observations"
                    >
                      {data.recent
                        .filter((r) => r.monitor === m.id)
                        .slice(0, 12)
                        .reverse()
                        .map((r) => (
                          <i
                            key={r.id}
                            title={
                              stamp(r.at) +
                              " · " +
                              (r.maintenance
                                ? "Maintenance"
                                : (r.classification ?? "Unknown"))
                            }
                            data-outcome={
                              r.maintenance || r.classification === "unknown"
                                ? "unknown"
                                : r.ok
                                  ? "pass"
                                  : "fail"
                            }
                          />
                        ))}
                    </div>
                    <span
                      className="rowUptime"
                      title="30-day conclusive availability"
                    >
                      {m.uptime30 == null ? "—" : m.uptime30.toFixed(2) + "%"}
                      <small>30-day uptime</small>
                    </span>
                    {badge(m)}
                    <code className="latencyCell">
                      {m.ms === null ? "—" : m.ms + " ms"}
                    </code>
                    <ChevronRight size={15} />
                  </button>
                </div>
              ))}
              {!visible.length && (
                <div className="empty">
                  <MonitorDot />
                  {monitors.length
                    ? "No matching services"
                    : "Add your first website or API to start collecting measurements."}
                </div>
              )}
            </section>
          )}
          {["Overview", "Activity"].includes(page) && (
            <section className="panel">
              <header>
                <h2>
                  <Clock3 size={16} />
                  Monitoring activity
                </h2>
              </header>
              <Observations
                rows={
                  page === "Overview" ? data.recent.slice(0, 5) : data.recent
                }
              />
              {page === "Overview" && data.recent.length > 5 && (
                <a href="#Activity" className="allActivity">
                  View all activity <ArrowUpRight size={14} />
                </a>
              )}
            </section>
          )}
        </div>
      </main>
      {editor && (
        <Editor
          item={editor}
          groups={data.groups}
          close={() => edit(null)}
          done={() => {
            edit(null);
            void refresh();
            toast("Monitor saved");
          }}
        />
      )}
      {current && !editor && (
        <Details
          m={current}
          close={() => select("")}
          edit={() => edit(current)}
          refresh={refresh}
          toast={toast}
        />
      )}{" "}
      {message && (
        <div className="toast" role="status">
          <Check size={16} />
          {message}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
