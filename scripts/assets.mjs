import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { extname } from "node:path";
import { blake3 } from "hash-wasm";
await mkdir(".pulse", { recursive: true });
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const manifest = {},
  files = [];
for (const path of await readdir("dist", { recursive: true })) {
  const ext = extname(path);
  if (!types[ext]) continue;
  const value = (await readFile("dist/" + path)).toString("base64");
  const key = (await blake3(value + ext.slice(1))).slice(0, 32);
  manifest["/" + path] = key;
  files.push({
    key,
    value,
    metadata: { contentType: types[ext] },
    base64: true,
  });
}
await writeFile(".pulse/manifest.json", JSON.stringify(manifest));
await writeFile(".pulse/assets.json", JSON.stringify(files));
