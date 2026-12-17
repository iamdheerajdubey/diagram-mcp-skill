import { cp, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

async function download(file, checksum, target, edit = bytes => bytes) {
  const response = await fetch(`https://raw.githubusercontent.com/jgraph/drawio/v32.8.8/${file}`,
    { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`${file} download failed: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== checksum) {
    throw new Error(`Unexpected checksum for ${file}.`);
  }
  await writeFile(target, edit(bytes));
}
await download("src/main/webapp/js/viewer-static.min.js",
  "fa771ed674e879aaea50a9fe3fb5133c1be084c3943e8186313d28734b84ddce", "dist/viewer.js");
await download("LICENSE",
  "43070e2d4e532684de521b885f385d0841030efa2b1a20bafb76133a5e1379c1", "dist/drawio-license.txt");
// Device icons. Keep only the network families; the full bundle is seven times larger.
await download("src/main/webapp/js/stencils.min.js",
  "d36f8cd1c7e59f884446fa1d9f65b684b705b926e96210d4555b628c03c6b376", "dist/stencils.js",
  bytes => bytes.toString().split("\n")
    .filter(line => !line.startsWith("f['") || /^f\['(cisco\/|cisco19|networks|rack\/)/.test(line)).join("\n"));
await download("src/main/webapp/stencils/LICENSE",
  "f4098ff053b5954abbf69b15811ef06cd277847ca49934beda355c3d841ebdac", "dist/stencils-license.txt");
await cp("node_modules/@excalidraw/excalidraw/dist/prod/fonts", "dist/fonts", { recursive: true });
const react = await readFile("node_modules/react/LICENSE", "utf8");
const pdf = await readFile("node_modules/pdf-lib/LICENSE.md", "utf8");
const dagre = await readFile("node_modules/@dagrejs/dagre/LICENSE", "utf8");
const graphlib = await readFile("node_modules/@dagrejs/graphlib/LICENSE", "utf8");
await writeFile("dist/licenses.txt", [
  "draw.io v32.8.8, JGraph Ltd. See drawio-license.txt",
  "React and React DOM", react, "pdf-lib", pdf,
  "Dagre", dagre, "Graphlib", graphlib,
  "Excalidraw - MIT License\nCopyright (c) 2020 Excalidraw",
  react.slice(react.indexOf("Permission is hereby granted"))
].join("\n\n"));
