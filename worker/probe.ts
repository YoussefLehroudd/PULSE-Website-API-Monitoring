import { connect } from "cloudflare:sockets";
import { publicV4, publicV6 } from "./address";
import { target, type Settings } from "../shared/schema";
import { boundedText, matches } from "./inspection";
import { unseal } from "./headers";
export function nativeHost(host: string, trusted: string) {
  return (
    /^[a-z0-9-]+\.(?:vercel\.app|pages\.dev)$/.test(host) ||
    /^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(host) ||
    trusted
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .includes(host)
  );
}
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
export async function publicAddresses(host: string, signal: AbortSignal) {
  const [v4, v6] = await Promise.all([
    addresses(host, "A", signal),
    addresses(host, "AAAA", signal),
  ]);
  if (!(v4.length + v6.length) || !v4.every(publicV4) || !v6.every(publicV6))
    throw Error("No permitted public address");
  return [...v4, ...v6];
}
export async function probe(
  m: Settings & { id: string; sealed_headers?: string },
  trustedHosts: string,
  secret: string,
) {
  const start = Date.now(),
    signal = AbortSignal.timeout(m.timeout_ms ?? 8000);
  try {
    const u = target(m.url);
    const ips = await publicAddresses(u.hostname, signal);
    const headers = m.sealed_headers
      ? await unseal(m.sealed_headers, secret, m.id, m.url)
      : {};
    if (
      m.method === "POST" &&
      (u.protocol !== "https:" ||
        !trustedHosts
          .split(",")
          .map((s) => s.trim())
          .includes(u.hostname) ||
        m.interval < 5)
    )
      throw Error("POST policy denied");
    let code: number;
    if (nativeHost(u.hostname, trustedHosts)) {
      const res = await fetch(u.href, {
        method: m.method,
        redirect: "manual",
        signal,
        cache: "no-store",
        headers: { ...headers, "User-Agent": "PULSE-Monitor/1" },
      });
      if (res.status === m.expected && (m.expect_text || m.json_rule)) {
        if (
          !matches(
            await boundedText(res),
            m.expect_text ?? "",
            m.json_rule ?? "",
          )
        )
          return {
            ok: false,
            ms: Date.now() - start,
            code: res.status,
            error: "Response assertion failed",
            classification: "content_failure",
          };
      } else void res.body?.cancel().catch(() => {});
      code = res.status;
    } else {
      code = await pinnedStatus(u, m.method, ips[0], signal, headers);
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
              "Inspection limit exceeded",
              "POST policy denied",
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
  headers: Record<string, string>,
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
          "\r\n" +
          Object.entries(headers)
            .map(([k, v]) => k + ": " + v + "\r\n")
            .join("") +
          "User-Agent: PULSE-Monitor/1\r\nConnection: close\r\n\r\n",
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
