import { useCallback, useEffect, useState, useRef } from "react";
import { Mail, Send, Save, Trash2, RefreshCw, History } from "lucide-react";
import { api } from "./api";
type Channel = {
  channel: "email" | "telegram";
  enabled: number;
  configured: number;
};
type History = {
  id: string;
  channel: string;
  status: string;
  attempts: number;
  created: number;
  error: string | null;
};
export function ChannelSettings() {
  const [channels, setChannels] = useState<Channel[]>([]),
    [history, setHistory] = useState<History[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    setError("");
    try {
      const [c, h] = await Promise.all([
        api<Channel[]>("notification-channels"),
        api<History[]>("notification-deliveries"),
      ]);
      setChannels(c);
      setHistory(h);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function change(path: string, method: string, body: unknown) {
    setBusy(true);
    setError("");
    try {
      await api(path, method, body);
      await refresh();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="panel channelGrid">
        <header>
          <h2>Delivery channels</h2>
        </header>
        {error && <p role="alert">{error}</p>}
        {channels.map((c) => (
          <ChannelForm
            key={c.channel}
            channel={c}
            busy={busy}
            change={change}
          />
        ))}
      </section>
      <section className="panel">
        <header>
          <h2><History size={17}/>Delivery history</h2>
          <button type="button" onClick={() => void refresh()}><RefreshCw size={15}/> Refresh</button>
        </header>
        {history.length ? (
          history.map((h) => (
            <div className="noticeRow" key={h.id}>
              <div className="grow">
                <b>
                  {h.channel} ·{" "}
                  {h.status === "sent" ? "Provider accepted" : h.status}
                </b>
                <small>
                  {new Date(h.created * 1000).toLocaleString()} · {h.attempts}{" "}
                  attempts {h.error && " · " + h.error}
                </small>
              </div>
            </div>
          ))
        ) : (
          <div className="empty">No deliveries yet</div>
        )}
      </section>
    </>
  );
}
function ChannelForm({
  channel,
  busy,
  change,
}: {
  channel: Channel;
  busy: boolean;
  change: (path: string, method: string, body: unknown) => Promise<boolean>;
}) {
  const confirmClear = useRef<HTMLDialogElement>(null);
  const [feedback, report] = useState("");
  const [enabled, setEnabled] = useState(!!channel.enabled),
    [token, setToken] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  useEffect(() => setEnabled(!!channel.enabled), [channel.enabled]);
  const path = "notification-channels/" + channel.channel,
    mail = channel.channel === "email";
  return (
    <form
      className="noticeSettings"
      onSubmit={async (e) => {
        e.preventDefault();
        report("");
        if (
          await change(path, "PUT", {
            enabled,
            ...(token
              ? {
                  credentials: mail ? { token, from, to } : { token, chat: to },
                }
              : {}),
          })
        ) {
          setToken("");
          setFrom("");
          setTo("");
          report("Channel saved.");
        }
      }}
    >
      <header className="channelHead">
        {mail ? <Mail size={19} /> : <Send size={19} />}
        <h3>{mail ? "Resend email" : "Telegram"}</h3>
        <span className="badge">
          {channel.enabled ? "Enabled" : "Disabled"}
        </span>
      </header>
      <label className="noticeToggle">
        Enabled
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
      </label>
      <small>
        {channel.configured
          ? "Credentials stored securely. Leave blank to keep them."
          : "Not configured"}
      </small>
      <label>
        New {mail ? "API key" : "bot token"}
        <input
          type="password"
          autoComplete="new-password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
      </label>
      {token && (
        <>
          {mail && (
            <label>
              Verified sender email
              <input
                type="email"
                required
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
          )}
          <label>
            {mail ? "Recipient email" : "Chat ID"}
            <input
              required
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </>
      )}
      <div className="filters">
        <button type="submit" className="primary" disabled={busy}>
          <Save size={15}/> Save channel
        </button>
        <button
          type="button"
          disabled={busy || !channel.enabled}
          onClick={async () => {
            report("");
            if (await change(path + "/test", "POST", {}))
              report("Test queued. Refresh delivery history for the result.");
          }}
        >
          <Send size={15}/> Queue test notification
        </button>
        <button
          type="button"
          disabled={busy || !channel.configured}
          onClick={() => confirmClear.current?.showModal()}
        >
          <Trash2 size={15}/> Clear credentials
        </button>
      </div>
      {feedback && (
        <small role="status" className="online">
          {feedback}
        </small>
      )}
      <dialog
        ref={confirmClear}
        aria-label="Clear channel credentials"
        className="clearChannel"
      >
        <h2>Remove {mail ? "Resend" : "Telegram"} credentials?</h2>
        <p>
          This disables the channel and cancels its queued deliveries. You’ll
          need to enter credentials again to reconnect.
        </p>
        <div className="actions">
          <button type="button" onClick={() => confirmClear.current?.close()}>
            Cancel
          </button>
          <button
            className="danger"
            type="button"
            disabled={busy}
            onClick={async () => {
              confirmClear.current?.close();
              report("");
              if (await change(path, "PUT", { enabled: false, clear: true })) {
                setEnabled(false);
                setToken("");
                setFrom("");
                setTo("");
                report("Credentials cleared.");
              }
            }}
          >
            Remove credentials
          </button>
        </div>
      </dialog>
    </form>
  );
}
