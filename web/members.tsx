import { useEffect, useState } from "react";
import {
  ArrowRight,
  ClipboardCheck,
  Copy,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShieldCheck,
  UserPlus,
  Users,
  UserCheck,
  UserMinus,
  X,
} from "lucide-react";
import { api } from "./api";
import "./members.css";

const link = /^#join=([a-f0-9-]{72})$/.exec(location.hash)?.[1];
export const joining = !!link;
if (link) history.replaceState(null, "", location.pathname);
type Mode = "User" | "Register" | "Owner";
const encoder = new TextEncoder();
async function stretch(email: string, password: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: encoder.encode("pulse/signin/v1/" + email),
      iterations: 600000,
    },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export function SignIn({
  brand,
  done,
}: {
  brand: React.ReactNode;
  done: () => void;
}) {
  const [mode, setMode] = useState<Mode>(
    link ? "Register" : localStorage.lastMode === "User" ? "User" : "Owner",
  );
  const [busy, setBusy] = useState(false),
    [visible, show] = useState(false),
    [error, setError] = useState("");
  const owner = mode === "Owner",
    join = mode === "Register";
  const title = owner
    ? "Owner sign-in"
    : join
      ? "Create your account"
      : "Welcome back";
  const secret = owner ? "Owner access key" : "Password";
  return (
    <main className="login ownerLogin">
      <section className="authBox">
        <header>
          {brand}
          <LockKeyhole size={18} />
        </header>
        <div className="authSwitch" role="group" aria-label="Access method">
          {(["User", "Register", "Owner"] as const).map((m) => (
            <button
              key={m}
              disabled={busy}
              aria-pressed={mode === m}
              onClick={() => {
                setMode(m);
                show(false);
                setError("");
              }}
            >
              {m === "Owner" ? <ShieldCheck size={15} /> : null}
              {m}
            </button>
          ))}
        </div>
        <h1>{title}</h1>
        <p>
          {owner
            ? "Enter your access key to open the workspace."
            : join
              ? "Use the email address and invitation from your workspace owner."
              : "Sign in to your private monitoring workspace."}
        </p>
        <form
          key={mode}
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const password = String(form.get("secret"));
            setBusy(true);
            setError("");
            try {
              if (owner) await api("login", "POST", { key: password });
              else {
                const email = String(form.get("email")).trim().toLowerCase();
                if (join && password !== form.get("confirm"))
                  throw Error("Passwords must match");
                const invite = String(form.get("invite"))
                  .trim()
                  .split("#join=")
                  .pop();
                if (join && invite?.length !== 72)
                  throw Error("Paste your complete invitation link");
                await api("member-login", "POST", {
                  email,
                  proof: await stretch(email, password),
                  invite: join ? invite : undefined,
                });
              }
              localStorage.lastMode = owner ? "Owner" : "User";
              localStorage.pulseSession = crypto.randomUUID();
              done();
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {!owner && (
            <label>
              Email address
              <input
                autoFocus
                autoComplete="username"
                type="email"
                placeholder="you@example.com"
                required
                maxLength={254}
                name="email"
              />
            </label>
          )}
          {join && (
            <label>
              Invitation link
              <input
                type="password"
                autoComplete="off"
                defaultValue={link}
                required
                name="invite"
                placeholder="Paste your invitation"
              />
            </label>
          )}
          <label>
            {secret}
            <span className="secretField">
              <input
                name="secret"
                aria-label={secret}
                autoFocus={owner}
                autoComplete={join ? "new-password" : "current-password"}
                minLength={owner ? 1 : 12}
                maxLength={128}
                required
                type={visible ? "text" : "password"}
                placeholder={join ? "12 characters or more" : undefined}
              />
              <button
                type="button"
                aria-label={
                  (visible ? "Hide " : "Show ") + (owner ? "key" : "password")
                }
                aria-pressed={visible}
                onClick={() => show(!visible)}
              >
                {visible ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>
          {join && (
            <label>
              Confirm password
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                maxLength={128}
                required
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary">
            {busy
              ? "Verifying…"
              : join
                ? "Create account"
                : owner
                  ? "Open workspace"
                  : "Sign in"}
            <ArrowRight size={16} />
          </button>
        </form>
        <small style={{display:"block",marginTop:14,color:"var(--muted)"}}>The owner can see page visits, source, device type, approximate country and signed-in account for 30 days. Do Not Track is respected.</small>
      </section>
    </main>
  );
}

type Member = {
  id: string;
  email: string;
  created: number;
  expires: number | null;
  joined: number;
  disabled: number;
  monitors: number;
};
export function Members() {
  const [rows, setRows] = useState<Member[]>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [invite, setInvite] = useState(""),
    [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState("");
  async function load() {
    setRows(await api<Member[]>("members"));
  }
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, []);
  async function change(row?: Member, email?: string) {
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      if (!row) {
        const r = await api<{ invite: string }>("members", "POST", { email });
        setInvite(location.origin + "/dashboard#join=" + r.invite);
      } else {
        if (!row.joined) setInvite("");
        await api(
          "members/" + row.id,
          row.joined ? "PATCH" : "DELETE",
          row.joined ? { disabled: !row.disabled } : {},
        );
      }
      setConfirm("");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="members">
      <section className="panel">
        <header>
          <h2>
            <UserPlus size={18} />
            Invite a user
          </h2>
          <small>Owner only</small>
        </header>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            void change(undefined, String(new FormData(f).get("email")));
          }}
        >
          <label>
            <Mail size={16} />
            <input
              aria-label="Invitation email"
              required
              type="email"
              maxLength={254}
              name="email"
              placeholder="Email address"
            />
          </label>
          <button className="primary" disabled={busy || !!invite}>
            <UserPlus size={16} />
            Create invitation
          </button>
        </form>
        {invite && (
          <div className="shareInvite">
            <b>Share privately with the invited user</b>
            <small>Single use · expires in 24 hours · shown only once</small>
            <input
              aria-label="Private invitation"
              readOnly
              value={invite}
              onFocus={(e) => e.target.select()}
            />
            <div className="actions">
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(invite);
                    setCopied(true);
                  } catch {
                    setError("Select and copy the link manually");
                  }
                }}
              >
                {copied ? <ClipboardCheck size={16} /> : <Copy size={16} />}
                {copied ? "Copied" : "Copy link"}
              </button>
              <button onClick={() => setInvite("")}>Done</button>
            </div>
          </div>
        )}
        <p>
          Each user gets a private workspace with up to two monitors. All
          workspaces share the daily monitoring budget.
        </p>
        {error && <p role="alert">{error}</p>}
      </section>
      <section className="panel">
        <header>
          <h2>
            <Users size={18} />
            Workspace users <em>{rows?.length ?? "—"}</em>
          </h2>
        </header>
        {rows?.map((row) => {
          const action = !row.joined
            ? "Revoke"
            : row.disabled
              ? "Restore"
              : "Suspend";
          return (
            <div className="row" key={row.id}>
              <span className="avatar">{row.email[0].toUpperCase()}</span>
              <div className="grow">
                <b>{row.email}</b>
                <small>
                  {row.joined
                    ? row.monitors + " / 2 monitors"
                    : "Invite expires " +
                      new Date(row.expires! * 1000).toLocaleString()}
                </small>
              </div>
              <span
                className={
                  "badge " +
                  (row.disabled ? "down" : row.joined ? "online" : "unknown")
                }
              >
                {row.disabled
                  ? "Suspended"
                  : row.joined
                    ? "Active"
                    : row.expires! * 1000 < Date.now()
                      ? "Expired"
                      : "Invited"}
              </span>
              <button
                disabled={busy}
                onClick={() =>
                  confirm === row.id ? void change(row) : setConfirm(row.id)
                }
              >
                {!row.joined ? (
                  <X size={16} />
                ) : row.disabled ? (
                  <UserCheck size={16} />
                ) : (
                  <UserMinus size={16} />
                )}
                {confirm === row.id ? "Confirm " : ""}
                {action}
              </button>
              {confirm === row.id && (
                <button onClick={() => setConfirm("")}>Cancel</button>
              )}
            </div>
          );
        })}
        {!rows?.length && (
          <div className="empty">
            <Users size={24} />
            {rows ? "No invitations yet" : "Loading users…"}
          </div>
        )}
      </section>
    </div>
  );
}
