# NavAble

**Live, personalized accessible routing for the University of Maryland, College Park.** NavAble combines a campus walking map, mobility preferences, and recent community reports about access barriers. When a new report arrives, the phone app refreshes the route so people can make a more informed choice.

> NavAble is a prototype. Map data and community reports may be incomplete or out of date. Confirm conditions and choose a route that works for you.

## What NavAble does

### Phone app

- **Find a route:** Choose your current location or a campus place, then pick a destination from suggested campus locations.
- **Personalize it:** Select a preset mobility profile or describe the route features that matter to you in your own words.
- **Use OpenAI optionally:** If the backend has `OPENAI_API_KEY`, OpenAI turns the description into a bounded set of NavAble route preferences. NavAble then computes the route on its local graph. Without the key, NavAble uses its local text matcher.
- **Navigate step by step:** View the route on the map, read route steps, and use spoken directions and vibration cues.
- **See live reports:** While a route is open, the app checks for new reports every five seconds and recalculates when the report set changes.
- **Report a barrier:** Submit the current location, barrier type, severity, wheelchair passability, optional description/photo, and optional expiry.
- **Adjust settings:** Save a preset profile and choose whether spoken directions and vibration cues are enabled.

The standalone phone-based slope meter was removed. **Steep slope remains a report type and route preference.**

### Web dashboard

Open the dashboard to view report markers, compare a walking route with a profile-aware route, and add a barrier report by selecting a point on the map. The dashboard refreshes report markers every five seconds.

### ChatGPT MCP plugin

The optional, read-only MCP server gives ChatGPT on the web three NavAble tools:

- `list_campus_places` — list routable campus destinations.
- `get_live_hazards` — retrieve recent reports, with filters for age, type, and severity.
- `recommend_accessible_route` — interpret stated route needs when OpenAI is configured, then request a locally calculated route.

The plugin reads from the NavAble backend. It is not embedded in the phone app, and connecting it to ChatGPT does not require a separate OpenAI API key. Custom MCP connections are used in ChatGPT on the web; account and workspace permissions may apply.

## How it works

- **Routing:** A local OpenStreetMap walking graph and NavAble profile costs choose the route. Route calculation does not call an external routing service. When the graph cache exists, backend startup precomputes shortest-path trees for every saved campus destination and preset mobility profile, using the current hazard data. This makes routes fast from any snapped campus start point after startup; newly reported hazards use a fresh route tree when needed.
- **Reports:** User-submitted reports are stored in `data/hazards.json`, with timestamps and optional expiry. They are community reports, not an official UMD feed.
- **AI:** OpenAI is optional and only interprets the typed route-needs description into supported profile and barrier preferences. The route is still calculated locally. When enabled, that description is sent to OpenAI; do not enter names or unnecessary medical details. The API key stays on the backend.
- **Privacy:** Preset profiles and cue preferences are saved locally on the phone. Location is used to find routes and attach a report to the place where it was submitted.

## Run locally

### 1. Start the backend

In PowerShell, from the repository root:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000
```

The first route request downloads the UMD-area walking graph and caches it as `data/umd_walk.graphml`. Keep the backend running. API documentation is at <http://localhost:8000/docs>; health check is <http://localhost:8000/health>.

### 2. Start the phone app

Set `API_BASE_URL` in `mobile/config.js` to an address the phone can reach. For a phone on the same Wi-Fi, use the computer's LAN IPv4 address, for example `http://192.168.1.25:8000`—not `localhost`.

In a second PowerShell window:

```powershell
cd mobile
npm install
npx expo start
```

Install Expo Go on the phone and scan the QR code. If Expo's development connection needs a tunnel, start it with `npx expo start --tunnel`. Expo's tunnel and the backend connection are separate: a phone on another network also needs a reachable backend URL, such as an HTTPS tunnel forwarding to port 8000. Allow port 8000 through Windows Firewall on a private network when using a LAN address.

### 3. Open the web dashboard (optional)

With the backend running, open <http://localhost:8000/> on the computer. The map uses Leaflet and OpenStreetMap tiles from public CDNs.

## Optional: enable OpenAI interpretation

No extra Python package is required. In the PowerShell window where you will start the backend, enter the key through a secure prompt, then start Uvicorn in that same window:

```powershell
$secureKey = Read-Host "OpenAI API key" -AsSecureString
$keyPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
try { $env:OPENAI_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPtr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPtr) }
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000
```

Optionally set `OPENAI_MODEL` to override the default model. If OpenAI is enabled but unavailable or the key is invalid, the recommendation endpoint reports an error instead of pretending an AI interpretation succeeded. API usage may be billed separately from a ChatGPT subscription. Never put the key in the phone app or commit it to GitHub.

## Optional: connect the MCP plugin to ChatGPT

Run the backend on port 8000. In another PowerShell window, start the plugin server:

```powershell
.\.venv\Scripts\Activate.ps1
python -m uvicorn plugin.mcp_server:app --host 127.0.0.1 --port 8001
```

The MCP endpoint is `http://127.0.0.1:8001/mcp`. To use it from ChatGPT, connect through an available Secure MCP Tunnel and use the resulting MCP URL ending in `/mcp`. The tunnel and ChatGPT connection must remain available while using the plugin. Ask ChatGPT to list places, check recent reports, or recommend a route. The recommendation uses OpenAI for interpreting needs only if `OPENAI_API_KEY` is configured on the NavAble backend.

## Demo flow

1. Start the backend and phone app; choose a campus start and destination.
2. Show the current profile-aware route and the reports visible to NavAble.
3. Submit a real barrier report that affects the route, or clearly label a rehearsal report as a test.
4. Show the second phone refresh the report and recalculate. Point out the report timestamp, route change, and added travel time.
5. Explain that reports are community-submitted and may need verification.

## Data and limitations

- Suggested places are in `data/places.json`. Verify their map pins and intended entrances before relying on them.
- Active reports are in `data/hazards.json`; photos are resized to at most 1280 px and stored under `data/photos/`.
- Temporary reports with expired timestamps are excluded from routing. The web dashboard's Reset demo data button restores `data/hazards_seed.json` after confirmation; the API equivalent is `Invoke-RestMethod -Method Post http://localhost:8000/admin/reset`.
- Campus map data is approximate. NavAble is not an emergency service and cannot guarantee a route is accessible in current conditions.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/health` | Backend health |
| `GET` | `/places`, `/profiles`, `/hazards` | Destinations, routing profiles, active reports |
| `GET` | `/route` | Route for a named preset profile |
| `POST` | `/route/custom` | Route with explicit profile costs |
| `POST` | `/route/recommend` | Interpret free-text preferences and calculate a route |
| `POST` | `/report` | Submit a barrier report |
| `DELETE` | `/hazards/{hazard_id}` | Delete a report |
| `POST` | `/admin/reset` | Restore the local seed report data |
| `POST` | `:8001/mcp` | MCP JSON-RPC endpoint for ChatGPT tools |

Routes accept a saved place name or `latitude,longitude` coordinates for start and end.
