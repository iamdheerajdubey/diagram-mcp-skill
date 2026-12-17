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

No keys needed. The servers are public and hold no data. They run on free plans and need no keep-alive pings.

Tested: `pi mcp list` connects to both and lists 4 + 5 tools. Not yet tested: a full model-driven drawing.
