import { connect } from "cloudflare:sockets";
import { publicV4, publicV6 } from "./address";
import { target, type Settings } from "../shared/schema";
async function addresses(
  host: string,
  type: "A" | "AAAA",
  signal: AbortSignal,
) {
  const dns = await fetch(
    "https://cloudflare-dns.com/dns-query?type=" +
      type +
      "&name=" +
      encodeURIComponent(host),
    { headers: { accept: "application/dns-json" }, signal, redirect: "manual" },
  );
  if (!dns.ok) throw Error("DNS resolver unavailable");
  const answer = (await dns.json()) as {
    Status: number;
    Answer?: { type: number; data: string }[];
  };
  if (answer.Status !== 0) throw Error("DNS lookup failed");
  return (answer.Answer ?? [])
    .filter((a) => a.type === (type === "A" ? 1 : 28))
    .map((a) => a.data);
}
export async function probe(m: Settings, trustedHosts: string) {
  const start = Date.now(),
    signal = AbortSignal.timeout(8000);
  try {
    const u = target(m.url);
    const [v4, v6] = await Promise.all([
      addresses(u.hostname, "A", signal),
      addresses(u.hostname, "AAAA", signal),
    ]);
    if (!(v4.length + v6.length) || !v4.every(publicV4) || !v6.every(publicV6))
      throw Error("No permitted public address");
    const hosted =
      /^[a-z0-9-]+\.(?:vercel\.app|pages\.dev)$/.test(u.hostname) ||
      /^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(u.hostname);
    let code: number;
    if (
      hosted ||
      trustedHosts
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .includes(u.hostname)
    ) {
      const res = await fetch(u.href, {
        method: m.method,
        redirect: "manual",
        signal,
        cache: "no-store",
        headers: { "User-Agent": "PULSE-Monitor/1" },
      });
      void res.body?.cancel().catch(() => {});
      code = res.status;
    } else {
      code = await pinnedStatus(u, m.method, v4[0] ?? v6[0], signal);
    }
    return {
      ok: code === m.expected,
      ms: Date.now() - start,
      code,
      error: code === m.expected ? null : "Unexpected HTTP " + code,
    };
  } catch (e) {
    return {
      ok: false,
      ms: null,
      code: null,
      error: signal.aborted
        ? "Request timed out"
        : e instanceof Error &&
            [
              "DNS resolver unavailable",
              "DNS lookup failed",
              "No permitted public address",
            ].includes(e.message)
          ? e.message
          : "Connection or TLS failed",
    };
  }
}
async function pinnedStatus(
  u: URL,
  method: string,
  address: string,
  signal: AbortSignal,
) {
  const tls = u.protocol === "https:";
  let socket = connect(
    { hostname: address, port: tls ? 443 : 80 },
    { secureTransport: tls ? "starttls" : "off", allowHalfOpen: false },
  );
  const close = () => {
    void socket.close().catch(() => {});
  };
  signal.addEventListener("abort", close, { once: true });
  try {
    signal.throwIfAborted();
    await socket.opened;
    if (tls) socket = socket.startTls({ expectedServerHostname: u.hostname });
    const writer = socket.writable.getWriter();
    await writer.write(
      new TextEncoder().encode(
        method +
          " " +
          u.pathname +
          " HTTP/1.1\r\nHost: " +
          u.hostname +
          "\r\nUser-Agent: PULSE-Monitor/1\r\nConnection: close\r\n\r\n",
      ),
    );
    writer.releaseLock();
    const reader = socket.readable.getReader(),
      decoder = new TextDecoder();
    let first = "";
    while (!first.includes("\r\n") && first.length < 1024) {
      const { done, value } = await reader.read();
      if (done) break;
      first += decoder.decode(value.subarray(0, 1024));
    }
    const code = Number(/^HTTP\/1\.[01] (\d{3})(?: |\r)/.exec(first)?.[1]);
    if (!code) throw Error("Invalid status");
    return code;
  } finally {
    signal.removeEventListener("abort", close);
    close();
  }
}
