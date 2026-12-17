import test from "node:test";
import assert from "node:assert/strict";
import { launch, openRenderer } from "./render.mjs";
import { PDFDocument } from "pdf-lib";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { onRequestPost } from "../functions/api/diagram.js";
import { onRequest } from "../functions/_middleware.js";
import { source } from "../graph.js";
import { devices } from "../devices.js";

test("the AI request stops at redirects and reports the configuration problem", async t => {
  const router = t.mock.method(globalThis, "fetch", async (url, options) => {
    if (options.redirect !== "manual") throw new TypeError("Unsupported Worker redirect mode");
    return Response.redirect("https://other.invalid/", 307);
  });
  const response = await onRequestPost({
    request: new Request("https://press.invalid/api/diagram", {
      method: "POST", body: JSON.stringify({ prompt: "Draw a flowchart" })
    }),
    env: { AI_BASE_URL: "https://model.invalid/v1", AI_KEY: "test-only" },
    data: { authorized: true }
  });
  assert.equal(router.mock.callCount(), 1);
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /redirected/);
});

test("studio requires access, revises and restores diagrams, preserves the last valid export", async t => {
  const browser = await launch();
  t.after(() => browser.close());
  const page = await openRenderer(browser);
  page.setDefaultTimeout(10000);
  const env = { AI_BASE_URL: "https://model.invalid/v1", AI_KEY: "test-only", STUDIO_CODE: "testonly" };
  const inputs = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://model.invalid/v1/chat/completions");
    const input = JSON.parse(JSON.parse(options.body).messages[1].content);
    inputs.push(input);
    const scene = { title: input.current ? "Updated" : "Initial",
      nodes: [{ id: "a", label: "Review", kind: "process" }, { id: "b", label: "Done", kind: "terminal" }],
      edges: [{ from: "a", to: input.request === "broken" ? "missing" : "b" }] };
    return Response.json({ choices: [{ message: { content: JSON.stringify(scene) } }] });
  });
  await page.route("https://press.invalid/**", async route => {
    const req = route.request();
    const request = new Request(req.url(), { method: req.method(), headers: await req.allHeaders(), body: req.postData() });
    const data = {};
    const next = () => req.url().endsWith("/api/diagram") ? onRequestPost({ request, env, data }) : new Response(null, { status: 204 });
    const res = await onRequest({ request, env, data, next });
    if (res.status === 204) return route.fallback();
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() });
  });
  await page.reload();
  assert.equal(await page.locator("#prompt").count(), 0);
  const request = new Request("https://press.invalid/api/diagram", {
    method: "POST", headers: { Origin: "https://press.invalid" }
  });
  assert.equal((await onRequest({ request, env })).status, 401);
  await page.fill("[name=password]", "bad-test");
  await page.click("button");
  await page.waitForSelector("[role=alert]");
  assert.equal(inputs.length, 0);
  await page.fill("[name=password]", env.STUDIO_CODE);
  await page.click("button");
  await page.fill("#prompt", "Draw the review process");
  await page.click("#send");
  await page.waitForSelector("#png[href]");
  assert.equal(await page.innerText("#title"), "Initial");
  await page.click("#improve");
  await page.waitForSelector("#undo:enabled");
  assert.equal(inputs[1].current.title, "Initial");
  await page.click("#undo");
  await page.waitForSelector("#redo:enabled");
  assert.equal(await page.innerText("#title"), "Initial");
  await page.click("#redo");
  await page.waitForSelector("#undo:enabled");
  await page.selectOption("#style", "sketch");
  await page.waitForSelector('#editable[download$=".excalidraw"]');
  await page.fill("#prompt", "broken");
  await page.click("#send");
  await page.waitForSelector("#send:enabled");
  assert.equal(inputs.at(-1).request, "broken");
  assert.match(await page.innerText("[role=status]"), /missing endpoint/);
  assert.equal(await page.innerText("#title"), "Updated");
  assert.ok(await page.getAttribute("#pdf", "href"));
  await page.reload();
  await page.waitForSelector("#png[href]");
  assert.equal(await page.innerText("#title"), "Updated");
  assert.ok(!await page.evaluate(() => JSON.stringify(localStorage)).then(s => s.includes(env.STUDIO_CODE)));
  await page.click("form[action='/logout'] button");
  await page.waitForSelector("[name=password]");
  await page.reload();
  assert.equal(await page.locator("#prompt").count(), 0);
});

test("sending before the app has loaded does not lose the request", async t => {
  const browser = await launch();
  t.after(() => browser.close());
  const page = await openRenderer(browser);
  let open;
  const gate = new Promise(resolve => { open = resolve; });
  await page.route("**/assets/index-*.js", async route => { await gate; await route.fallback(); });
  await page.reload({ waitUntil: "commit" });
  await page.fill("#prompt", "Draw a network");
  assert.ok(await page.isDisabled("#send"));
  open();
  await page.waitForSelector("#send:enabled");
  assert.equal(await page.inputValue("#prompt"), "Draw a network");
});

test("network equipment is drawn with device icons in both styles", async t => {
  const kinds = Object.keys(devices);
  const scene = { title: "Devices", direction: "TB",
    nodes: kinds.map(kind => ({ id: kind, label: kind.toUpperCase(), detail: "10.0.0.1", kind })),
    edges: [{ from: "firewall", to: "l3switch", label: "Gi1/0/1" }, { from: "router", to: "vpn", label: "HA", peer: true }] };
  const formal = source(scene, "formal");
  assert.match(formal, /prIcon=firewall;/);
  assert.match(formal, /endArrow=none;/);
  const browser = await launch();
  t.after(() => browser.close());
  const page = await openRenderer(browser);
  await page.setInputFiles("input[type=file]", { name: "devices.drawio", mimeType: "text/xml", buffer: Buffer.from(formal) });
  await page.waitForSelector("#png[href]");
  // Every icon must paint something; a missing one would leave only its name on the page.
  const blank = await page.evaluate(list => list.filter(([, { width, height, style }]) => {
    const graph = new Graph(document.createElement("div"));
    graph.insertVertex(graph.getDefaultParent(), null, "", 0, 0, width, height, style);
    const custom = style.match(/prIcon=(\w+)/)?.[1] || style.match(/cisco19\.(\w+)/)?.[1];
    return !graph.getSvg(null, 1, 0).querySelector("path,rect,ellipse") ||
      (custom && !mxStencilRegistry.getStencil("mxgraph.cisco19." + custom));
  }).map(([kind]) => kind), Object.entries(devices));
  assert.deepEqual(blank, []);
  const sketch = JSON.parse(source(scene, "sketch"));
  assert.equal(sketch.elements.filter(el => el.type === "image").length, kinds.length);
  await page.setInputFiles("input[type=file]", { name: "devices.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sketch)) });
  await page.waitForSelector('#editable[download="devices.excalidraw"]');
  assert.equal(await page.locator(".error").count(), 0);
});

test("the AI checks its answer once and corrects missing facts", async t => {
  const nodes = [{ id: "sw", label: "SW-01", kind: "switch" }, { id: "fw", label: "FW-01", kind: "firewall" }];
  const good = { title: "Cabling", nodes, edges: [{ from: "fw", to: "sw", fromPort: "port1", toPort: "1/1/7", type: "lan", vlan: "30,40" }] };
  const bad = { ...good, edges: [{ from: "fw", to: "sw", vlan: "30" }] };
  const run = async (...answers) => {
    const bodies = [];
    const router = t.mock.method(globalThis, "fetch", async (url, options) => {
      bodies.push(JSON.parse(options.body));
      const answer = answers[bodies.length - 1];
      if (!answer) return new Response("down", { status: 500 });
      return Response.json({ choices: [{ message: { content: typeof answer === "string" ? answer : JSON.stringify(answer) } }] });
    });
    const response = await onRequestPost({
      request: new Request("https://press.invalid/api/diagram", { method: "POST",
        body: JSON.stringify({ prompt: "Connect FW-01 port1 to SW-01 1/1/7, VLAN 30,40" }) }),
      env: { AI_BASE_URL: "https://model.invalid/v1", AI_KEY: "test-only" }, data: { authorized: true }
    });
    router.mock.restore();
    return { bodies, status: response.status, scene: await response.json() };
  };
  const right = await run(good);
  assert.equal(right.bodies.length, 1);
  const fixed = await run(bad, good);
  assert.equal(fixed.bodies.length, 2);
  assert.match(fixed.bodies[1].messages.at(-1).content, /1\/1\/7, 40\./);
  assert.deepEqual(fixed.scene, good);
  assert.deepEqual((await run(bad)).scene, bad); // a failed second call keeps the first answer
  assert.deepEqual((await run("not json", good)).scene, good);
  assert.equal((await run("not json", "still not")).status, 502);
});

test("cables get colours, a key and a table that can be switched off", async t => {
  const scene = { title: "Rack cabling", nodes: [{ id: "a", label: "SW-A", kind: "l3switch" }, { id: "b", label: "SW-B", kind: "l3switch" },
    { id: "f", label: "FW-1", kind: "firewall" }], edges: [
    { from: "a", to: "b", type: "isl", bundle: "Po1" },
    { from: "f", to: "a", fromPort: "eth1", toPort: "Gi0/1", type: "lan", bundle: "Po7", speed: "1G" },
    { from: "f", to: "b", fromPort: "eth2", toPort: "Gi0/1", type: "lan", bundle: "Po7", speed: "1G" },
    { from: "f", to: "a", fromPort: "eth7", toPort: "Gi0/3", type: "lan", label: "HA1", vlan: 77, note: 'spare <"&' }] };
  for (const style of ["formal", "sketch"]) {
    const full = source(scene, style), plain = source(scene, style, { table: false });
    for (const text of ["Switch interconnect", "Po7", "eth7 – Gi0/3  HA1", "#c46200"]) {
      assert.ok(full.includes(text) && plain.includes(text), `${style}: ${text}`);
    }
    assert.ok(full.includes("Speed") && full.includes("77") && !plain.includes("Speed"));
  }
  const browser = await launch();
  t.after(() => browser.close());
  const page = await openRenderer(browser);
  await page.route("**/api/diagram", route => route.fulfill({ json: scene }));
  await page.fill("#prompt", "Draw the cabling");
  assert.ok(await page.isHidden("#cables"));
  await page.click("#send");
  await page.waitForSelector("#png[href]");
  const height = () => page.locator("#preview").evaluate(img => img.naturalHeight);
  const before = await height();
  await page.uncheck("#table");
  await page.waitForFunction(old => document.querySelector("#preview").naturalHeight < old - 100, before);
  await page.reload();
  await page.waitForSelector("#png[href]");
  assert.ok(!await page.isChecked("#table"));
  assert.ok(await height() < before);
});

test("areas, traffic direction and answers in words", async t => {
  const scene = { title: "Two zones", groups: [{ id: "site", label: "Plant" }, { id: "dmz", label: "DMZ", parent: "site" },
    { id: "x", label: "Loop A", parent: "y" }, { id: "y", label: "Loop B", parent: "x" }, { id: "none", label: "Nobody here" }],
  nodes: [{ id: "pc", label: "PC", kind: "pc", group: "site" }, { id: "srv", label: "SRV", kind: "server", group: "dmz" },
    { id: "far", label: "FAR", kind: "server", group: "x" }, { id: "odd", label: "ODD", kind: "server", group: "missing" }],
  edges: [{ from: "pc", to: "srv", type: "flow", label: "1 ask" }, { from: "srv", to: "pc", type: "flow", label: "2 answer" },
    { from: "srv", to: "far", type: "logical", note: "only in the table" }] };
  for (const style of ["formal", "sketch"]) {
    const drawn = source(scene, style);
    for (const text of ["Plant", "DMZ", "Loop A", "↓ 1 ask", "↑ 2 answer", "only in the table"]) assert.ok(drawn.includes(text), `${style}: ${text}`);
    assert.ok(!drawn.includes("Nobody here"));
  }
  const browser = await launch();
  t.after(() => browser.close());
  const page = await openRenderer(browser);
  const sent = [];
  const answer = text => ({ title: "", nodes: [], edges: [], summary: text });
  const replies = [answer("Hello."), scene, answer("Yes, SRV is."), scene];
  await page.route("**/api/diagram", route => { sent.push(route.request().postDataJSON()); return route.fulfill({ json: replies[sent.length - 1] }); });
  const say = async text => {
    const count = sent.length;
    await page.fill("#prompt", text);
    await page.click("#send");
    await page.waitForFunction(() => /Draw|Update/.test(document.querySelector("#send").textContent));
    assert.equal(sent.length, count + 1);
    assert.equal(await page.locator(".error").count(), 0);
  };
  await say("hi");
  assert.match(await page.innerText("#conversation"), /Hello\./);
  assert.ok(await page.isHidden("#preview"));
  await say("draw two zones");
  const picture = await page.getAttribute("#preview", "src");
  await say("any single point of failure?");
  assert.equal(await page.getAttribute("#preview", "src"), picture);
  assert.match(await page.innerText("#conversation"), /Yes, SRV is\./);
  await say("fix it");
  assert.equal(sent[3].earlier.at(-1).reply, "Yes, SRV is.");
  assert.equal(sent[3].current.title, "Two zones");
  await page.reload();
  await page.waitForSelector("#png[href]");
  assert.match(await page.innerText("#conversation"), /Yes, SRV is\./);
});

const xml = `<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
<mxCell id="a" value="Review" style="rounded=1;html=1;fillColor=#bce6cd;" vertex="1" parent="1">
<mxGeometry x="30" y="20" width="130" height="60" as="geometry"/></mxCell>
</root></mxGraphModel></diagram></mxfile>`;
const sketch = JSON.stringify([{ type: "cameraUpdate" }, { id: "a", type: "rectangle",
  x: 10, y: 10, width: 150, height: 70, label: { text: "Review" }, backgroundColor: "#bce6cd" }]);

test("parallel agent exports, editable round trip and invalid file recovery", async t => {
  const dir = await mkdtemp(join(tmpdir(), "diagram-press-"));
  t.after(() => rm(dir, { recursive: true }));
  const exec = promisify(execFile);
  await Promise.all([["flow.drawio", xml], ["draft.elements.json", sketch]].map(async ([name, text]) => {
    const file = join(dir, name);
    await writeFile(file, text);
    await exec(process.execPath, ["tools/render.mjs", file]);
    const base = join(dir, name.split(".")[0]);
    const pdf = await PDFDocument.load(await readFile(base + ".pdf"));
    const png = await readFile(base + ".png");
    assert.equal(pdf.getPageCount(), 1);
    assert.equal(pdf.getPage(0).getWidth(), png.readUInt32BE(16) * 72 / 192);
    assert.equal(pdf.getPage(0).getHeight(), png.readUInt32BE(20) * 72 / 192);
    await assert.rejects(exec(process.execPath, ["tools/render.mjs", file]), /Already exists/);
  }));
  const editable = join(dir, "draft.excalidraw");
  assert.ok(JSON.parse(await readFile(editable)).elements.some(el => el.text === "Review"));
  const browser = await launch();
  t.after(() => browser.close());
  const page = await openRenderer(browser);
  const input = page.locator("input[type=file]");
  for (const file of [join(dir, "flow.drawio"), editable]) {
    await input.setInputFiles(file);
    await page.locator("#png[href]").waitFor();
    const darkPixels = await page.locator("img#preview").evaluate(async img => {
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(canvas.width / 4, canvas.height / 4, canvas.width / 2, canvas.height / 2)
        .data.filter((v, i) => i % 4 === 0 && v < 100).length;
    });
    assert.ok(darkPixels > 40, `Missing central text: ${file}`);
  }
  await input.setInputFiles({ name: "broken.drawio", mimeType: "text/xml", buffer: Buffer.from("<broken") });
  await page.locator(".error").waitFor();
  assert.equal(await page.locator(".downloads a[href]").count(), 0);
});
