# diagram-mcp-skill

Skill plus connection details for two self-hosted diagram servers.

| Server | Hosted on | Source fork |
|---|---|---|
| draw.io | Cloudflare Workers | github.com/iamdheerajdubey/drawio-mcp |
| Excalidraw | Vercel | github.com/iamdheerajdubey/excalidraw-mcp |

## Use it

1. Clone this repo.
2. Point your agent harness at `mcp.json` (remote HTTP MCP servers).
3. Copy `skills/diagram-mcp/` into your harness's skills folder (for example `.claude/skills/` or `.agents/skills/`).

No keys are needed. The servers are public and hold no data.

## Notes

- The servers run on free plans and need no keep-alive pings.
- To change a server URL, edit `mcp.json` only.
- The draw.io fork uses `wrangler.own.toml` for deployment to our own Cloudflare account (see the fork).
