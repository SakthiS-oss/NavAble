# NavAble

NavAble routes people across the University of Maryland, College Park campus while accounting for access barriers. It uses a local OpenStreetMap walking graph and JSON hazard reports. The service does not call an LLM or a paid routing API.

## Requirements

- Windows 11 and PowerShell 5.1
- Python 3.12
- Node.js LTS and npm for the Expo Go app
- A phone and development computer on the same Wi-Fi, or Expo tunnel plus a reachable backend URL

## Backend

From the repository root in PowerShell:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000
```

The first route request downloads the OSM walking network around UMD and saves `data/umd_walk.graphml`; later starts use the cached graph. Keep this graph in the repository when sharing the project. API docs are at `http://localhost:8000/docs`; health check is `http://localhost:8000/health`.

## Phone app (Expo Go)

1. Edit `mobile/config.js` and set `API_BASE_URL` to the computer's LAN IPv4 address, for example `http://192.168.1.25:8000`. Do not use `localhost` on a phone.
2. In another PowerShell window:

```powershell
cd mobile
npm install
npx expo start
```

Scan the QR code with Expo Go. If campus Wi-Fi blocks connections between devices, start Expo with `npx expo start --tunnel` and set `API_BASE_URL` to an HTTPS ngrok URL forwarding to port 8000. Keep the backend running and allow inbound TCP port 8000 through Windows Firewall on your private network.

The app has Navigate, Report, Slope, and Settings tabs. On Navigate, users can choose a preset mobility profile or describe route needs in their own words. The recommendation endpoint uses OpenAI to interpret free-text route needs when `OPENAI_API_KEY` is set on the backend, then NavAble calculates the route locally from its campus graph and active reports. Without a key, the existing local matcher is used. The free-text description is sent to OpenAI when enabled; ask users not to include names or unnecessary medical details. The API key must stay on the backend and must never be put in the mobile app. While a route is open, the app checks for new reports every five seconds and recalculates when the active report set changes. The app asks for foreground location access at launch, saves preset and cue preferences locally, and shows an offline banner when the API cannot be reached.

For networks that block connections between devices, run `ngrok http 8000` in another PowerShell window and use its HTTPS forwarding URL in `mobile/config.js`. Start Expo with `npx expo start --tunnel` to tunnel the app connection separately.

## Web dashboard

Open `http://localhost:8000/` while the backend is running. The dashboard uses Leaflet and OpenStreetMap tiles from their public CDNs, refreshes hazard markers every five seconds, compares routes, and can submit a report by clicking the map. The Reset demo data button restores `data/hazards_seed.json` after an in-page confirmation.

## Data and demo notes

- Hazard records are stored in `data/hazards.json`; photos are resized to at most 1280 px and stored under `data/photos/`.
- `data/places.json` includes 10 suggested campus destinations. Their coordinates are starting map pins; verify each pin on the map and adjust it to the intended entrance before relying on a route.
- Expiring temporary reports are ignored by route calculations.
- Mobility costs and walking speeds are centralized in `backend/profiles.py`.
- Reset the local list with `Invoke-RestMethod -Method Post http://localhost:8000/admin/reset`.
- OSM and campus access data are approximate. Confirm the route and reported conditions on site.

## Photo labeling helper

Use `scripts/LABEL_PROMPT.md` with hazard photos in ChatGPT, save the returned JSON array to a file, then run:

```powershell
python scripts/relabel.py .\labels.json
```

The script updates matching ids in `data/hazards.json` and prints rejected rows. It does not make an API call.

## ChatGPT plugin (MCP)

NavAble exposes a read-only MCP plugin at `http://127.0.0.1:8001/mcp`. It provides `list_campus_places`, `get_live_hazards`, and `recommend_accessible_route`; the latter two read the current local API data and include report timestamps or route reasoning. No MCP package is required. OpenAI API use is optional and configured server-side through `OPENAI_API_KEY`; the MCP plugin itself does not need a separate key. User reports are community submissions, not an official live UMD feed.

To connect it in ChatGPT on the web, keep the NavAble backend running on port 8000, then start the plugin in a second PowerShell window:

```powershell
cd C:\Users\sakth\Downloads\navable
.\.venv\Scripts\Activate.ps1
python -m uvicorn plugin.mcp_server:app --host 127.0.0.1 --port 8001
```

In ChatGPT, choose **Plugins → Add custom MCP server**, select a Secure MCP Tunnel to local port `8001`, and use the tunnel URL ending in `/mcp`. Only the plugin's read-only routes are exposed through this tunnel. For example, ask: “Check NavAble reports from the last 15 minutes, then recommend a route from McKeldin Library to Iribe Center for someone who uses a wheelchair and needs to avoid stairs. Include report times and any limitations.” Custom MCP connections in ChatGPT are currently web-only; the NavAble phone app continues to use the REST API directly.

### Optional OpenAI interpretation

No additional Python package is required. In the same PowerShell window used to start the backend, set `OPENAI_API_KEY` before starting Uvicorn. For an interactive secure prompt that avoids putting the key in shell history:

```powershell
$secureKey = Read-Host "OpenAI API key" -AsSecureString
$keyPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
try { $env:OPENAI_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPtr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPtr) }
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000
```

The app sends only the typed route-needs description to the OpenAI Responses API for structured preference extraction. NavAble validates those preferences and performs the actual route calculation locally. Set `OPENAI_MODEL` to override the default model. If OpenAI is unavailable or the key is invalid, the recommendation endpoint returns an error rather than silently claiming an AI recommendation. OpenAI API usage may incur charges separate from a ChatGPT subscription. Never commit a key; `.env` is git-ignored, but this setup reads the key directly from the process environment.

## Main endpoints

`GET /health`, `/places`, `/profiles`, `/hazards`, `/route`; `POST /route/custom`, `/route/recommend`, `/report`, `/admin/reset`; and `DELETE /hazards/{id}`. Routes accept a saved place name or `lat,lon` for either endpoint. The MCP plugin endpoint is `POST /mcp` on port 8001.
