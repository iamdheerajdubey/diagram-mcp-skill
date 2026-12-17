import { chromium } from "playwright-core";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));

export async function launch() {
  const failures = [];
  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ channel, chromiumSandbox: true });
    } catch (error) {
      failures.push(error.message.split("\n")[0]);
    }
  }
  throw new Error(`Cannot start Edge or Chrome: ${failures.join("; ")}`);
}

export async function openRenderer(browser, hosted = false) {
  const page = await browser.newPage({ serviceWorkers: "block" });
  const origin = hosted ? "https://diagram-press.pages.dev" : "https://press.invalid";
  if (!hosted) {
    if (!existsSync(path.join(dist, "index.html"))) throw new Error("Run npm run build first.");
    // Serve the static build inside this tab, without opening a listening port.
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      const file = path.resolve(dist, url.pathname.slice(1) || "index.html");
      if (url.origin !== origin || !file.startsWith(dist) || !existsSync(file)) return route.abort();
      return route.fulfill({ path: file });
    });
  }
  await page.goto(origin);
  if (hosted && await page.locator("input[name=password]").count()) {
    if (!process.env.STUDIO_CODE) throw new Error("Set STUDIO_CODE privately or use npm run build for offline export.");
    await page.fill("input[name=password]", process.env.STUDIO_CODE);
    await Promise.all([page.waitForNavigation(), page.click("form[action='/login'] button")]);
  }
  if (!await page.locator("input[type=file]").count()) {
    throw new Error("Studio unavailable. Check the access password and deployment.");
  }
  return page;
}

async function run(file, format = "both") {
  if (!file || !existsSync(file) || !/\.(drawio|xml|excalidraw|json)$/i.test(file) ||
      !["png", "pdf", "both"].includes(format)) {
    throw new Error("Usage: node tools/render.mjs <diagram file> [png|pdf|both]");
  }
  const base = file.replace(/(\.elements)?\.[^.]+$/i, "");
  const outputs = format === "both" ? ["png", "pdf"] : [format];
  if (/\.json$/i.test(file)) outputs.push("excalidraw");
  for (const ext of outputs) {
    if (existsSync(`${base}.${ext}`)) throw new Error(`Already exists: ${base}.${ext}. Use a new name.`);
  }
  const browser = await launch();
  try {
    const hosted = process.env.DIAGRAM_PRESS_HOSTED === "1" || !existsSync(path.join(dist, "index.html"));
    const page = await openRenderer(browser, hosted);
    await page.locator("input[type=file]").setInputFiles(file);
    await page.locator("#png[href], .error").first().waitFor({ timeout: 60000 });
    if (await page.locator(".error").count()) throw new Error(await page.locator(".error").innerText());
    for (const ext of outputs) {
      const download = page.waitForEvent("download");
      await page.locator(ext === "excalidraw" ? "#editable" : `#${ext}`).click();
      const output = `${base}.${ext}`;
      const stream = await (await download).createReadStream();
      await writeFile(output, stream, { flag: "wx" });
      console.log(output);
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  run(...process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
