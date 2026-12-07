import { build } from "esbuild";
await build({
  entryPoints: ["worker/index.ts"],
  outfile: "build/worker.js",
  format: "esm",
  target: "es2022",
  external: ["cloudflare:sockets"],
  bundle: true,
  minify: true,
});
