---
name: diagram-mcp
description: Create and edit diagrams (flowcharts, architecture, network topology, sequence, ER) using the hosted draw.io and Excalidraw MCP servers. Use when the user asks for a diagram, drawing, topology or flowchart.
---

# Diagram MCP

Two remote MCP servers draw diagrams. Server URLs are in `.pi/mcp.json`. Never hard-code URLs elsewhere.

## Pick the server

| Need | Use |
|---|---|
| Formal, editable diagram: network topology, cloud architecture, BPMN, Cisco/AWS/Kubernetes icons | **drawio** |
| Quick hand-drawn sketch or whiteboard look | **excalidraw** |
| User did not say | **drawio** |

## draw.io workflow

1. For icons or vendor shapes, call `search_shapes` first. Use the exact style strings it returns.
2. If unsure of the XML rules, call `get_drawio_reference` (format `xml` or `mermaid`).
3. Call `create_diagram` with exactly one of `xml`, `mermaid`, `plantuml` or `csv`.
   - Use `xml` for up to about 30 shapes.
   - Use `mermaid` for sequence, ER or large generated diagrams.
4. Give the user the edit link from the result.
5. Use `create_semantic_diagram` only if the user asks for a quick, rough or cheap diagram.

## Excalidraw workflow

1. Call `read_me` once before the first `create_view`. It explains the element format.
2. Call `create_view` with the elements.
3. `save_checkpoint` and `read_checkpoint` keep user edits between turns.
4. `export_to_excalidraw` uploads the diagram to excalidraw.com and returns a share link.
   **Ask the user first. It sends the diagram content to a third party.**

## Rules

- Draw only what the user described or what the facts support. Do not invent devices, links or IP addresses.
- Label every box and line. Keep layout left-to-right or top-to-bottom, no crossing lines where avoidable.
- After creating, tell the user in one line what was drawn and give the link.
- The servers are public. Do not put secrets, passwords or customer data into a diagram.
- These servers draw inline in apps that support MCP Apps. In other harnesses you get XML or a link instead. Always give the user the link or the saved file.

## If the tools are missing

- If the `drawio` or `excalidraw` tools are not available (the server may still be starting), say so and ask the user to retry in a moment. Do not silently hand-write the diagram instead.

## Saving files

- Save every finished diagram into the `diagrams/` folder of this repo, so the user keeps a file.
- draw.io: write the `xml` value from the `create_diagram` result to `diagrams/<short-name>.drawio`. Write it exactly as returned. The user can open it in draw.io.
- Excalidraw: write the elements you sent to `create_view` as JSON to `diagrams/<short-name>.elements.json`. This is the server's shorthand format. It does NOT open directly in excalidraw.com. Say so to the user.
- Use lowercase names with dashes, for example `core-network-topology.drawio`. Do not overwrite an existing file unless the user asks. Add `-v2`, `-v3` instead.
- `diagrams/` is git-ignored on purpose, because this repo is public. Never remove that rule or commit diagrams here without the user's approval.
- draw.io only: after saving, run `node tools/export-diagram.mjs diagrams/<name>.drawio both`. It writes a `.png` and a `.pdf` next to the file. It needs the draw.io desktop app installed on the machine. If it reports the app is missing, tell the user and skip.
- If you can view images, look at the PNG once and fix obvious problems (overlaps, cut-off text) by redrawing. If you cannot view images, do not claim the layout is good.
- Tell the user the saved file paths and the link.

## Checking your own work

- The servers return text (draw.io XML or Excalidraw elements), not a picture. You cannot see the result.
- After creating, re-read the returned XML and check: every box has a label, every line has both ends connected, no two boxes share the same x/y position.
- If the user reports a visual problem, fix the XML and call `create_diagram` again. Do not claim a diagram looks right unless the user or a rendered image confirmed it.

## Known gaps (improve here)

- No image rendering, so no true visual feedback loop yet.
- PNG/PDF export works for draw.io only (needs the draw.io desktop app). Excalidraw has no PNG/PDF export yet.
- Excalidraw files are saved as shorthand JSON, which excalidraw.com cannot open directly.
- draw.io run through Pi with a model worked (skill read, shapes searched, diagram created). Excalidraw not yet run end to end.
