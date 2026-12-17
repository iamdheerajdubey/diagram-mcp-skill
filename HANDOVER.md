# Handover: cloud diagram tools for AI agents

Last updated: 2026-12-18

## Goal

People use draw.io and Excalidraw as desktop or web apps. We want those apps in the cloud, driven by an AI agent through MCP, so nobody installs anything or works by hand.

## Current state

[Diagram Press](https://diagram-press.pages.dev/) is the web app: chat with the AI on the left, live diagram on the right. It runs on Cloudflare Pages behind a shared password, and the AI connection works. Its users are network engineers.

**The code in this repo is newer than the live site.** Deploy after the open points below.

| | Live site | In this repo, not deployed |
|---|---|---|
| Drawing | Cisco device icons, coloured links with a key, link table with ports, speed and VLAN | Named areas (sites, zones, subnets, floors), routing sessions and traffic arrows, notes always shown in the table |
| AI | Records every cable; checks its answer once for missing facts and ports used twice | Answers questions without changing the diagram, uses earlier messages, accepts 12,000 characters of pasted output, flags IP addresses nobody gave |

Main files: `functions/api/diagram.js` (AI instructions and self-check), `graph.js` (layout and drawing), `devices.js` (device kinds and link types), `press.js` (the page).

**Checked on 2026-12-18:** build and all 8 automatic tests pass. The real model was tried on about 20 varied requests with invented names. Drawings from the first set were viewed, before two small later changes (space under area names, the icon for "other equipment"). Drawings from the second set have not been viewed.

### Open points, in order

1. **Pasted neighbour tables:** the AI gave each router the other one's chassis ID. A neighbour table describes the far device. Links and ports were right.
2. **"How does X reach Y?"** was answered in words only. In a diagram app it should also draw the path.
3. **Areas:** the Internet was once placed inside the customer's site.
4. **OSPF costs** end up only in the table. They belong on the link.
5. **Not seen working yet:** the made-up address check with the real model. Also, in one open design the AI left an access switch with nothing attached and did not mention that the single core switch was a weak point.
6. View the second set of drawings in both styles, then build, test, deploy and check the live login.

### Rule for improving the AI

Aim for general understanding, not a perfect copy of one sample job. Keep the instructions to principles, with no values from a real job. Judge each change on new requests written after the change: cabling, logical, routing, cloud, factory, traffic path, process, pasted CLI output, vague wording, other languages and follow-up questions. To try the real model, call `onRequestPost` from `functions/api/diagram.js` in Node with `AI_KEY` and `AI_BASE_URL` loaded into that process only.

### Done and tested

| Item | Detail |
|---|---|
| draw.io MCP server | Own copy on Cloudflare Workers (free plan): `https://drawio-mcp-own.drawio-mcp-app.workers.dev/mcp` |
| Excalidraw MCP server | Own copy on Vercel (free plan): `https://excalidraw-mcp-seven-blue.vercel.app/mcp` |
| Source forks | github.com/iamdheerajdubey/drawio-mcp and /excalidraw-mcp. Cloned locally next to this repo. |
| This repo | Skill + server settings for Pi. `.pi/mcp.json` (URLs), `.agents/skills/diagram-mcp/SKILL.md` (the skill), `diagrams/` (saved output, git-ignored), `tools/export-diagram.mjs` (draw.io to PNG/PDF). |
| Pi connection | `pi mcp list` shows both servers connected (4 + 5 tools). |
| Model run, draw.io | Pi plus the project's approved model read the skill, searched shapes, created a diagram and saved a valid `.drawio` file. |
| Model run, Excalidraw | Same: drew a sketch and saved it. |
| Both formats | `npm ci` once, then `node tools/render.mjs <file> both`. Verified both live MCP creation tools, hosted PNG/PDF downloads in parallel Edge sessions, visual inspection of synthetic examples, and editable Excalidraw reimport. Desktop export remains optional. |

### Not done

1. **Pi and model visual review.** The updated workflow was tested directly, not through Pi (command unavailable). Check whether the approved model accepts images.
2. **Our own editor.** The draw.io edit link still opens app.diagrams.net.

## Decisions

1. **Hosting:** Cloudflare Pages. The new site-wide password gate requires `STUDIO_CODE` (minimum eight characters) before deployment for continued access. It replaces the previous public example and AI-only prompt. See README for configuration.
2. **Images:** Playwright uses the user's browser invisibly for agent exports. Manual browser exports require no setup.
3. **Repo visibility:** public by choice. Diagrams are git-ignored so nothing is published by accident.

## Things to know

- Both servers are public URLs with no login. They draw diagrams and hold no data. Do not put secrets or customer data in a diagram.
- Links from the draw.io server contain the whole diagram in the address and open on draw.io's website.
- The servers run on free plans and need no keep-alive pings. First request after a quiet period can be slow, and one startup glitch happened where Pi did not see the draw.io tools. The skill now tells the agent to say so rather than hand-write XML.
- The Pi test used the project's approved model (synthetic data only). The test used a generic diagram prompt, no project data. Keys are kept outside this repo.
- The draw.io fork has an uncommitted `wrangler.own.toml` (own-account Cloudflare config). The original config only works on draw.io's domain. Commit it or it is lost on re-clone.

## Next concrete action

Work through the open points above, starting with neighbour tables, then deploy. Not built: a picture of a switch front with numbered ports.

## How to test quickly

1. Clone this repo. Run `npm ci`, then `pi` in the folder and approve trust.
2. `pi mcp list` should show both servers connected.
3. Ask for a diagram. The file lands in `diagrams/`.

For the web app: `npm ci`, `npm run build`, `npm test`. The build downloads the draw.io viewer from GitHub; if that times out, run it again and do not deploy a partial `dist`.
