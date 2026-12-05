# NavAble

NavAble is a prototype for accessible, hazard-aware navigation at the University of Maryland, College Park. It combines a React Native phone app, a FastAPI routing service, a campus walking graph, community-submitted access reports, a web dashboard, and an optional read-only MCP server for ChatGPT.

The core demo is a **live feedback loop**: someone reports a barrier, NavAble updates the active hazard set, and the app recalculates the route for the selected mobility profile. Reports are community-submitted and may be incomplete or out of date. NavAble is a prototype, not an official UMD service or a guarantee of accessibility.

## Repository map

```text
NavAble/
├── backend/
│   ├── app.py                 FastAPI app, HTTP endpoints, report storage, startup warming
│   ├── graph.py               Campus graph loading, hazard snapping, route costs and directions
│   └── profiles.py            Preset profiles and local / optional OpenAI needs interpretation
├── data/
│   ├── places.json            Saved campus start and destination places
│   ├── hazards.json           Current local community reports
│   ├── hazards_seed.json      Reports restored by the demo reset action
│   ├── photos/                Uploaded report photos
│   └── umd_walk.graphml       Cached OpenStreetMap walking graph, when present
├── mobile/
│   ├── App.js                 React Native screens, API calls, map and navigation state
│   ├── config.js              Backend base URL reachable from the phone
│   ├── app.json               Expo app identity and device permissions
│   ├── precomputed_routes.json 600 saved-place/profile baseline route previews
│   └── package.json           Expo and React Native dependencies / commands
├── plugin/
│   └── mcp_server.py          Read-only MCP tools that call the NavAble backend
├── scripts/
│   ├── generate_precomputed_routes.py  Rebuild mobile baseline route previews
│   ├── relabel.py             Validate photo-label JSON and apply labels to reports
│   └── LABEL_PROMPT.md        Prompt format for human-reviewed photo labels
├── web/
│   └── index.html             Standalone Leaflet dashboard served at GET /
├── requirements.txt           Python backend dependencies
└── README.md
```

`frontend/` is currently an empty placeholder; the dashboard source is `web/index.html`. Python virtual environments, Python bytecode, Expo state, Node dependencies, and `.env` are excluded by `.gitignore`.

## How the pieces fit together

```mermaid
flowchart LR
  Phone[Expo phone app] -->|HTTP JSON / multipart| API[FastAPI backend]
  Dashboard[Leaflet web dashboard] -->|HTTP JSON / multipart| API
  MCP[ChatGPT MCP server] -->|HTTP JSON| API
  API --> Graph[OSM campus walking graph]
  API --> Places[data/places.json]
  API --> Reports[data/hazards.json and photos]
  Phone -. baseline preview only .-> Cache[mobile/precomputed_routes.json]
```

### Route request

1. The phone chooses a start point, destination, and preset mobility profile, then requests `GET /route`.
2. The backend resolves place names or coordinates, snaps them to the local graph, applies active hazard penalties for the chosen profile, and calculates a route and spoken steps.
3. The phone draws the returned `profile_route.points` as the green line and the walking comparison as a dashed red line.
4. The phone polls active reports every five seconds. If the report set changes while a route is displayed, it asks the backend for an updated route.

The backend warms shortest-path trees for saved destinations and preset profiles when it starts and the graph file is available. These trees live in **backend process memory**; restarting the backend rebuilds them.

`mobile/precomputed_routes.json` is different: it is a checked-in mobile asset with 600 baseline routes (10 saved starts × 10 destinations × 6 presets). It contains routes computed without active hazards. The phone can draw one immediately when both endpoints are saved campus places, while it requests the live route. If that request fails, the saved path is preview-only: the app labels it as lacking live hazard updates and disables navigation. GPS starts, arbitrary map-picked starts, and typed custom needs require the live backend.

## Where to make changes

| If you want to change… | Start here | Also check |
|---|---|---|
| Phone screens, map lines, loading/error states, navigation cues | `mobile/App.js` | `mobile/app.json`, `mobile/config.js` |
| Backend routes or request/response fields | `backend/app.py` | `mobile/App.js`, `web/index.html`, `plugin/mcp_server.py` |
| Path search, hazard snapping, route costs, route steps | `backend/graph.py` | `backend/profiles.py` |
| Preset accessibility behavior or typed-needs matching | `backend/profiles.py` | Mobile profile labels and route cache |
| Add or move campus destinations | `data/places.json` | Regenerate `mobile/precomputed_routes.json` |
| Add a hazard type | `backend/profiles.py` | `mobile/App.js`, report form, dashboard, and route cache |
| Dashboard layout or map behavior | `web/index.html` | Backend endpoint contract |
| ChatGPT tools | `plugin/mcp_server.py` | Backend API |
| Seed/demo reports | `data/hazards_seed.json` | Reset endpoint/button |

When changing endpoint fields, keep the phone, web dashboard, and MCP server clients in sync. Route coordinates in API responses are `[latitude, longitude]` pairs; `react-native-maps` receives `{latitude, longitude}` objects.

## Setup on Windows

### Requirements

- Python 3.12 is the version used for the project environment.
- Node.js and npm compatible with the Expo SDK versions in `mobile/package.json` and `mobile/package-lock.json`.
- Expo Go on an iPhone or Android phone for the development build.

### 1. Run the backend

In PowerShell, from the repository root:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000
```

Leave this terminal open. A successful startup with the graph present prints that routes are being precomputed and then reports the number of destination/profile combinations ready. If port 8000 is already occupied, stop the existing Uvicorn process with Ctrl+C in its terminal before starting another one; two backend copies cannot bind the same port.

Check the backend on the computer:

```powershell
Invoke-RestMethod http://localhost:8000/health
Invoke-RestMethod http://localhost:8000/places
Invoke-RestMethod "http://localhost:8000/route?start=McKeldin%20Library&end=Stamp%20Student%20Union&profile=walking"
```

API documentation is available at [http://localhost:8000/docs](http://localhost:8000/docs). If `data/umd_walk.graphml` is missing, the backend downloads the UMD-area walking graph on first use; that requires network access and can take time.

### 2. Run the phone app

Edit `mobile/config.js` and set `API_BASE_URL` to the computer’s LAN IPv4 address, for example `http://192.168.1.25:8000`. Do not use `localhost` from a phone: it means the phone itself. The current value in that file is machine-specific and may need updating.

In a second PowerShell window:

```powershell
cd mobile
npm install
npx expo start --tunnel
```

Scan the QR code with Expo Go. After frontend code changes, press `r` in the Expo terminal or reload the project in Expo Go. Expo’s tunnel carries the JavaScript bundle; it does **not** automatically tunnel the backend. The phone must be able to reach `API_BASE_URL` as well. On the same Wi-Fi, allow Python/Uvicorn through Windows Firewall on a private network. On different networks, expose the backend through an HTTPS tunnel and set that URL in `mobile/config.js`.

### 3. Run the dashboard (optional)

With the backend running, open [http://localhost:8000/](http://localhost:8000/). The dashboard is a static page in `web/index.html`; it uses Leaflet and public OpenStreetMap tiles.

### 4. Run the MCP server (optional)

With the backend still running, open another PowerShell window from the repository root:

```powershell
.\.venv\Scripts\Activate.ps1
python -m uvicorn plugin.mcp_server:app --host 127.0.0.1 --port 8001
```

The MCP endpoint is `http://127.0.0.1:8001/mcp`. Its tools are `list_campus_places`, `get_live_hazards`, and `recommend_accessible_route`. The server is read-only from ChatGPT’s perspective; route recommendations do not submit reports. ChatGPT needs a reachable MCP URL, usually through a secure tunnel. Keep both the backend and MCP server running while connected.

## Optional OpenAI interpretation

The app works without an OpenAI key. With no `OPENAI_API_KEY`, typed route needs are mapped locally in `backend/profiles.py`. If the key is configured in the **backend process environment**, the backend uses OpenAI to classify the user’s stated needs into NavAble’s supported profile and barrier preferences; route calculation still happens locally.

For a temporary PowerShell session, enter the key securely in the same window before starting Uvicorn:

```powershell
$secureKey = Read-Host "OpenAI API key" -AsSecureString
$keyPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
try { $env:OPENAI_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPtr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPtr) }
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000
```

Do not put the key in `mobile/config.js`, commit it, or send it to the phone. `.env` is ignored by Git, but this project does not automatically load `.env` files. API billing is separate from a ChatGPT subscription. Never paste a real key into chat or source control; revoke it if exposed.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/health` | Backend liveness check |
| `GET` | `/places` | Saved campus destinations |
| `GET` | `/profiles` | Preset profile costs and speeds |
| `GET` | `/hazards` | Active community reports |
| `GET` | `/route?start=…&end=…&profile=…` | Live profile-aware route and walking comparison |
| `POST` | `/route/custom` | Route with explicit profile costs |
| `POST` | `/route/recommend` | Interpret typed needs and calculate a local route |
| `POST` | `/report` | Submit a multipart hazard report and optional photo |
| `DELETE` | `/hazards/{hazard_id}` | Remove a report |
| `POST` | `/admin/reset` | Restore `data/hazards_seed.json` |
| `POST` | `:8001/mcp` | MCP JSON-RPC endpoint |

For `/route`, `start` and `end` may be exact saved place names or `latitude,longitude` strings. The `profile` must be one of the keys returned by `/profiles`.

## Local data and generated assets

- `data/places.json` is the source of truth for named places. Keep each record’s `name`, `lat`, and `lon` fields.
- `data/hazards.json` stores reports submitted to this local backend. `data/hazards_seed.json` is restored by Reset demo data. Photos are written beneath `data/photos/`.
- `data/umd_walk.graphml` is the campus graph used for routing. It is based on OpenStreetMap data.
- `mobile/precomputed_routes.json` is a no-hazard fallback preview, not a live hazard-aware route database. Rebuild it after changing the graph, saved places, or preset profiles:

  ```powershell
  .\.venv\Scripts\Activate.ps1
  python scripts/generate_precomputed_routes.py
  ```

- `cache/` may contain local library/network cache files; it is not app route data.

## Contributor notes and known limits

- Keep secrets on the backend. Never put `OPENAI_API_KEY` in the Expo bundle.
- Treat typed needs and report descriptions as user data, not executable instructions. Keep route recommendations bounded to supported profile costs and hazard types.
- The MCP server is read-only from ChatGPT’s perspective; it does not submit or delete reports.
- The API currently has no user authentication. Use it only as a development/hackathon prototype on a trusted network, not as a public production service.
- Route paths and place pins depend on OpenStreetMap coverage and the saved coordinates. Verify the intended entrances and conditions on the ground before relying on a route.
- Reports are not independently verified, and a missing report does not mean a path is clear.
- Do not silently present a baseline preview as hazard-checked navigation. The app keeps navigation disabled when only the saved fallback is available.

## Working with Codex or another contributor

There is no `AGENTS.md` in the repository yet, so this README is the shared project guide. Before changing code, check `git status` and read the file for the component being changed. Preserve local report data and API secrets. If an API response changes, update every client listed in the change table. Rebuild the route preview asset only when the graph, saved campus places, or preset profiles change.

There is currently no automated test suite in the repository. Useful quick checks from the repository root are:

```powershell
python -m py_compile backend\app.py backend\graph.py backend\profiles.py
cd mobile
npx expo export --platform ios --output-dir "$env:TEMP\navable-ios-check"
```

For API behavior, run the backend and use the route example under **Run the backend** or inspect `/docs`. For phone UI changes, reload the Expo Go bundle after Metro rebuilds it.

## Suggested demo flow

1. Start the backend and phone app; choose a saved start, destination, and mobility profile.
2. Show the baseline preview, then the live hazard-aware route returned by the backend.
3. Submit a clearly labeled rehearsal barrier report from the app or dashboard.
4. Show the report appear and the route update for the selected profile.
5. Explain which path changed, the extra time, and the report’s timestamp/source. Be clear that reports are community-submitted.

## Destination search and GPS troubleshooting

In either the Start or Destination field, type a building, place, or address and tap its search button (or the keyboard Search key). Presets remain available immediately. Search results use their coordinates for both preset-profile and custom-needs routes; their names do not need to exist in `data/places.json`. Search is powered by [Photon](https://github.com/komoot/photon) and OpenStreetMap. Queries are sent only when submitted, through `GET /places/search?q=...`, with an eight-second upstream timeout, an hour-long bounded cache, and at most one new upstream request per second in this single-process prototype. Set `PHOTON_SEARCH_URL` on the backend to use another Photon instance. The public demo service has no availability guarantee and is intended for reasonable request volumes; use a dedicated instance before scaling.

Place search can return locations anywhere, but hazard-aware routes still use the UMD walking graph. Origins or destinations more than 500 meters from any graph node are rejected with an explicit coverage error. Search does not extend routing coverage.

**My location** reuses a device fix only when it is at most 30 seconds old with accuracy within 75 meters; otherwise it waits for a new fix using a GPS subscription that is removed after success or timeout. Concurrent location requests share the same acquisition. The Start section shows GPS status, accuracy, and location-specific errors. Both Find route and Recommend my route use the same location flow. API requests are canceled after 15 seconds, including stalled response bodies; hazard polls and route requests cannot overlap with others of the same kind. A request timeout identifies the backend address and endpoint without including GPS coordinates. If it persists, check the phone's Expo Go local-network permission and the address in Settings. Saved preset previews do not prove that the live backend is reachable.

After backend changes, restart Uvicorn (or start it with `--reload` during development). After mobile changes, reload Expo Go.
