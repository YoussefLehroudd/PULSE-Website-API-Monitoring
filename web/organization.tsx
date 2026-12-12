import { useEffect, useState } from "react";
import {
  Layers,
  CalendarClock,
  Folder,
  Plus,
  Pencil,
  Trash2,
} from "lucide-react";
import type { Overview } from "../shared/schema";
import { api } from "./api";
type Group = {
  id: string;
  name: string;
  monitors: number;
  total: number;
  passed: number;
  latency: number;
  measured: number;
};
type WindowRow = {
  id: string;
  description: string;
  starts: number;
  ends: number;
  state: string;
  services: string;
};
export function Groups({ refresh }: { refresh: () => Promise<void> }) {
  const [rows, set] = useState<Group[]>([]),
    [name, setName] = useState(""), [query, search] = useState(""),
    [id, edit] = useState(""),
    [error, err] = useState(""),
    [busy, wait] = useState(false);
  const reload = () => api<Group[]>("groups").then(set);
  useEffect(() => {
    reload().catch((e) => err(e.message));
  }, []);
  async function save(remove = false) {
    wait(true);
    err("");
    try {
      await api(
        "groups" + (id ? "/" + id : ""),
        remove ? "DELETE" : id ? "PUT" : "POST",
        { name },
      );
      await reload();
      await refresh();
      setName("");
      edit("");
    } catch (e) {
      err((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel">
      <header>
        <h2>
          <Layers size={17} /> Project groups
        </h2>
        <small>30-day measurements</small>{rows.length>0&&<input aria-label="Find group" placeholder="Find group" value={query} onChange={e=>search(e.target.value)}/>}
      </header>
      <form
        className="inlineForm"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label>
          Group name
          <input
            required
            value={name}
            maxLength={56}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button className="primary" disabled={busy}>
          {id?<Pencil size={16}/>:<Plus size={16}/>}
          {id ? "Save group" : "Create group"}
        </button>
        {id && (
          <>
            <button type="button" disabled={busy} onClick={() => save(true)}>
              <Trash2 size={14} /> Delete group
            </button>
            <button
              type="button"
              onClick={() => {
                edit("");
                setName("");
              }}
            >
              Cancel
            </button>
          </>
        )}
      </form>
      {error && <p role="alert">{error}</p>}
      {rows.filter(g=>g.name.toLowerCase().includes(query.toLowerCase())).map((g) => (
        <button
          className="row"
          key={g.id}
          onClick={() => {
            edit(g.id);
            setName(g.name);
          }}
        >
          <Folder size={17} />
          <div className="grow">
            <b>{g.name}</b>
            <small>{g.monitors} monitor{g.monitors===1?"":"s"}</small>
          </div>
          <code>
            {g.total ? ((100 * g.passed) / g.total).toFixed(2) + "%" : "—"}
          </code>
          <code>
            {g.measured ? Math.round(g.latency / g.measured) + " ms" : "—"}
          </code>
          <Pencil size={13} />
        </button>
      ))}
      {!rows.length && (
        <div className="empty">
          <Layers />
          No project groups yet
        </div>
      )}
    </section>
  );
}
export function Maintenance({ data }: { data: Overview }) {
  const [rows, set] = useState<WindowRow[]>([]),
    [error, err] = useState(""),
    [form, show] = useState(false), [state, filter] = useState("all"),
    [busy, wait] = useState(false);
  const reload = () => api<WindowRow[]>("maintenance").then(set);
  useEffect(() => {
    reload().catch((e) => err(e.message));
    const t = setInterval(() => reload().catch((e) => err(e.message)), 60000);
    return () => clearInterval(t);
  }, []);
  return (
    <section className="panel">
      <header>
        <h2>
          <CalendarClock size={17} /> Maintenance calendar
        </h2>
        {rows.length>0&&<select aria-label="Maintenance status" value={state} onChange={e=>filter(e.target.value)}><option value="all">All windows</option>{Array.from(new Set(rows.map(w=>w.state))).map(s=><option key={s}>{s}</option>)}</select>}
        <button className={form?"":"primary"} onClick={() => show(!form)}>{!form&&<Plus size={16}/>}
          {form ? "Cancel" : "Schedule window"}
        </button>
      </header>
      {form && (
        <form
          className="windowForm"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            wait(true);
            err("");
            try {
              await api("maintenance", "POST", {
                description: f.get("description"),
                starts: Math.floor(Date.parse(String(f.get("starts"))) / 1000),
                ends: Math.floor(Date.parse(String(f.get("ends"))) / 1000),
                monitors: f.getAll("monitors"),
                groups: f.getAll("groups"),
              });
              await reload();
              show(false);
            } catch (e) {
              err((e as Error).message);
            } finally {
              wait(false);
            }
          }}
        >
          <label>
            Description
            <input required name="description" maxLength={180} />
          </label>
          <div className="pair">
            <label>
              Start (local)
              <input required type="datetime-local" name="starts" />
            </label>
            <label>
              End (local)
              <input required type="datetime-local" name="ends" />
            </label>
          </div>
          <fieldset>
            <legend>Services and groups</legend>
            {data.monitors.map((m) => (
              <label className="tick" key={m.id}>
                <input type="checkbox" name="monitors" value={m.id} />
                {m.name}
              </label>
            ))}
            {data.groups.map((g) => (
              <label className="tick" key={g.id}>
                <input type="checkbox" name="groups" value={g.id} />
                {g.name} · group
              </label>
            ))}
          </fieldset>
          <button className="primary" disabled={busy}>
            <Plus size={14} />
            Schedule
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {rows.filter(w=>state==="all"||w.state===state).map((w) => (
        <div className="row" key={w.id}>
          <CalendarClock size={16} />
          <div className="grow">
            <b>{w.description}</b>
            <small>{w.services}</small>
            <small>
              {new Date(w.starts * 1000).toLocaleString()} —{" "}
              {new Date(w.ends * 1000).toLocaleString()}
            </small>
          </div>
          <span className="badge">{w.state}</span>
        </div>
      ))}
      {!rows.length && (
        <div className="empty">
          <CalendarClock />
          No maintenance windows scheduled
        </div>
      )}
    </section>
  );
}
