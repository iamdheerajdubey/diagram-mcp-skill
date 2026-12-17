import dagre from "@dagrejs/dagre";
import { devices, linkTypes, bundleColors } from "./devices.js";

const colors = {
  terminal: ["#d9f3e1", "#3f7a57"],
  process: ["#dcecfa", "#40709c"],
  decision: ["#fbeeb8", "#8f6f1f"],
  data: ["#e6e0f5", "#6d5a9c"]
};

export function validate(scene) {
  const validText = (s, max) => typeof s === "string" && s.trim() && s.length <= max;
  const ids = new Set();
  if (!validText(scene?.title, 120) || !Array.isArray(scene.nodes) || !scene.nodes.length ||
      scene.nodes.length > 40 || !Array.isArray(scene.edges) || scene.edges.length > 70) {
    throw new Error("Expected a titled diagram with 1–40 nodes and up to 70 connections.");
  }
  for (const node of scene.nodes) {
    if (!validText(node?.id, 40) || !/^[\w-]+$/.test(node.id) || ids.has(node.id) ||
        !validText(node.label, 60) ||
        (node.detail != null && (typeof node.detail !== "string" || node.detail.length > 60))) {
      throw new Error("Invalid or duplicate shape. Try a shorter description.");
    }
    ids.add(node.id);
  }
  for (const edge of scene.edges) {
    if (!ids.has(edge?.from) || !ids.has(edge.to) ||
        (edge.label != null && (typeof edge.label !== "string" || edge.label.length > 30))) {
      throw new Error("A connection has a missing endpoint or invalid label. Try again.");
    }
  }
}

function escapeXml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("\n", "&#10;");
}

// Dagre ends lines at a shape's bounding box. Move the end onto the diamond or ellipse itself.
function touch({ x, y, width, height }, kind, toward) {
  const dx = toward.x - x, dy = toward.y - y;
  const a = Math.abs(dx) / (width / 2), b = Math.abs(dy) / (height / 2);
  const reach = kind === "decision" ? a + b : Math.hypot(a, b);
  return { x: x + dx / reach, y: y + dy / reach };
}

function pointAlong(points, at) {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let left = at * lengths.reduce((sum, length) => sum + length, 0);
  const i = Math.max(0, lengths.findIndex(length => (left -= length) <= 0));
  const part = 1 + left / (lengths[i] || 1);
  return { x: points[i].x + (points[i + 1].x - points[i].x) * part, y: points[i].y + (points[i + 1].y - points[i].y) * part };
}

// Slide each group's label along its links to the spot that hides the least.
function placeLabels(lines, groups, spots, titles) {
  const overlap = (a, b) => Math.max(0, Math.min(a.x + a.width / 2, b.x + b.width / 2) - Math.max(a.x - a.width / 2, b.x - b.width / 2)) *
    Math.max(0, Math.min(a.y + a.height / 2, b.y + b.height / 2) - Math.max(a.y - a.height / 2, b.y - b.height / 2));
  const taken = [...spots.values()].map(({ x, y, width, labelled }) =>
    ({ x: x + width / 2, y: (y + labelled) / 2, width: width + 20, height: labelled - y + 16 })).concat(titles);
  const byIndex = new Map(lines.map(line => [line.i, line]));
  const notes = new Map();
  for (const { links, text, width, height, aim, across } of groups) {
    if (!text) continue;
    const first = byIndex.get(links[0]).edge.from;
    const options = Array.from({ length: 33 }, (_, k) => 0.1 + k * 0.025).map(at => {
      const all = links.map(i => pointAlong(byIndex.get(i).points, byIndex.get(i).edge.from === first ? at : 1 - at));
      const spot = { at, width, height, x: all.reduce((sum, p) => sum + p.x, 0) / all.length, y: all.reduce((sum, p) => sum + p.y, 0) / all.length };
      let cost = Math.abs(at - (across ? 0.5 : aim)) * 60 + taken.reduce((sum, box) => sum + overlap(spot, box) * 2, 0);
      for (const { i, points } of lines) {
        if (links.includes(i)) continue;
        for (let step = 0; step <= 40; step++) {
          if (overlap(spot, { ...pointAlong(points, step / 40), width: 2, height: 2 })) cost += 12;
        }
      }
      return { spot, cost };
    });
    const { spot } = options.reduce((best, next) => next.cost < best.cost ? next : best);
    taken.push(spot);
    const holder = byIndex.get(links.at(-1));
    const at = holder.edge.from === first ? spot.at : 1 - spot.at;
    const own = pointAlong(holder.points, at);
    notes.set(holder.i, { ...spot, text, at, dx: spot.x - own.x, dy: spot.y - own.y });
  }
  return notes;
}

const clean = (value, max = 60) => value == null || typeof value === "object" ? "" : String(value).trim().slice(0, max);

// One colour per bundle or link type. Ordinary links stay neutral so the special ones stand out.
function tones(edges) {
  const names = [...new Set(edges.filter(edge => edge.bundle && edge.type === "lan").map(edge => edge.bundle))];
  return edge => {
    const type = linkTypes[edge.type];
    const place = names.indexOf(edge.bundle);
    if (edge.type === "lan" && place >= 0 && names.length <= bundleColors.length) {
      return { key: edge.bundle, name: edge.bundle, color: bundleColors[place], dashed: false };
    }
    return { key: edge.type, name: type.name, color: type.color, dashed: Boolean(type.dashed), arrow: Boolean(type.arrow) };
  };
}

// Named areas around devices: sites, zones, subnets, racks, levels. One may sit inside another.
function areas(scene) {
  const all = new Map((Array.isArray(scene.groups) ? scene.groups : []).slice(0, 20)
    .filter(group => /^[\w-]{1,40}$/.test(group?.id) && clean(group.label))
    .map(group => [group.id, { id: group.id, label: clean(group.label, 50), parent: group.parent, used: false }]));
  for (const group of all.values()) {
    for (let up = group, seen = new Set(); up; up = all.get(up.parent)) {
      if (seen.has(up)) group.parent = undefined;
      if (seen.has(up)) break;
      seen.add(up);
    }
    if (!all.has(group.parent)) group.parent = undefined;
  }
  for (const node of scene.nodes) {
    for (let up = all.get(node.group); up; up = all.get(up.parent)) up.used = true;
  }
  const kept = [...all.values()].filter(group => group.used);
  const level = group => group?.parent ? 1 + level(all.get(group.parent)) : 0;
  for (const group of kept) group.level = level(group);
  return kept.sort((a, b) => a.level - b.level);
}

// Dagre leaves huge gaps between rows once areas are used. Set the rows close together again and
// return the route of each link: straight, or bent only where it passes a row in between.
function tighten(graph, groups, sideways) {
  const [along, across, size] = sideways ? ["x", "y", "width"] : ["y", "x", "height"];
  const boxes = graph.nodes().filter(name => !graph.children(name).length).map(name => ({ name, box: graph.node(name) }));
  const rows = [...new Set(boxes.map(({ box }) => Math.round(box[along])))].sort((a, b) => a - b);
  const rowOf = box => rows.indexOf(Math.round(box[along]));
  const thick = rows.map((_, row) => Math.max(...boxes.filter(({ box }) => rowOf(box) === row).map(({ box }) => box[size])));
  const start = rows.map(() => 0), end = rows.map(() => 0);
  const within = name => graph.children(name).flatMap(child => graph.children(child).length ? within(child) : [child]);
  for (const { id, level } of groups) {
    const used = within(`g-${id}`).map(name => rowOf(graph.node(name)));
    const first = Math.min(...used), last = Math.max(...used);
    start[first] = Math.max(start[first], level + 1);
    end[last] = Math.max(end[last], level + 1);
  }
  const places = [thick[0] / 2];
  for (let row = 1; row < rows.length; row++) {
    const frame = end[row - 1] * 14 + start[row] * (sideways ? 14 : 42);
    places.push(places[row - 1] + (thick[row - 1] + thick[row]) / 2 + Math.max(graph.graph().ranksep, frame + 44));
  }
  const routes = new Map(graph.edges().map(edge => {
    const { points } = graph.edge(edge);
    const ends = [graph.node(edge.v), graph.node(edge.w)].map(rowOf);
    const step = ends[0] < ends[1] ? 1 : -1;
    const route = [];
    for (let row = ends[0] + step; row !== ends[1] && ends[0] !== ends[1]; row += step) {
      const i = points.findIndex((p, k) => k && (p[along] - rows[row]) * step >= 0);
      if (i < 1) continue;
      const a = points[i - 1], b = points[i], part = (rows[row] - a[along]) / (b[along] - a[along] || 1);
      route.push({ [along]: places[row], [across]: a[across] + (b[across] - a[across]) * part });
    }
    return [edge.name, { v: edge.v, route }];
  }));
  for (const { box } of boxes) box[along] = places[rowOf(box)];
  for (const [name, { v, route }] of routes) {
    const { w } = graph.edges().find(edge => edge.name === name);
    const [a, b] = [graph.node(v), graph.node(w)];
    const edge = (box, other) => ({ [across]: box[across], [along]: box[along] + Math.sign(other[along] - box[along]) * box[size] / 2 });
    graph.edge(v, w, name).points = [edge(a, b), ...route, edge(b, a)];
  }
}

const slot = 60;       // every device icon stands on the same baseline
const middle = 28;     // height of a sideways link above that baseline
const lineHeight = 17;

// The parts around the drawing: title, colour key and cable table. All come from the same links as the drawing.
function addSheet({ scene, edges, tone, isLink, table, shapes, cells, boxes, nodes }) {
  const links = edges.filter(isLink);
  const key = new Map(links.filter(edge => edge.type !== "other").map(edge => [tone(edge).key, tone(edge)]));
  const listed = table && links.some(detailed) ? links : [];
  const left = Math.min(...boxes.map(box => box.x - box.width / 2)), right = Math.max(...boxes.map(box => box.x + box.width / 2));
  const middle = (left + right) / 2;
  const top = Math.min(...boxes.map(box => box.y - box.height / 2));
  let y = Math.max(...boxes.map(box => box.y + box.height / 2)) + 36;
  let keyWidth = 0;
  let count = 0;
  const text = (value, x, top, width, height, { size = 12, bold = false, color = "#37352f", align = "left" } = {}) => {
    const name = `s${count++}`;
    shapes.push({ id: name, type: "text", text: value, fontSize: size, strokeColor: color, textAlign: align,
      x: align === "center" ? x + width / 2 : x, y: top + (height - size * 1.25) / 2 });
    cells.push(`<mxCell id="${name}" parent="1" vertex="1" value="${escapeXml(value)}" style="text;html=0;align=${align};verticalAlign=middle;spacing=0;fontSize=${size};fontStyle=${bold ? 1 : 0};fontColor=${color};"><mxGeometry x="${x}" y="${top}" width="${width}" height="${height}" as="geometry"/></mxCell>`);
  };
  const block = (x, top, width, height, fill, stroke) => {
    const name = `s${count++}`;
    shapes.push({ id: name, type: "rectangle", x, y: top, width, height, backgroundColor: fill, strokeColor: stroke, fillStyle: "solid", roughness: 0, strokeWidth: 1 });
    cells.push(`<mxCell id="${name}" parent="1" vertex="1" value="" style="shape=rectangle;fillColor=${fill};strokeColor=${stroke};"><mxGeometry x="${x}" y="${top}" width="${width}" height="${height}" as="geometry"/></mxCell>`);
  };
  if (key.size > 1) {
    const entries = [...key.values()].map(item => ({ ...item, width: item.name.length * 7.4 + 62 }));
    keyWidth = entries.reduce((sum, item) => sum + item.width, 0);
    let x = middle - keyWidth / 2 + 10;
    for (const { name, color, dashed, width } of entries) {
      const line = `s${count++}`;
      shapes.push({ id: line, type: "line", x, y: y + 10, points: [[0, 0], [26, 0]], strokeColor: color, ...(dashed && { strokeStyle: "dashed" }) });
      cells.push(`<mxCell id="${line}" parent="1" edge="1" style="endArrow=none;strokeWidth=3;strokeColor=${color};${dashed ? "dashed=1;" : ""}"><mxGeometry relative="1" as="geometry"><mxPoint x="${x}" y="${y + 10}" as="sourcePoint"/><mxPoint x="${x + 26}" y="${y + 10}" as="targetPoint"/></mxGeometry></mxCell>`);
      text(name, x + 33, y, width - 40, 20);
      x += width;
    }
    y += 40;
  }
  if (!listed.length) return;
  const name = key => nodes.get(key).text.split("\n")[0];
  const columns = [["From", edge => name(edge.from)], ["Port", edge => edge.fromPort], ["To", edge => name(edge.to)], ["Port", edge => edge.toPort],
    ["Link", edge => [edge.bundle, edge.label].filter(Boolean).join(" ") || (edge.type === "other" ? "" : linkTypes[edge.type].name)],
    ["Speed", edge => edge.speed], ["VLAN", edge => edge.vlan.replace(/^vlans?\s*/i, "")], ["Note", edge => edge.note]]
    .filter(([, read]) => listed.some(read))
    .map(([head, read]) => ({ head, read, width: Math.max(head.length, ...listed.map(edge => read(edge).length)) * 6.9 + 22 }));
  const total = columns.reduce((sum, column) => sum + column.width, 0);
  const row = 25, tall = row * (listed.length + 1);
  // Under the drawing, or beside it when that keeps everything larger on a screen.
  const drawn = Math.max(right - left, keyWidth);
  const size = (width, height) => Math.min(1.4 / width, 1 / height);
  const beside = size(drawn + 60 + total, Math.max(y - top, tall)) > size(Math.max(drawn, total), y - top + tall);
  const start = beside ? middle + drawn / 2 + 60 : middle - total / 2;
  if (beside) y = top;
  block(start, y, total, row, "#f6f5f4", "#c8c4be");
  listed.forEach((_, i) => block(start, y + row * (i + 1), total, row, "#ffffff", "#e5e3df"));
  let x = start;
  for (const { head, read, width } of columns) {
    text(head, x + 10, y, width - 12, row, { bold: true });
    listed.forEach((edge, i) => {
      const value = read(edge);
      if (value) text(value, x + 10, y + row * (i + 1), width - 12, row, head === "Link" ? { color: tone(edge).color } : {});
    });
    x += width;
  }
  const from = Math.min(left, start), to = Math.max(right, start + total);
  text(scene.title.trim(), from, top - 48, to - from, 28, { size: 18, bold: true, align: "center" });
}

const detailed = edge => Boolean(clean(edge.fromPort) || clean(edge.toPort) || clean(edge.note));
// Is there anything to list in a table? Steps of a flowchart are not links.
export function hasDetails(scene) {
  const equipment = new Set(scene?.nodes?.filter(node => Object.hasOwn(devices, node.kind)).map(node => node.id));
  return Boolean(scene?.edges?.some(edge => detailed(edge) && edge.from !== edge.to && equipment.has(edge.from) && equipment.has(edge.to)));
}

export function source(scene, style, { table = true } = {}) {
  validate(scene);
  const edges = scene.edges.map(edge => ({ from: edge.from, to: edge.to, peer: edge.peer === true, label: clean(edge.label, 30),
    fromPort: clean(edge.fromPort, 24), toPort: clean(edge.toPort, 24), bundle: clean(edge.bundle, 24), speed: clean(edge.speed, 16),
    vlan: clean(edge.vlan, 40), note: clean(edge.note),
    type: /^ha\s?-?\d?\b/i.test(clean(edge.label)) ? "ha" : Object.hasOwn(linkTypes, edge.type) ? edge.type : "other" }));
  const tone = tones(edges);
  const graph = new dagre.graphlib.Graph({ multigraph: true, compound: true });
  const sideways = scene.direction === "LR";
  const id = key => `n-${key}`;
  const nodes = new Map(scene.nodes.map(node => {
    const kind = Object.hasOwn(devices, node.kind) || Object.hasOwn(colors, node.kind) ? node.kind : "process";
    const detail = node.detail?.trim();
    return [node.id, { id: node.id, kind, device: devices[kind], text: node.label + (detail ? "\n" + detail : "") }];
  }));
  const rows = text => text.split("\n").length;
  const longest = text => Math.max(...text.split("\n").map(line => line.length));
  const labelRows = Math.max(0, ...[...nodes.values()].filter(node => node.device).map(node => rows(node.text)));
  for (const { id: key, kind, device, text } of nodes.values()) {
    if (device) {
      graph.setNode(id(key), { width: Math.max(device.width, longest(text) * 8) + 12, height: slot + labelRows * lineHeight + 8 });
      continue;
    }
    const decision = kind === "decision";
    const width = Math.max(158, Math.min(310, longest(text) * 10 + 44)) + (decision ? 44 : 0);
    const height = (decision ? 108 : 68) + (longest(text) > 25 ? 32 : 0) + (rows(text) - 1) * 20;
    graph.setNode(id(key), { width, height });
  }
  const groups = areas(scene);
  const area = key => `g-${key}`;
  for (const { id: key } of groups) graph.setNode(area(key), {});
  for (const { id: key, parent } of groups) if (parent) graph.setParent(area(key), area(parent));
  for (const node of scene.nodes) if (groups.some(group => group.id === node.group)) graph.setParent(id(node.id), area(node.group));
  // Make room for the area's name.
  for (const { id: key, label } of groups) {
    const inside = scene.nodes.filter(node => node.group === key);
    if (inside.length < 4) for (const node of inside) graph.node(id(node.id)).width = Math.max(graph.node(id(node.id)).width, label.length * 7.4);
  }
  const levels = groups.length ? groups.at(-1).level + 1 : 0;
  // Links between equals (HA pair, stack, vPC) must not push one device below the other.
  const equals = ({ from, to, peer, type }) => peer || ["isl", "heartbeat"].includes(type) ||
    type === "ha" && nodes.get(from).kind === nodes.get(to).kind;
  const peers = edges.map(edge => Boolean(equals(edge) && edge.from !== edge.to && nodes.get(edge.from).device && nodes.get(edge.to).device));
  const isLink = ({ from, to }) => Boolean(from !== to && nodes.get(from).device && nodes.get(to).device);
  const pair = ({ from, to }) => [from, to].sort().join(" ");
  // Links of one colour between the same two devices form a group and share one label, a line of text per link.
  const pairs = new Map();
  edges.forEach((edge, i) => {
    if (!isLink(edge)) return;
    if (!pairs.has(pair(edge))) pairs.set(pair(edge), []);
    const groups = pairs.get(pair(edge));
    const { key } = tone(edge);
    let group = groups.find(item => item.key === key && item.peer === peers[i]);
    if (!group) groups.push(group = { key, peer: peers[i], links: [] });
    group.links.push(i);
  });
  const describe = (group, first) => {
    const both = tone(edges[group.links[0]]).arrow && group.links.some(i => edges[i].from !== edges[group.links[0]].from);
    const lines = group.links.map(i => {
      const { from, fromPort, toPort, label, speed, vlan } = edges[i];
      const ports = (from === first ? [fromPort, toPort] : [toPort, fromPort]).filter(Boolean).join(" – ");
      if (ports) return label && !ports.toLowerCase().includes(label.toLowerCase()) ? `${ports}  ${label}` : ports;
      const way = !both ? "" : from === first ? (group.across ? "→ " : "↓ ") : group.across ? "← " : "↑ ";
      return way + [label, speed, vlan && !/vlan/i.test(label) && (/^[\d ,-]+$/.test(vlan) ? "VLAN " + vlan : vlan)].filter(Boolean).join(" · ");
    }).filter(Boolean);
    const { bundle } = edges[group.links[0]];
    const shared = bundle && group.links.every(i => edges[i].bundle === bundle) && !lines.some(line => line.includes(bundle));
    return [...(shared ? [bundle] : []), ...new Set(lines)].join("\n");
  };
  for (const groups of pairs.values()) {
    groups.forEach((group, k) => {
      group.text = describe(group, edges[group.links[0]].from);
      group.width = group.text ? longest(group.text) * 6.6 + 10 : 0;
      group.height = group.text ? rows(group.text) * 15 + 4 : 0;
      group.aim = (k + 1) / (groups.length + 1);
    });
  }
  const most = (test, read) => Math.max(0, ...[...pairs.values()].map(groups => read(groups.filter(test))));
  const widest = groups => Math.max(0, ...groups.map(group => group.width));
  const stacked = groups => groups.reduce((sum, group) => sum + group.height + 14, 0);
  const peer = group => group.peer, normal = group => !group.peer;
  graph.setGraph({ rankdir: sideways ? "LR" : "TB",
    nodesep: Math.max(48 + levels * 32, sideways ? most(peer, stacked) : 0),
    ranksep: Math.max(76, sideways ? most(normal, widest) + 20 : most(normal, stacked) * 1.8) });
  for (const groups of pairs.values()) {
    const { from, to } = edges[groups[0].links[0]];
    if (sideways || !groups.some(peer)) continue;
    for (const key of [from, to]) {
      const box = graph.node(id(key));
      box.width = Math.max(box.width, nodes.get(key).device.width + widest(groups.filter(peer)) - 12);
    }
  }
  edges.forEach((edge, i) => {
    if (peers[i]) return;
    const groups = isLink(edge) && pairs.get(pair(edge));
    const size = groups ? (groups[0].links[0] === i && !sideways ? { width: widest(groups), height: 0 } : {})
      : edge.label ? { width: edge.label.length * 8, height: 24 } : {};
    // Links between the same two devices all point the same way for the layout, whatever the traffic does.
    const first = groups ? edges[groups[0].links[0]] : edge;
    graph.setEdge(id(first.from), id(first.to), size, String(i));
  });
  dagre.layout(graph);
  // Wide diagrams need taller gaps, or the links lie almost flat and cross each other's labels.
  if (!sideways) {
    const spans = edges.filter((edge, i) => isLink(edge) && !peers[i]).map(edge => Math.abs(graph.node(id(edge.from)).x - graph.node(id(edge.to)).x));
    const wanted = Math.min(groups.length ? 180 : 280, Math.max(0, ...spans) * 0.3);
    if (wanted > graph.graph().ranksep * 1.15) {
      graph.setGraph({ rankdir: "TB", nodesep: graph.graph().nodesep, ranksep: wanted });
      dagre.layout(graph);
    }
  }
  if (groups.length) tighten(graph, groups, sideways);

  const shapes = [];
  const cells = [];
  const boxes = scene.nodes.map(node => graph.node(id(node.id)));
  const frames = new Map();
  for (const group of [...groups].reverse()) {
    const inside = [...scene.nodes.filter(node => node.group === group.id).map(node => graph.node(id(node.id))),
      ...groups.filter(child => child.parent === group.id).map(child => frames.get(child.id))];
    const left = Math.min(...inside.map(box => box.x - box.width / 2)) - 14, right = Math.max(...inside.map(box => box.x + box.width / 2)) + 14;
    const top = Math.min(...inside.map(box => box.y - box.height / 2)) - 42, bottom = Math.max(...inside.map(box => box.y + box.height / 2)) + 10;
    const width = Math.max(right - left, group.label.length * 7.4 + 24);
    frames.set(group.id, { x: (left + right) / 2, y: (top + bottom) / 2, width, height: bottom - top });
  }
  for (const { id: key, label, level } of groups) {
    const { x, y, width, height } = frames.get(key);
    const left = x - width / 2, top = y - height / 2, fill = level % 2 ? "#ffffff" : "#f7f6f4";
    boxes.push(frames.get(key));
    shapes.push({ id: area(key), type: "rectangle", x: left, y: top, width, height, strokeColor: "#a39e98", backgroundColor: fill, fillStyle: "solid", roughness: 0, strokeWidth: 1 });
    cells.push(`<mxCell id="${area(key)}" parent="1" vertex="1" value="" style="shape=rectangle;rounded=1;arcSize=8;absoluteArcSize=1;fillColor=${fill};strokeColor=#a39e98;"><mxGeometry x="${left}" y="${top}" width="${width}" height="${height}" as="geometry"/></mxCell>`);
  }
  const icons = {};
  const spots = new Map();
  for (const { id: node, kind, device, text } of nodes.values()) {
    const key = id(node);
    const box = graph.node(key);
    if (device) {
      const { width, height } = device;
      const x = box.x - width / 2, base = box.y - box.height / 2 + slot;
      spots.set(node, { x, y: base - height, width, height, labelled: base + rows(text) * lineHeight + 6, middle: base - middle });
      icons[kind] = device;
      shapes.push({ id: key, type: "image", fileId: kind, x, y: base - height, width, height });
      shapes.push({ id: `${key}-label`, type: "text", text, x: box.x, y: base + 5, textAlign: "center", fontSize: 14, strokeColor: "#37352f" });
      cells.push(`<mxCell id="${key}" parent="1" vertex="1" value="${escapeXml(text)}" style="${device.style}html=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;fontSize=14;fontColor=#37352f;"><mxGeometry x="${x}" y="${base - height}" width="${width}" height="${height}" as="geometry"/></mxCell>`);
      continue;
    }
    const { width, height } = box;
    const x = box.x - width / 2, y = box.y - height / 2;
    const [fill, stroke] = colors[kind];
    const type = { terminal: "ellipse", decision: "diamond", process: "rectangle", data: "rectangle" }[kind];
    shapes.push({ id: key, type, x, y, width, height, strokeColor: stroke, backgroundColor: fill,
      fillStyle: "solid", label: { text, fontSize: 17, strokeColor: "#37352f" } });
    const shape = { diamond: "rhombus", ellipse: "ellipse", rectangle: "rectangle" }[type];
    cells.push(`<mxCell id="${key}" parent="1" vertex="1" value="${escapeXml(text)}" style="shape=${shape};perimeter=${shape}Perimeter;rounded=1;whiteSpace=wrap;spacing=10;html=0;fontSize=16;fontStyle=1;fontColor=#37352f;fillColor=${fill};strokeColor=${stroke};strokeWidth=1.5;"><mxGeometry x="${x}" y="${y}" width="${width}" height="${height}" as="geometry"/></mxCell>`);
  }

  const seats = new Map();
  if (edges.some(edge => edge.fromPort || edge.toPort)) {
    const axis = sideways ? "y" : "x", depth = sideways ? "x" : "y";
    const order = new Map([...pairs.values()].flat().flatMap(group => group.links).map((i, k) => [i, k]));
    const sides = new Map();
    edges.forEach((edge, i) => {
      if (!isLink(edge) || peers[i]) return;
      for (const [own, other] of [[edge.from, edge.to], [edge.to, edge.from]]) {
        const a = graph.node(id(own)), b = graph.node(id(other));
        const side = `${own} ${b[depth] > a[depth]}`;
        if (!sides.has(side)) sides.set(side, []);
        sides.get(side).push({ i, own, toward: b[axis] });
      }
    });
    for (const ends of sides.values()) {
      ends.sort((a, b) => a.toward - b.toward || order.get(a.i) - order.get(b.i));
      const { device } = nodes.get(ends[0].own);
      const gap = Math.min(15, (sideways ? 44 : device.width - 8) / Math.max(1, ends.length - 1));
      ends.forEach(({ i, own }, k) => seats.set(`${i} ${own}`, (k - (ends.length - 1) / 2) * gap));
    }
  }
  const curved = key => ["decision", "terminal"].includes(nodes.get(key).kind);
  const lines = edges.map((edge, i) => {
    const { from, to, label } = edge;
    const a = graph.node(id(from)), b = graph.node(id(to));
    const route = peers[i] ? null : graph.edge(id(from), id(to), String(i)) || graph.edge(id(to), id(from), String(i));
    const points = route ? route.points.map(p => ({ ...p })) : [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
    if (route && !graph.hasEdge(id(from), id(to), String(i))) points.reverse();
    const link = isLink(edge);
    const across = peers[i] ? Math.abs(a.y - b.y) < 1 : sideways;
    const twins = link ? pairs.get(pair(edge)).flatMap(group => group.links) : [i];
    const gap = Math.min(across ? 24 : 16, 48 / Math.max(1, twins.length - 1));
    const twinShift = (twins.indexOf(i) - (twins.length - 1) / 2) * gap;
    // A direct link between devices is a straight line. Only longer ones keep bends to steer around things.
    if (link && !groups.length && points.length === 3) points.splice(1, 1);
    let anchors = "";
    // Devices are joined at the icon's side, above it, or below its name, so lines never run through text.
    [[from, 0, a, b, "exit"], [to, points.length - 1, b, a, "entry"]].forEach(([key, at, own, other, word]) => {
      const spot = spots.get(key);
      if (!spot || from === to) {
        if (!spot && curved(key)) points[at] = touch(own, nodes.get(key).kind, points[at ? at - 1 : 1]);
        return;
      }
      const shift = seats.get(`${i} ${key}`) ?? twinShift;
      if (across) {
        points[at] = { x: other.x > own.x ? spot.x + spot.width : spot.x, y: spot.middle + shift };
      } else {
        points[at] = { x: own.x + shift, y: other.y > own.y ? spot.labelled : spot.y };
      }
      const fx = (points[at].x - spot.x) / spot.width, fy = (points[at].y - spot.y) / spot.height;
      anchors += `${word}X=${fx.toFixed(4)};${word}Y=${fy.toFixed(4)};${word}Perimeter=0;`;
    });
    return { edge, i, link, points, anchors, label };
  });

  // Read ports in the order the eye meets the devices: upper or left one first.
  const bunches = [...pairs.values()].flat();
  for (const group of bunches) {
    const { from, to } = edges[group.links[0]];
    const a = graph.node(id(from)), b = graph.node(id(to));
    group.across = group.peer ? Math.abs(a.y - b.y) < 1 : sideways;
    group.text = describe(group, (group.across ? a.x <= b.x : a.y <= b.y) ? from : to);
  }
  // An area's name goes in the top left corner, or further right when links come in there.
  const titles = groups.map(({ id: key, label, level }) => {
    const { x, y, width, height } = frames.get(key);
    const wide = label.length * 7.2 + 12, room = width - wide - 12, top = y - height / 2 + 4;
    const crossed = left => lines.reduce((sum, { points }) => sum + Array.from({ length: 81 }, (_, k) => pointAlong(points, k / 80))
      .filter(p => p.x > left - 4 && p.x < left + wide + 4 && p.y > top && p.y < top + 22).length, 0);
    const lefts = [0, 0.25, 0.5, 0.75, 1].map(part => x - width / 2 + 6 + Math.max(0, room) * part);
    const left = lefts.reduce((best, next) => crossed(next) < crossed(best) ? next : best);
    return { key, label, level, x: left + wide / 2, y: top + 11, width: wide, height: 22 };
  });
  const notes = placeLabels(lines, bunches, spots, titles);
  const carriers = [];
  for (const { edge, i, link, points, anchors, label: own } of lines) {
    const { from, to } = edge;
    const { color, dashed, arrow } = link ? tone(edge) : { color: linkTypes.other.color };
    const note = notes.get(i);
    const label = link ? "" : own;
    const { x, y } = points[0];
    shapes.push({ id: `e${i}`, type: "arrow", x, y, points: points.map(p => [p.x - x, p.y - y]),
      ...(!spots.has(from) && { start: { id: id(from) } }), ...(!spots.has(to) && { end: { id: id(to) } }),
      ...(link && !arrow && { endArrowhead: null }), ...(dashed && { strokeStyle: "dashed" }), strokeColor: color,
      ...(label && !link && { label: { text: label, fontSize: 15 } }) });
    const via = points.slice(1, -1).map(p => `<mxPoint x="${p.x}" y="${p.y}"/>`).join("");
    cells.push(`<mxCell id="e${i}" parent="1" edge="1" source="${id(from)}" target="${id(to)}" value="${escapeXml(label || "")}" style="${anchors}rounded=1;strokeWidth=${link ? 2 : 1.5};strokeColor=${color};${dashed ? "dashed=1;" : ""}fontSize=${link ? 12 : 14};fontColor=${link ? color : "#37352f"};labelBackgroundColor=#ffffff;endArrow=${link && !arrow ? "none" : "block"};"><mxGeometry relative="1" as="geometry"><Array as="points">${via}</Array></mxGeometry></mxCell>`);
    // In draw.io the label rides on an unseen copy of its link, above every line, and still follows the devices.
    if (note) carriers.push(`<mxCell id="t${i}" parent="1" edge="1" source="${id(from)}" target="${id(to)}" value="${escapeXml(note.text)}" style="${anchors}strokeColor=none;endArrow=none;fontSize=12;fontColor=${color};labelBackgroundColor=#ffffff;"><mxGeometry x="${note.at * 2 - 1}" relative="1" as="geometry"><Array as="points">${via}</Array><mxPoint x="${note.dx}" y="${note.dy}" as="offset"/></mxGeometry></mxCell>`);
  }
  cells.push(...carriers);
  for (const { key, label, level, x, y, width, height } of titles) {
    const fill = level % 2 ? "#ffffff" : "#f7f6f4";
    shapes.push({ id: `${area(key)}-label`, type: "rectangle", x: x - width / 2 - 2, y: y - height / 2, width: width + 12, height, strokeColor: "transparent",
      backgroundColor: fill, fillStyle: "solid", roughness: 0, label: { text: label, fontSize: 13, strokeColor: "#5d5b54" } });
    cells.push(`<mxCell id="${area(key)}-label" parent="1" vertex="1" value="${escapeXml(label)}" style="text;html=0;align=center;verticalAlign=middle;spacing=0;fontSize=13;fontStyle=1;fontColor=#5d5b54;fillColor=${fill};"><mxGeometry x="${x - width / 2}" y="${y - height / 2}" width="${width}" height="${height}" as="geometry"/></mxCell>`);
  }
  for (const [i, { text, x, y, width, height }] of notes) {
    const { color } = tone(edges[i]);
    const wide = width + 18; // Excalidraw pads text inside a box
    shapes.push({ id: `t${i}`, type: "rectangle", x: x - wide / 2, y: y - height / 2, width: wide, height, strokeColor: "transparent",
      backgroundColor: "#ffffff", fillStyle: "solid", roughness: 0, label: { text, fontSize: 12, strokeColor: color } });
  }
  addSheet({ scene, edges, tone, isLink, table, shapes, cells, boxes, nodes });
  if (style === "sketch") return JSON.stringify({ elements: shapes, icons });
  return `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join("")}</root></mxGraphModel>`;
}
