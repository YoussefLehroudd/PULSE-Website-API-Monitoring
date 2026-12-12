import {
  Activity,
  CircleCheck,
  CircleHelp,
  CirclePause,
  CircleAlert,
  Layers,
  Wrench,
  TriangleAlert,
} from "lucide-react";
import type { Monitor } from "../shared/schema";

const categories = [
  { label: "Online", icon: CircleCheck, color: "var(--success)" },
  { label: "Degraded", icon: TriangleAlert, color: "var(--warning)" },
  { label: "Offline", icon: CircleAlert, color: "var(--error)" },
  { label: "Paused", icon: CirclePause, color: "var(--muted)" },
  { label: "Maintenance", icon: Wrench, color: "var(--blue)" },
  { label: "Unknown", icon: CircleHelp, color: "var(--violet)" },
];

function categoryIndex(monitor: Monitor) {
  if (monitor.paused) return 3;
  if (monitor.maintenance_active) return 4;
  if (monitor.status === "online") return 0;
  if (monitor.status === "degraded") return 1;
  if (monitor.status === "down") return 2;
  return 5;
}

export function ServiceHealth({ monitors }: { monitors: Monitor[] }) {
  const counts = categories.map(() => 0);
  for (const monitor of monitors) counts[categoryIndex(monitor)]++;
  let offset = 0;
  const arcs = categories.map((category, index) => {
    const size = monitors.length ? (100 * counts[index]) / monitors.length : 0;
    const segment = { ...category, count: counts[index], offset, size };
    offset += size;
    return segment;
  });
  return (
    <section className="panel distribution">
      <header>
        <h2>
          <Layers size={17} />
          Service health
        </h2>
        <small>Current</small>
      </header>
      <div className="distributionBody">
        <div className="healthRing">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="51" stroke="var(--border)" />
            {arcs
              .filter((a) => a.count)
              .map((a) => (
                <circle
                  key={a.label}
                  cx="60"
                  cy="60"
                  r="51"
                  pathLength="100"
                  stroke={a.color}
                  strokeDasharray={a.size + " " + (100 - a.size)}
                  strokeDashoffset={-a.offset}
                />
              ))}
          </svg>
          <strong>{monitors.length}</strong>
          <small>{monitors.length === 1 ? "Monitor" : "Monitors"}</small>
        </div>
        <div className="ringLegend">
          {arcs
            .filter((a, i) => i < 4 || a.count)
            .map(({ label, count, color, icon: Icon }) => (
              <div key={label}>
                <Icon size={16} color={color} />
                {label}
                <b>{count}</b>
              </div>
            ))}
        </div>
      </div>
      <a href="#Monitors">
        Manage monitors <Activity size={15} />
      </a>
    </section>
  );
}
