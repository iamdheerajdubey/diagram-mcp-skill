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

No keys needed. The servers are public and hold no data. They run on free plans and need no keep-alive pings.

Tested: `pi mcp list` connects to both (4 + 5 tools). A Pi run with a real model read the skill, searched shapes, called `create_diagram` and returned an app.diagrams.net link. Not yet tested: Excalidraw end to end, and diagram quality (nobody has looked at the picture).
