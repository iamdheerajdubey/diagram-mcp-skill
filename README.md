# diagram-mcp-skill

Skill plus connection details for two self-hosted diagram servers, laid out for the Pi agent.

| Server | Hosted on | Source fork |
|---|---|---|
| draw.io | Cloudflare Workers | github.com/iamdheerajdubey/drawio-mcp |
| Excalidraw | Vercel | github.com/iamdheerajdubey/excalidraw-mcp |

## Use it with Pi

1. Clone this repo.
2. For automatic exports, use Node 22 or newer, run `npm ci` once and have Edge or Chrome installed. Run `pi` inside the folder and approve project trust when asked.
3. Run `pi mcp list` to confirm both servers show "connected".

- `.pi/mcp.json`: the two server URLs (the only place to change them).
- `.agents/skills/diagram-mcp/SKILL.md`: the skill. Other Agent Skills tools can read it from the same place.

Diagrams the agent makes are saved in `diagrams/` (git-ignored, so nothing is published by accident).

## Diagram Press

Open [Diagram Press](https://diagram-press.pages.dev/) and enter the shared access password. Sign-in lasts eight hours or until **Sign out**. Try the network example or, once the owner connects AI, describe a diagram and select **Draw**. Network equipment is drawn with Cisco icons from draw.io's library; `devices.js` lists them. Links are coloured by bundle or type with a key, and when ports or notes are given a table is added (the **Link table** box turns it off). Sites, zones, subnets and racks are drawn as named areas. Questions are answered in the chat without changing the diagram. The AI's answer is checked against the request for missing ports, VLANs, names and ports used twice, and sent back once for correction if needed. Ask for changes or select **Improve**. AI receives your request and the current structured diagram, not a screenshot. The browser stores up to 20 versions locally. **New** clears them; signing out does not. Do not enter sensitive data.

Switch between draw.io and Excalidraw, zoom and download PNG, PDF or editable source. Imported `.drawio`, `.xml`, `.elements.json` and `.excalidraw` files are preview/export only, not sent to AI. No API key or hosted browser time is needed for imports or the example.

### Owner setup

In Cloudflare Workers & Pages, select `diagram-press` > Settings > Variables and Secrets > Production. Set `STUDIO_CODE` as a secret (at least eight characters, random and distinct from the AI key). Without it the whole hosted site stays locked. For AI also set `AI_BASE_URL` (approved OpenAI-compatible HTTPS base ending in `/v1`) and `AI_KEY` (secret). Redeploy after changes. Only share the password with authorized users. The site uses `vllm-qwen4-35b-a3b-fp8`. Confirm the router permits this use and is reachable from Cloudflare.

For automatic exports after setup:

```powershell
node tools\render.mjs diagrams\flow.drawio both
node tools\render.mjs diagrams\sketch.elements.json both
```

Use `png`, `pdf` or `both`. The tool opens an invisible browser and refuses to replace existing output. JSON input also produces `.excalidraw`. Use complete scenes, not checkpoint operations. Export one draw.io page with embedded images. PDFs contain a high-resolution image, not editable objects. The older `tools/export-diagram.mjs` remains available for draw.io desktop.

## Build and verify

Run `npm run build` to bundle the site and fetch the pinned draw.io viewer. `npm run preview` serves it locally. When `dist` exists the agent uses that build offline; set `$env:DIAGRAM_PRESS_HOSTED='1'` to use the public site instead. `npm test` requires the local build and Edge or Chrome. It checks parallel exports, labels, PDF sizes, editable reimport, malformed files and overwrite protection.

After approval run `wrangler pages deploy dist --project-name diagram-press --branch main` from this directory. All hosted routes use the Pages Function password gate and count toward the free request allowance. Set Pages Functions to fail closed if the quota is exceeded. Hosted command-line exports require the `STUDIO_CODE` environment variable. Local static previews and offline exports do not run Pages Functions. The browser test uses the real middleware and a simulated AI router.

No keys needed. The servers are public and hold no data. They run on free plans and need no keep-alive pings.

Tested with both live MCP servers and the hosted renderer using synthetic diagrams in Edge. Pi with the updated skill and model-based visual review still needs verification.
