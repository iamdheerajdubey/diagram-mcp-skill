import { source, hasDetails } from "./graph.js";

const $ = id => document.getElementById(id);
const input = document.querySelector("input[type=file]");
const status = document.querySelector("[role=status]");
const sheet = document.querySelector("#sheet");
const openFile = document.querySelector("#open");
const preview = document.querySelector("#preview");
const empty = document.querySelector("#empty");
const links = document.querySelectorAll(".downloads a");
window.EXCALIDRAW_ASSET_PATH = "/";

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Could not load the draw.io viewer. Check your connection and try again."));
    document.head.append(script);
  });
}
let viewer;
function loadViewer() {
  viewer ??= loadScript("/viewer.js").then(() => loadScript("/stencils.js"));
  return viewer.catch(error => {
    viewer = undefined;
    throw error;
  });
}

async function iconFiles(icons) {
  await loadViewer();
  const files = {};
  for (const [kind, { width, height, style }] of Object.entries(icons)) {
    const host = document.createElement("div");
    const graph = new Graph(host);
    graph.insertVertex(graph.getDefaultParent(), null, "", 0, 0, width, height, style);
    const svg = new XMLSerializer().serializeToString(graph.getSvg(null, 4, 0));
    graph.destroy();
    files[kind] = { id: kind, mimeType: "image/svg+xml", created: 1,
      dataURL: "data:image/svg+xml;base64," + btoa(String.fromCharCode(...new TextEncoder().encode(svg))) };
  }
  return files;
}

function parseXml(text) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("Invalid draw.io XML.");
  return doc.documentElement;
}

async function drawio(text) {
  await loadViewer();
  let model = parseXml(text);
  if (model.nodeName === "mxfile") {
    if (model.children.length > 1) throw new Error("Export one draw.io page at a time.");
    model = model.firstElementChild;
  }
  if (model?.nodeName === "diagram") {
    model = model.firstElementChild || parseXml(Graph.decompress(model.textContent.trim()));
  }
  if (model?.nodeName !== "mxGraphModel") throw new Error("Expected a draw.io graph.");
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:-100000px;top:0";
  document.body.append(host);
  const graph = new Graph(host);
  try {
    graph.setEnabled(false);
    new mxCodec(model.ownerDocument).decode(model, graph.getModel());
    graph.refresh();
    const bounds = graph.getGraphBounds();
    if (!bounds.width && !bounds.height) throw new Error("The graph has no visible shapes.");
    const svg = graph.getSvg("#ffffff", 2, 12);
    for (const image of svg.querySelectorAll("image,img")) {
      const src = image.getAttribute("href") || image.getAttribute("xlink:href") || image.getAttribute("src");
      if (src && !src.startsWith("data:")) throw new Error("Embed external images before exporting.");
    }
    const image = new Image();
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    const png = await new Promise(resolve => canvas.toBlob(resolve));
    if (!png) throw new Error("Diagram too large for this browser.");
    return { png };
  } finally {
    graph.destroy();
    host.remove();
  }
}

async function sketch(text) {
  const data = JSON.parse(text);
  const raw = Array.isArray(data) ? data : data?.elements;
  if (!Array.isArray(raw)) throw new Error("Expected an Excalidraw elements array.");
  const { convertToExcalidrawElements, restore, exportToBlob, serializeAsJSON, FONT_FAMILY } =
    await import("@excalidraw/excalidraw");
  const real = raw.filter(el => el.type !== "cameraUpdate");
  if (real.some(el => ["restoreCheckpoint", "delete"].includes(el.type))) {
    throw new Error("Export the full scene, not checkpoint changes.");
  }
  const native = data.type === "excalidraw";
  const scene = restore(native ? data : {
    elements: convertToExcalidrawElements(real.map(el => el.label ? {
      ...el, label: { textAlign: "center", verticalAlign: "middle", ...el.label }
    } : el), { regenerateIds: false }).map(el => el.type === "text" ?
      { ...el, fontFamily: FONT_FAMILY.Excalifont } : el),
    files: data.icons ? await iconFiles(data.icons) : undefined
  }, null, null);
  const elements = scene.elements.filter(el => !el.isDeleted);
  if (!elements.length) throw new Error("No visible Excalidraw elements.");
  const { files, appState } = scene;
  const png = await exportToBlob({ elements, files, mimeType: "image/png",
    getDimensions: (width, height) => ({ width: width * 2, height: height * 2, scale: 2 }),
    appState: { ...appState, exportBackground: true, exportScale: 2, exportWithDarkMode: false } });
  const editable = new Blob([serializeAsJSON(elements, appState, files, "local")], { type: "application/json" });
  return { png, editable };
}

function download(id, blob, name) {
  const link = document.getElementById(id);
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.hidden = false;
}

function clearPreview() {
  preview.hidden = true;
  empty.hidden = false;
  $("title").textContent = "Untitled diagram";
  $("size").textContent = "";
  for (const link of links) {
    if (link.href) URL.revokeObjectURL(link.href);
    link.removeAttribute("href");
    link.hidden = link.id === "editable";
  }
}

let history = [];
let position = -1;
let busy = false;
let pending = "";
let aside = null; // an answer given before there is any diagram
let zoom = 1;
const current = () => history[position]?.scene;

function controls() {
  sheet.setAttribute("aria-busy", busy);
  for (const button of document.querySelectorAll("main button, select, #table")) button.disabled = busy;
  $("undo").disabled = busy || position <= 0;
  $("redo").disabled = busy || position + 1 >= history.length;
  $("cables").hidden = !hasDetails(current());
  $("improve").disabled = busy || !current();
  $("prompt").placeholder = current() ? "Ask for a change" : "Describe a network or a process";
  $("send").textContent = busy ? "Working…" : current() ? "Update" : "Draw";
  for (const id of ["less", "more", "fit"]) $(id).disabled = busy || preview.hidden;
}

function conversation() {
  const log = $("conversation");
  log.replaceChildren();
  function message(tag, text, className = "") {
    const item = document.createElement(tag);
    item.textContent = text;
    item.className = className;
    log.append(item);
  }
  if (!current() && !pending && !preview.hidden) {
    message("p", "Imported files are preview-only. Drawing starts a new diagram.");
  }
  for (const { prompt, scene, answer } of [...history.slice(0, position + 1), ...(aside ? [aside] : [])]) {
    message("p", prompt, "request");
    message("p", answer || (typeof scene.summary === "string" ? scene.summary : scene.title));
  }
  if (pending) {
    message("p", pending, "request");
    message("p", "Drawing. This can take a minute.", "working");
  }
  log.scrollTop = log.scrollHeight;
}

function save() {
  try {
    localStorage.setItem("studio-v1", JSON.stringify({ history, position, style: $("style").value, table: $("table").checked }));
  } catch {
    status.textContent = "Could not save history on this device.";
  }
}

async function work(action) {
  if (busy) return;
  busy = true;
  controls();
  status.className = "";
  status.textContent = "";
  try {
    await action();
  } catch (error) {
    status.className = "error";
    status.textContent = error.message;
    status.scrollIntoView({ block: "nearest" });
  } finally {
    busy = false;
    controls();
  }
}

async function render(text, filename) {
    status.textContent = "Rendering diagram…";
    const xml = text.trimStart().startsWith("<");
    const { png, editable } = await (xml ? drawio(text) : sketch(text));
    const { PDFDocument } = await import("pdf-lib");
    const pdf = await PDFDocument.create();
    const image = await pdf.embedPng(await png.arrayBuffer());
    const size = image.scale(72 / 192);
    pdf.addPage([size.width, size.height]).drawImage(image, size);
    const bytes = await pdf.save();
    const base = filename.replace(/(\.elements)?\.[^.]+$/i, "");
    clearPreview();
    download("pdf", new Blob([bytes], { type: "application/pdf" }), base + ".pdf");
    download("png", png, base + ".png");
    const ext = xml ? ".drawio" : ".excalidraw";
    $("editable").textContent = "Save " + ext;
    download("editable", editable || new Blob([text], { type: "application/xml" }), base + ext);
    preview.src = $("png").href;
    preview.hidden = false;
    empty.hidden = true;
    $("title").textContent = base;
    fit();
    status.textContent = "";
    $("size").textContent = `${image.width} × ${image.height} px`;
}

function fit() {
  zoom = 1;
  preview.removeAttribute("style");
}
function resize(factor) {
  const width = preview.clientWidth / zoom;
  zoom = Math.max(.25, Math.min(5, zoom * factor));
  preview.style.cssText = `max-width:none;max-height:none;width:${width * zoom}px`;
}
$("more").onclick = () => resize(1.25);
$("less").onclick = () => resize(.8);
$("fit").onclick = fit;

async function display(scene) {
  const name = scene?.title?.replace?.(/[^\p{L}\p{N} _-]/gu, "").trim() || "diagram";
  const style = $("style").value;
  await render(source(scene, style, { table: $("table").checked }), name + (style === "formal" ? ".drawio" : ".json"));
}

async function add(prompt, scene) {
  // No devices means the AI answered in words. Keep the diagram as it is.
  const answer = scene?.nodes?.length === 0 && typeof scene.summary === "string" && scene.summary.trim();
  if (answer && !current()) {
    aside = { prompt, answer };
    return conversation();
  }
  if (!answer) await display(scene);
  aside = null;
  history = [...history.slice(0, position + 1), answer ? { prompt, answer, scene: current() } : { prompt, scene }].slice(-20);
  position = history.length - 1;
  conversation();
  save();
}

function move(index) {
  return work(async () => {
    await display(history[index].scene);
    position = index;
    conversation();
    save();
  });
}
$("undo").onclick = () => move(position - 1);
$("redo").onclick = () => move(position + 1);
$("table").onchange = $("style").onchange = () => { if (current()) move(position); };
$("example").onclick = () => work(() => add("Show a small office network.", {
  title: "Office network", summary: "Example diagram. Ask for a change, such as “add a DMZ with two web servers”.",
  direction: "TB",
  nodes: [
    { id: "net", label: "Internet", kind: "cloud" },
    { id: "fw", label: "FW-01", detail: "10.0.0.1/24", kind: "firewall" },
    { id: "core", label: "CORE-SW-01", detail: "10.0.0.2/24", kind: "l3switch" },
    { id: "acc1", label: "ACC-SW-01", detail: "Floor 1", kind: "switch" },
    { id: "acc2", label: "ACC-SW-02", detail: "Floor 2", kind: "switch" },
    { id: "srv", label: "File server", detail: "10.0.10.20", kind: "server" },
    { id: "pc", label: "Workstations", detail: "VLAN 20", kind: "pc" },
    { id: "phone", label: "IP phones", detail: "VLAN 30", kind: "phone" },
    { id: "ap", label: "AP-01", detail: "VLAN 40", kind: "ap" },
    { id: "print", label: "Printer", detail: "VLAN 20", kind: "printer" }
  ],
  edges: [
    { from: "net", to: "fw", toPort: "wan1", type: "wan", speed: "500M" },
    { from: "fw", to: "core", fromPort: "port1", toPort: "Gi1/0/1", type: "lan", speed: "1G", vlan: "trunk" },
    { from: "core", to: "acc1", fromPort: "Te1/1/1", toPort: "Te1/1/1", type: "lan", bundle: "Po1", speed: "10G", vlan: "trunk" },
    { from: "core", to: "acc1", fromPort: "Te1/1/2", toPort: "Te1/1/2", type: "lan", bundle: "Po1", speed: "10G", vlan: "trunk" },
    { from: "core", to: "srv", fromPort: "Gi1/0/10", toPort: "eth0", type: "lan", speed: "1G", vlan: "10" },
    { from: "core", to: "acc2", fromPort: "Te1/1/3", toPort: "Te1/1/1", type: "lan", bundle: "Po2", speed: "10G", vlan: "trunk" },
    { from: "core", to: "acc2", fromPort: "Te1/1/4", toPort: "Te1/1/2", type: "lan", bundle: "Po2", speed: "10G", vlan: "trunk" },
    { from: "acc1", to: "pc", type: "lan", vlan: "20" }, { from: "acc1", to: "phone", type: "lan", vlan: "30" },
    { from: "acc2", to: "ap", type: "lan", vlan: "40" }, { from: "acc2", to: "print", type: "lan", vlan: "20" }
  ]
}));

for (const button of document.querySelectorAll("[data-prompt]")) {
  button.onclick = () => {
    $("prompt").value = button.dataset.prompt;
    $("prompt").focus();
  };
}

window.addEventListener("pageshow", event => {
  if (event.persisted) location.reload();
});

async function request(prompt) {
  const response = await fetch("/api/diagram", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, current: current(), earlier: [...history.slice(0, position + 1), ...(aside ? [aside] : [])].slice(-6)
      .map(({ prompt, scene, answer }) => ({ request: prompt.slice(0, 600), reply: String(answer || scene.summary || "").slice(0, 600) })) }),
    signal: AbortSignal.timeout(100000)
  });
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("AI service unavailable. Please check the deployment.");
  }
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || "AI request failed.");
  }
  return result;
}

function ask(prompt, typed) {
  return work(async () => {
    pending = prompt;
    if (typed) $("prompt").value = "";
    conversation();
    try {
      const scene = await request(prompt);
      pending = "";
      await add(prompt, scene);
    } catch (error) {
      pending = "";
      conversation();
      if (typed && !$("prompt").value) $("prompt").value = prompt;
      throw error;
    }
  });
}
$("chat").onsubmit = event => {
  event.preventDefault();
  const prompt = $("prompt").value.trim();
  if (prompt) ask(prompt, true);
};
$("prompt").onkeydown = event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (!busy) $("chat").requestSubmit();
  }
};
$("improve").onclick = () => ask("Improve layout, simplify labels and reduce line crossings. Show network equipment with device icons. Keep all facts and connections.");

function reset() {
  aside = null;
  history = [];
  position = -1;
  clearPreview();
  status.textContent = "";
  status.className = "";
  conversation();
  controls();
}
$("new").onclick = () => {
  if (current() && !confirm("Clear this diagram and its saved versions? Download any versions you need first.")) return;
  reset();
  $("prompt").value = "";
  save();
};

function importFile(file) {
  if (!file || busy) return;
  if (current() && !confirm("Replace this diagram and its saved versions with a preview?")) return;
  return work(async () => {
    if (!current()) clearPreview();
    await render(await file.text(), file.name);
    history = [];
    position = -1;
    conversation();
    save();
  });
}

openFile.onclick = () => input.click();
input.onchange = () => {
  importFile(input.files[0]);
  input.value = "";
};
sheet.ondragover = event => {
  event.preventDefault();
  sheet.classList.add("over");
};
sheet.ondragleave = () => sheet.classList.remove("over");
sheet.ondrop = event => {
  event.preventDefault();
  sheet.classList.remove("over");
  importFile(event.dataTransfer.files[0]);
};
reset();
work(async () => {
  const saved = JSON.parse(localStorage.getItem("studio-v1") || "null");
  if (saved?.history?.length) {
    $("style").value = saved.style;
    $("table").checked = saved.table !== false;
    await display(saved.history[saved.position].scene);
    history = saved.history;
    position = saved.position;
    conversation();
  }
});
