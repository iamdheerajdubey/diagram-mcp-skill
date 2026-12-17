#!/usr/bin/env node
// Convert a saved .drawio file to PNG or PDF using the draw.io desktop app (command line).
// Usage: node tools/export-diagram.mjs diagrams/name.drawio [png|pdf|both]
// Set DRAWIO_PATH if draw.io is installed somewhere unusual.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const [file, fmt = "both"] = process.argv.slice(2);
if (!file || !existsSync(file) || !file.endsWith(".drawio")) {
  console.error("Usage: node tools/export-diagram.mjs diagrams/name.drawio [png|pdf|both]");
  process.exit(2);
}
const candidates = [
  process.env.DRAWIO_PATH,
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs", "draw.io", "draw.io.exe"),
  "C:\\Program Files\\draw.io\\draw.io.exe",
  "/Applications/draw.io.app/Contents/MacOS/draw.io",
  "/usr/bin/drawio",
].filter(Boolean);
const exe = candidates.find((c) => existsSync(c));
if (!exe) {
  console.error("draw.io desktop app not found. Install it (https://github.com/jgraph/drawio-desktop/releases) or set DRAWIO_PATH.");
  process.exit(3);
}
const formats = fmt === "both" ? ["png", "pdf"] : [fmt];
for (const f of formats) {
  if (!["png", "pdf"].includes(f)) { console.error(`Unknown format: ${f}`); process.exit(2); }
  const out = file.replace(/\.drawio$/, `.${f}`);
  const args = ["--export", "--format", f, "--output", out, ...(f === "png" ? ["--scale", "2", "--border", "10"] : ["--crop"]), file];
  const r = spawnSync(exe, args, { encoding: "utf8", timeout: 120000 });
  if (r.status !== 0 || !existsSync(out)) { console.error(`Export to ${f} failed:\n${r.stderr || r.stdout}`); process.exit(1); }
  console.log(out);
}
