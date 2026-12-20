// Bundles the CLI (ESM) and the Azure Functions API (one self-contained CommonJS file) into dist/.
import { build } from "esbuild";
import fs from "node:fs";

fs.rmSync("dist", { recursive: true, force: true });

await build({
  entryPoints: ["src/cli.ts"],
  outfile: "dist/cli.js",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  banner: { js: "#!/usr/bin/env node" },
  // @sveltia/cms is only copied, never imported; keep every package external to be safe
  packages: "external",
});
fs.chmodSync("dist/cli.js", 0o755);

await build({
  entryPoints: ["src/api/index.ts"],
  outfile: "dist/api/index.js",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  // Provided by the Azure Functions Node.js worker at runtime
  external: ["@azure/functions-core"],
  legalComments: "eof",
});

console.log("bundled dist/cli.js and dist/api/index.js");
