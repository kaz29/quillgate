import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Root of the installed quillgate package (works from src/ under tsx and from the bundled dist/cli.js) */
export function packageRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (;;) {
    const pkg = path.join(dir, "package.json");
    if (fs.existsSync(pkg) && JSON.parse(fs.readFileSync(pkg, "utf8")).name === "quillgate") return dir;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error("quillgate package root not found");
    dir = parent;
  }
}

export function packageVersion(): string {
  return JSON.parse(fs.readFileSync(path.join(packageRoot(), "package.json"), "utf8")).version;
}

/** dist/ of @sveltia/cms (its package.json is not exported, so resolve the entry point and walk up) */
export function sveltiaDist(): string {
  const require = createRequire(path.join(packageRoot(), "package.json"));
  let dir = path.dirname(require.resolve("@sveltia/cms"));
  while (!fs.existsSync(path.join(dir, "package.json"))) dir = path.dirname(dir);
  return path.join(dir, "dist");
}

export function sveltiaVersion(): string {
  return JSON.parse(fs.readFileSync(path.join(sveltiaDist(), "..", "package.json"), "utf8")).version;
}
