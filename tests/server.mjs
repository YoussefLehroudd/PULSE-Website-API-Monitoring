import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { extname } from "node:path";
import { harness } from "./harness.mjs";
const { mf, key } = await harness({
  outboundService: (req) =>
    new URL(req.url).hostname === "cloudflare-dns.com"
      ? Response.json({
          Status: 0,
          Answer: [{ type: 1, data: "93.184.216.34" }],
        })
      : new Response("isolated test"),
});
await mkdir(".pulse", { recursive: true });
await writeFile(".pulse/e2e-key", key, { mode: 0o600 });
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost:4173");
    if (url.pathname.startsWith("/api/")) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const r = await mf.dispatchFetch(url.href, {
        method: req.method,
        headers: req.headers,
        cf:{country:"MA"},
        body: chunks.length ? Buffer.concat(chunks) : undefined,
      });
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
      return;
    }
    const path = ["/", "/dashboard", "/dashboard/"].includes(url.pathname) ? "/index.html" : url.pathname;
    res.setHeader(
      "Content-Type",
      {
        ".js": "text/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".html": "text/html",
      }[extname(path)] ?? "application/octet-stream",
    );
    res.end(await readFile("dist" + path));
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(4173, "127.0.0.1");
