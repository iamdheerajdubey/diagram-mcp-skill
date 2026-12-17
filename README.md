# diagram-mcp-skill

Skill plus connection details for two self-hosted diagram servers, laid out for the Pi agent.

| Server | Hosted on | Source fork |
|---|---|---|
| draw.io | Cloudflare Workers | github.com/iamdheerajdubey/drawio-mcp |
| Excalidraw | Vercel | github.com/iamdheerajdubey/excalidraw-mcp |

## Use it with Pi

1. Clone this repo.
2. Run `pi` inside the folder and approve project trust when asked.
3. Run `pi mcp list` to confirm both servers show "connected".

- `.pi/mcp.json`: the two server URLs (the only place to change them).
- `.agents/skills/diagram-mcp/SKILL.md`: the skill. Other Agent Skills tools can read it from the same place.

Diagrams the agent makes are saved in `diagrams/` (git-ignored, so nothing is published by accident).

`tools/export-diagram.mjs` turns a saved `.drawio` file into PNG and PDF. It needs the [draw.io desktop app](https://github.com/jgraph/drawio-desktop/releases) and Node 18+.

No keys needed. The servers are public and hold no data. They run on free plans and need no keep-alive pings.

Tested: `pi mcp list` connects to both (4 + 5 tools). A Pi run with a real model read the skill, searched shapes, called `create_diagram` and returned an app.diagrams.net link. Excalidraw also ran end to end (drawn and saved). PNG/PDF export tested for draw.io only. Not yet done: PNG/PDF for Excalidraw.
