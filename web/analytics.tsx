import { useEffect, useState } from "react";
import {
  Copy,
  Globe2,
  MousePointerClick,
  Users,
  Eye,
  RefreshCw,
  Monitor,
  Smartphone,
  Tablet,
  Search,
} from "lucide-react";
import { api } from "./api";
import "./analytics.css";

const flags = import.meta.glob<string>(
  "../node_modules/country-flag-icons/3x2/*.svg",
  { eager: true, query: "?no-inline", import: "default" },
);
const regions = new Intl.DisplayNames(["en"], { type: "region" });
function country(code: string) {
  return code === "XX" ? "Unknown" : regions.of(code) || code;
}
function Region({ code }: { code: string }) {
  const flag = flags["../node_modules/country-flag-icons/3x2/" + code + ".svg"];
  return (
    <span className="geo">
      {flag ? (
        <img alt="" width="21" height="14" src={flag} />
      ) : (
        <Globe2 size={16} />
      )}
      {country(code)}
    </span>
  );
}
type Traffic = {
  metrics: {
    views: number;
    sessions: number;
    linkedin: number;
    countries: number;
  };
  ranks: { label: string; views: number }[][];
  recent: {
    id: number;
    at: number;
    visitor: string;
    identity: string | null;
    device: string;
    page: string;
    source: string;
    country: string;
  }[];
};
const link =
  "https://pulse.youssefhrd.com/?utm_source=linkedin&utm_medium=social&utm_campaign=pulse_launch";
export default function Analytics() {
  const [days, setDays] = useState("1"),
    [reload, refresh] = useState(0),
    [data, set] = useState<Traffic>(),
    [error, fail] = useState(false),
    [query, filter] = useState(""),
    [copied, copy] = useState("");
  useEffect(() => {
    let active = true;
    fail(false);
    set(undefined);
    api<Traffic>("traffic?days=" + days)
      .then((r) => {
        if (active) set(r);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [days, reload]);
  const rows = data?.recent.filter((r) =>
    [
      r.identity || "Guest " + r.visitor,
      r.source,
      r.page,
      country(r.country),
      r.device,
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="traffic">
      <div className="tbar">
        <b>Visitor insights</b>
        <select
          aria-label="Traffic range"
          value={days}
          onChange={(e) => setDays(e.target.value)}
        >
          <option value="1">Last 24 hours</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
        <button
          aria-label="Refresh traffic"
          onClick={() => refresh(reload + 1)}
        >
          <RefreshCw size={15} />
        </button>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              copy("Link copied");
              setTimeout(() => copy(""), 2200);
            } catch {
              copy(link);
            }
          }}
        >
          <Copy size={15} />
          LinkedIn link
        </button>
      </div>
      {copied && <small role="status">{copied}</small>}
      {error ? (
        <p role="alert">Could not load traffic. Refresh to retry.</p>
      ) : !data ? (
        <p role="status">Loading visits…</p>
      ) : (
        <>
          <div className="tstats">
            {(
              [
                ["Page views", Eye, data.metrics.views],
                ["Sessions", Users, data.metrics.sessions],
                ["LinkedIn sessions", MousePointerClick, data.metrics.linkedin],
                ["Countries", Globe2, data.metrics.countries],
              ] as const
            ).map(([label, Icon, n]) => (
              <div key={label}>
                <Icon size={17} />
                {label}
                <strong>{n.toLocaleString()}</strong>
              </div>
            ))}
          </div>
          <div className="tranks">
            {data.ranks.map((group, i) => (
              <div key={i}>
                <h3>
                  {["Countries", "Traffic sources", "Top pages"][i]}
                  <small>Views</small>
                </h3>
                {group.length === 0 && <small>No visits recorded yet</small>}
                {group.map((r) => (
                  <div className="tline" key={r.label}>
                    <i
                      style={{ width: (100 * r.views) / group[0].views + "%" }}
                    />
                    {i === 0 ? (
                      <Region code={r.label} />
                    ) : (
                      <span>{r.label}</span>
                    )}
                    <b>{r.views}</b>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <section className="tlog">
            <div className="tbar">
              <b>Recent visits</b>
              <label>
                <Search size={15} />
                <input
                  type="search"
                  aria-label="Search visits"
                  placeholder="Search last 100 views"
                  value={query}
                  onChange={(e) => filter(e.target.value)}
                />
              </label>
            </div>
            <div className="trow thead">
              {[
                "Visitor",
                "Location",
                "Source",
                "Page",
                "Device",
                "Local time",
              ].map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
            {rows?.map((r) => {
              const Device =
                r.device === "Mobile"
                  ? Smartphone
                  : r.device === "Tablet"
                    ? Tablet
                    : Monitor;
              const date = new Date(r.at * 1000);
              return (
                <div key={r.id} className="trow">
                  <b>{r.identity || "Guest · " + r.visitor}</b>
                  <Region code={r.country} />
                  <span className={r.source === "LinkedIn" ? "li" : ""}>
                    {r.source}
                  </span>
                  <span>{r.page}</span>
                  <span>
                    <Device size={14} />
                    {r.device}
                  </span>
                  <time title={date.toLocaleString()}>
                    {date.toLocaleString("en-GB", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </div>
              );
            })}
            {!rows?.length && <p>No matching visits</p>}
          </section>
        </>
      )}
      <small>
        Sessions are estimated per tab, site, account and UTC day. Sources can
        be hidden or self-reported. Country is approximate. Includes your own
        views. Up to 1,500 views per UTC day.
      </small>
    </div>
  );
}
