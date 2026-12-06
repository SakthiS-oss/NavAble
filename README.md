# NavAble

NavAble is a prototype for accessible, hazard-aware navigation at the University of Maryland, College Park. It combines a React Native phone app, a FastAPI routing service, a campus walking graph, community-submitted access reports, a web dashboard, and an MCP server that lets ChatGPT look up campus information, request personalized routes, and submit confirmed barrier reports.

The core demo is a **live feedback loop**: someone reports a barrier, NavAble updates the active hazard set, and the app recalculates the route for the selected mobility profile. Reports are community-submitted and may be incomplete or out of date. NavAble is a prototype, not an official UMD service or a guarantee of accessibility.

## What NavAble adds—and what already exists

NavAble is not starting from a blank map. UMD’s [official Campus Web Map](https://maps.umd.edu/map/) already includes route finding and an **Accessible Pathways** option; UMD directs people to use that option for accessible pedestrian routes ([UMD guidance](https://today.umd.edu/ready-set-glow-campus-core-gets-first-traffic-signal)). Google Maps also offers wheelchair-accessible **transit** route options ([Google Maps](https://blog.google/products-and-platforms/products/maps/introducing-wheelchair-accessible-routes-transit-navigation/)). Use those official resources for authoritative campus information.

NavAble’s intended differentiator is the **live, user-specific campus walking feedback loop**. UMD already publishes accessible-path information and construction updates; NavAble focuses on matching a specific traveler’s constraints to the campus path graph and feeding community observations back into route selection:

- Compare a standard walking route with a route shaped by a person’s mobility needs. When a submitted barrier intersects a route, calculate an alternate that avoids the reported path segment while keeping the same mobility restrictions.
- Let people submit a barrier report, optionally with a photo. Reports become inputs to subsequent route calculations, and active navigation can refresh when reports change.
- Keep traveler-facing route warnings generic and label reports unverified; the reporter’s free-text description is not repeated in those warnings.
- Expose campus lookup, route recommendation, live reports, and report submission through an MCP server that an AI client can call.

**Important boundary:** NavAble does not currently import or synchronize UMD’s official Accessible Pathways layer. Its routing graph is based on OpenStreetMap, with NavAble’s own community reports and terrain estimates. Map coverage and report quality are incomplete, so routes are not certified accessible. The goal is to add a responsive, personalized layer alongside campus tools—not claim those tools do not exist.

## Repository map

```text
NavAble/
├── backend/
│   ├── app.py                 ASGI entry point (`uvicorn backend.app:app`)
│   ├── api.py                 FastAPI routes, request validation, response models in use
│   ├── models.py              Pydantic response models (Hazard, Step, RouteResult, CompareResponse…)
│   ├── config.py              Paths and tuning constants (snap radii, speeds, cache sizes)
│   ├── storage.py             Hazard/place JSON files, atomic writes, report expiry
│   ├── graph.py               Load the OSM walking graph and snap reports to its edges
│   ├── routing.py             Personalized planner: edge costs, endpoint splits, alternatives
│   ├── guidance.py            Turn-by-turn steps built from a planned path
│   ├── reference_routing.py   Simple length-plus-penalty router kept as a test baseline
│   ├── geo.py                 Distance, bearing and projection helpers
│   ├── spatial.py, overlay.py Spatial indexes and request-local graph overlays
│   ├── alternatives.py        Bounded search for diverse alternative routes
│   ├── campus_places.py       Indexed MongoDB place catalog and JSON snapshot fallback
│   ├── capabilities.py        User-reviewed mobility constraints; local/OpenAI interpretation
│   ├── profiles.py            Mobility presets and typed-needs matching
│   ├── search.py              Place search and Photon fallback
│   ├── photo_assessment.py    Optional OpenAI image suggestion for a reported barrier
│   └── voice.py               Speech transcription through the backend
├── data/
│   ├── campus_places.json    Imported OSM campus-area directory snapshot
│   ├── places.json           Small saved-place list used by legacy/basic endpoints
│   ├── hazards.json          Local active community reports (mutable demo data)
│   ├── hazards_seed.json     Reports restored by the demo reset action
│   ├── path_grades.json      Terrain estimates; not surveyed sidewalk grades
│   ├── umd_walk.graphml      OSM campus walking network
│   └── photos/               Uploaded report photos
├── mobile/
│   ├── App.js                Tabs and composition; state lives in hooks/
│   ├── screens/              NavigateScreen, ReportScreen, SlopeScreen, SettingsScreen
│   ├── components/           Button, RouteMap, MapPanel, RouteCard, StepList, PlaceSearch, …
│   ├── hooks/                useApi, useLocation, useProfile, useRoutePlanner, useNavigation
│   ├── lib/                  Import-free helpers tested with Node (guidance, trip, api, …)
│   ├── theme.js              Colors and shared styles
│   ├── constants.js          Labels (hazards, profiles) and navigation tuning values
│   ├── config.js             Backend URL from EXPO_PUBLIC_API_URL
│   ├── app.config.js         Expo identity, permissions, and the backend URL
│   ├── .env.example          Template for mobile/.env.local
│   ├── precomputed_routes.json  Legacy previews; live phone routing does not load them
│   └── package.json          Expo and React Native dependencies/commands
├── plugin/
│   └── mcp_server.py         MCP campus lookup, route recommendation, report tools
├── web/
│   └── index.html            Leaflet report/dashboard interface, served by the API
├── scripts/
│   ├── import_campus_places.py  Import/index campus OSM directory
│   ├── setup_mongodb.py         Configure local MongoDB settings
│   ├── setup_openai.py          Configure the backend OpenAI key
│   ├── prepare_elevation.py     Build terrain estimates for the path graph
│   ├── generate_precomputed_routes.py  Legacy route-preview generator
│   ├── relabel.py               Human-reviewed photo-label utilities
│   └── LABEL_PROMPT.md          Photo-label review prompt
├── tests/                    Python backend and Node mobile helper tests
├── .gitignore                Local secrets, environments, caches, and build output
├── DATA_SOURCES.md           Data provenance, licenses, and known gaps
├── requirements.txt          Backend Python dependencies (pinned)
├── requirements-dev.txt      Test and lint tools
├── pyproject.toml            Ruff and pytest configuration
└── README.md
```

`frontend/` is an unused placeholder; the dashboard source is `web/index.html`. `backend/campus_places.py` uses MongoDB when configured and falls back to the checked-in campus snapshot. Python virtual environments, Python bytecode, Expo state, Node dependencies, and `.env` are excluded by `.gitignore`.

## How the pieces fit together

```mermaid
flowchart LR
  Phone[Expo phone app] -->|HTTP JSON / multipart| API[FastAPI backend]
  Dashboard[Leaflet web dashboard] -->|HTTP JSON / multipart| API
  MCP[ChatGPT MCP server] -->|HTTP JSON| API
  API --> Graph[OSM campus walking graph]
  API --> Directory[MongoDB campus_places or data/campus_places.json]
  API --> SavedPlaces[data/places.json]
  API --> Reports[data/hazards.json and photos]
  API --> Terrain[data/path_grades.json]
```

### Route request

1. Choose any mapped campus start and destination, using search, GPS, or presets.
2. In Settings, tap the manual or power wheelchair quick preset, or describe your needs in your own words and save. The saved description and interpreted preferences stay on the phone and are reused after reopening. Edit and save again whenever your needs change; unsaved text does not affect routing. A short interpretation summary explains what was recognized. The other visible preset tiles are placeholders and do not change routing yet.
3. The phone sends `POST /route/personalized`. `backend/routing.py` splits the nearest path at each endpoint and searches a directed NetworkX graph with personal restrictions and current reports. Hard restrictions exclude paths; preferences add costs.
4. Compare the standard walking route, the route matching the saved mobility profile, and—when a report intersects either path—an alternate that avoids those reported path segments while retaining the same mobility restrictions. Select the mobility route or the alternate before starting. The map draws standard walking in dashed red, mobility in green, and the issue-avoiding alternate in blue. Traveler warnings use generic hazard-type wording (for example, “Possible issue with a staircase; it might be best to avoid this route”) and never repeat the reporter’s free-text description. Reports remain unverified. During navigation the phone polls reports every five seconds, recalculates when they change, and uses speech/haptics to announce a newly relevant report. Reports do not reach users through push notifications when NavAble is closed. If no route satisfies the selected restrictions, turn-by-turn guidance stops, but the standard walking path remains visible as a clearly labeled reference.

Every origin uses live routing. Saved route previews are no longer consumed by the phone. Terrain estimates are loaded from `data/path_grades.json`; they are not verified sidewalk grades. Unassessed properties are shown explicitly, and excluding all unassessed paths may produce no route. See [data sources and limitations](DATA_SOURCES.md).

## Where to make changes

| If you want to change… | Start here | Also check |
|---|---|---|
| Phone screens and layout | `mobile/screens/` | `mobile/components/`, `mobile/theme.js` |
| Navigation cues, GPS tracking, rerouting | `mobile/hooks/useNavigation.js` | `mobile/lib/guidance.js`, `mobile/constants.js` |
| Route requests and report polling on the phone | `mobile/hooks/useRoutePlanner.js` | `mobile/hooks/useApi.js` |
| Backend routes or request/response fields | `backend/api.py` | `backend/models.py`, `mobile/`, `web/index.html`, `plugin/mcp_server.py` |
| Path search and route costs | `backend/routing.py` | `backend/config.py`, `backend/profiles.py` |
| Turn-by-turn step wording | `backend/guidance.py` | `mobile/lib/guidance.js`, `mobile/lib/voiceLanguage.js` |
| Hazard snapping and graph loading | `backend/graph.py` | `backend/spatial.py` |
| Preset accessibility behavior or typed-needs matching | `backend/profiles.py` | Mobile profile labels and route cache |
| Campus place catalog and search | `backend/campus_places.py`, `backend/search.py` | `mobile/PlaceSearch.js`, `scripts/import_campus_places.py` |
| Add a hazard type | `backend/profiles.py` | `mobile/constants.js`, dashboard, and route cache |
| Dashboard layout or map behavior | `web/index.html` | Backend endpoint contract |
| MCP tools for AI clients | `plugin/mcp_server.py` | Backend API |
| GPS acquisition and phone location errors | `mobile/lib/location.js` | `mobile/hooks/useLocation.js` |
| Campus data provenance and limits | `DATA_SOURCES.md` | `data/campus_places.json`, `data/umd_walk.graphml` |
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

Leave this terminal open. A successful startup with the graph present prints that campus geometry and terrain estimates are ready. If port 8000 is already occupied, stop the existing Uvicorn process with Ctrl+C in its terminal before starting another one; two backend copies cannot bind the same port.

Check the backend on the computer:

```powershell
Invoke-RestMethod http://localhost:8000/health
Invoke-RestMethod http://localhost:8000/places
Invoke-RestMethod "http://localhost:8000/route?start=McKeldin%20Library&end=Stamp%20Student%20Union&profile=walking"
```

API documentation is available at [http://localhost:8000/docs](http://localhost:8000/docs). If `data/umd_walk.graphml` is missing, the backend downloads the UMD-area walking graph on first use; that requires network access and can take time.

### 2. Run the phone app

Copy `mobile/.env.example` to `mobile/.env.local` and set `EXPO_PUBLIC_API_URL` to the computer’s LAN IPv4 address, for example `http://192.168.1.25:8000` (find it with `ipconfig` in PowerShell, under your Wi-Fi adapter). Do not use `localhost` from a phone: it means the phone itself. `.env.local` is ignored by Git, so each teammate keeps their own address. Restart Expo after changing it.

In a second PowerShell window:

```powershell
cd mobile
npm install
npx expo start --tunnel
```

Scan the QR code with Expo Go. After frontend code changes, press `r` in the Expo terminal or reload the project in Expo Go. Expo’s tunnel carries the JavaScript bundle; it does **not** automatically tunnel the backend. The phone must be able to reach `EXPO_PUBLIC_API_URL` as well. On the same Wi-Fi, allow Python/Uvicorn through Windows Firewall on a private network. On different networks, expose the backend through an HTTPS tunnel (for example ngrok) and put that URL in `mobile/.env.local`.

### 3. Run the dashboard (optional)

With the backend running, open [http://localhost:8000/](http://localhost:8000/). The dashboard is a static page in `web/index.html`; it uses Leaflet and public OpenStreetMap tiles.

### 4. Run the MCP server (optional)

With the backend still running, open another PowerShell window from the repository root:

```powershell
.\.venv\Scripts\Activate.ps1
python -m uvicorn plugin.mcp_server:app --host 127.0.0.1 --port 8001
```

The MCP endpoint is `http://127.0.0.1:8001/mcp`. Its tools are `list_campus_places`, `get_live_hazards`, `recommend_accessible_route`, and `submit_barrier_report`. The route tool asks the backend to interpret stated needs, then requests an evidence-aware route. If `OPENAI_API_KEY` is configured, the backend uses OpenAI to draft the capabilities; otherwise it uses its local interpreter. The report tool writes an unverified community report to the backend, so ChatGPT should confirm the observed barrier details and coordinates with the user first. ChatGPT needs a reachable MCP URL, usually through a secure tunnel. Keep both the backend and MCP server running while connected.

## Optional OpenAI interpretation

The phone sends typed preferences to `POST /capabilities/interpret`. With `OPENAI_API_KEY`, OpenAI drafts explicit capabilities for the user to review; without a key, NavAble uses its local interpreter. The user’s reviewed capabilities constrain the route. The local graph—not the model—chooses real mapped paths and enforces hard restrictions. The MCP route tool follows the same flow. Photo assessment uses `POST /report/assess` when the key is configured. Set `OPENAI_VISION_MODEL` to an image-capable model available to your account (default `gpt-4.1`). Manual reports and local interpretation work without a key.

Photo assessment sends a resized photo, with metadata removed, to OpenAI after the user taps the assessment button. It returns an unverified suggestion of type, severity, evidence, and uncertainty. The user reviews it before submission. It does not infer exact dimensions, slope, or universal wheelchair passability. The backend binds suggestions to the uploaded photo for 30 minutes. Camera inference has mocked tests; live model behavior requires a configured key and field evaluation.

For a temporary PowerShell session, enter the key securely in the same window before starting Uvicorn:

```powershell
$secureKey = Read-Host "OpenAI API key" -AsSecureString
$keyPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
try { $env:OPENAI_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPtr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPtr) }
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000
```

Do not put the key in `mobile/config.js`, commit it, or send it to the phone. `.env` is ignored by Git and loaded by the backend at startup. Run `python scripts/setup_openai.py` to enter and verify a key locally with hidden input; restart the backend afterward. Existing process environment variables take precedence. API billing is separate from a ChatGPT subscription. Never paste a real key into chat or source control; revoke it if exposed.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/health` | Backend liveness check |
| `GET` | `/places` | Small saved-place list for basic/legacy use |
| `GET` | `/places/campus` | Campus directory snapshot for in-app suggestions |
| `GET` | `/places/search?q=…` | Search campus directory, then Photon fallback |
| `GET` | `/profiles` | Preset profile costs and speeds |
| `GET` | `/hazards` | Active community reports |
| `GET` | `/route?start=…&end=…&profile=…` | Live profile-aware route and walking comparison |
| `POST` | `/route/personalized` | Route using explicit personal capabilities |
| `POST` | `/capabilities/interpret` | OpenAI-backed capability draft when configured; otherwise local draft |
| `POST` | `/report/assess` | Optional photo barrier suggestion, without submitting a report |
| `POST` | `/route/custom` | Route with explicit profile costs |
| `POST` | `/route/recommend` | Interpret typed needs and calculate a local route |
| `POST` | `/report` | Submit a multipart hazard report and optional photo |
| `DELETE` | `/hazards/{hazard_id}` | Remove a report |
| `POST` | `/admin/reset` | Restore `data/hazards_seed.json` |
| `POST` | `:8001/mcp` | MCP JSON-RPC endpoint (route recommendation and barrier-report submission) |

For `/route`, `start` and `end` may be exact saved place names or `latitude,longitude` strings. The `profile` must be one of the keys returned by `/profiles`.

## Local data and generated assets

- `data/campus_places.json` is the checked-in campus-area place snapshot; MongoDB stores the searchable indexed catalog when configured. `data/places.json` is a smaller saved-place list used by basic/legacy endpoints.
- `data/hazards.json` stores reports submitted to this local backend. `data/hazards_seed.json` is restored by Reset demo data. Photos are written beneath `data/photos/`.
- The Report tab lists active community reports and offers a confirmation-protected delete action. Deletion removes a report for everyone using this backend; the prototype does not have user accounts or report ownership.
- `data/umd_walk.graphml` is the campus graph used for routing. It is based on OpenStreetMap data.
- `mobile/precomputed_routes.json` is a legacy demo asset, no longer loaded by the phone. Its generator remains for legacy experiments:

  ```powershell
  .\.venv\Scripts\Activate.ps1
  python scripts/generate_precomputed_routes.py
  ```

- `cache/` may contain local library/network cache files; it is not app route data.

## Contributor notes and known limits

- Keep secrets on the backend. Never put `OPENAI_API_KEY` in the Expo bundle.
- Treat typed needs and report descriptions as user data, not executable instructions. Keep route recommendations bounded to supported profile costs and hazard types.
- The MCP route and report tools are reachable only through the separately running MCP server. `submit_barrier_report` writes an unverified community observation; confirm its type, severity, and location with the user before calling it.
- The API currently has no user authentication. Use it only as a development/hackathon prototype on a trusted network, not as a public production service.
- Route paths and place pins depend on OpenStreetMap coverage and the saved coordinates. Verify the intended entrances and conditions on the ground before relying on a route.
- Reports are not independently verified, and a missing report does not mean a path is clear.
- Do not present an unassessed path as verified accessible. The phone requires a live route before navigation.

## Working with Codex or another contributor

This README is the shared project guide. Before changing code, check `git status` and read the file for the component being changed. Preserve local report data and API secrets. If an API response changes, update every client listed in the change table. Rebuild the route preview asset only when the graph, saved campus places, or preset profiles change.

Run the routing, report/photo, search, and GPS tests from the repository root:

```powershell
python -m pip install -r requirements-dev.txt
python -m pytest                 # backend tests (offline)
ruff format --check .            # Python formatting (line length 100)
ruff check .                     # Python lint
cd mobile
npm test                         # phone helper tests with Node
npx prettier --check .           # phone formatting
npx expo export --platform ios --output-dir "$env:TEMP\navable-ios-check"
```

For API behavior, run the backend and use the route example under **Run the backend** or inspect `/docs`. For phone UI changes, reload the Expo Go bundle after Metro rebuilds it.

## Suggested demo flow

1. Start the backend and phone app; choose a saved start, destination, and mobility profile.
2. Show the live route and its unassessed-condition warnings.
3. Submit a clearly labeled rehearsal barrier report from the app or dashboard.
4. Show the report appear and the route update for the selected profile.
5. Explain which path changed, the extra time, and the report’s timestamp/source. Be clear that reports are community-submitted.

## Destination search and GPS troubleshooting

In either the Start or Destination field, type a building, place, or address and submit the search. The imported campus directory supplies local suggestions; submitted queries use `GET /places/search?q=...`, which searches the indexed campus catalog and falls back to [Photon](https://github.com/komoot/photon) for places outside it. Search results use their coordinates for both mobility-profile and custom-needs routes; their names do not need to exist in `data/places.json`. The backend applies an eight-second upstream timeout, an hour-long bounded cache, and at most one new upstream geocoding request per second in this single-process prototype. Set `PHOTON_SEARCH_URL` on the backend to use another Photon instance. The public demo service has no availability guarantee and is intended for reasonable request volumes; use a dedicated instance before scaling.

Place search can return locations anywhere, but hazard-aware routes still use the UMD walking graph. Origins or destinations more than 80 meters from any mapped path are rejected with an explicit coverage error. Search does not extend routing coverage.

**My location** reuses a device fix only when it is at most 30 seconds old with accuracy within 75 meters; otherwise it waits for a GPS update using a subscription that is removed after success or cancellation. Concurrent location requests share the same acquisition. The Start section shows GPS status and location errors. App API calls have no automatic deadline by default; a slow or unreachable backend can leave a request waiting until it responds or the user cancels where the UI offers cancellation. Check the phone’s Expo Go network permission, backend address in Settings, Wi-Fi, and that Uvicorn is running. Saved route previews do not prove that the live backend is reachable.

After backend changes, restart Uvicorn (or start it with `--reload` during development). After mobile changes, reload Expo Go.

### Per-computer phone backend address

Create `mobile/.env.local` with `EXPO_PUBLIC_API_URL=http://YOUR_WIFI_IP:8000` (see `mobile/.env.example`). This local file is ignored by Git, so teammates can use different computers. On macOS, find the address with `ipconfig getifaddr en0`; on Windows, use `ipconfig`. Restart Expo after changing the override and reload Expo Go. This public variable contains only the backend URL; API secrets stay in the root `.env` on the backend.

### Campus directory in MongoDB

Campus destination search uses `navable.campus_places` in MongoDB. Configure it with hidden input:

```powershell
.\.venv\Scripts\Activate.ps1
python scripts/setup_mongodb.py
python scripts/import_campus_places.py
```

The setup writes `MONGODB_URI` and `MONGODB_DATABASE` into the root `.env`, preserving OpenAI settings. Atlas must allow the backend computer's public IP. Restart the backend after setup. Credentials stay on the backend; the phone receives only public place records.

The importer downloads real named OSM features in the campus-area bounding box and retains source IDs, aliases, coordinates, and attribution. It creates indexes on normalized aliases, token prefixes, and geographic coordinates. Re-import is idempotent; only records owned by this importer are replaced. You can re-import the checked-in snapshot without another download:

```powershell
python scripts/import_campus_places.py --from-file data/campus_places.json
```

`GET /places/search` checks this catalog before Photon. `GET /places/campus` supplies the directory once to the app for suggestions as you type. A real-data JSON snapshot supports search if MongoDB is unavailable. Photon remains the fallback for names absent from the directory. This is a campus-area OSM directory, not an exhaustive official UMD inventory. Some records are building centers, not verified accessible entrances. The import adds no accessibility claims. Named streets may have multiple segments.

Data attribution: © OpenStreetMap contributors, ODbL 1.0; retain the source links and license metadata when redistributing the snapshot. MongoDB Community Server uses SSPL; PyMongo is Apache-2.0. Atlas is an external hosted database service with its own account terms.

### Voice input and languages

On the Navigate screen, choose **Use voice**. After the recording disclosure, tap Start listening: the app speaks its start question, records your answer, and ends the recording after a speech pause. Say “my location” or a place name. It reads up to three place matches; answer with a number, then give the destination. It reads back the selected places and accepts spoken confirmation to find the route. A Finish speaking button is available if noise prevents automatic pause detection. Cancel stops recording and any pending upload. Voice input is foreground-only and closes when the app goes into the background.

In Settings, select English, Spanish, Hindi, French, Mandarin Chinese, or Arabic. The preference persists locally. **Speak your profile** transcribes into the existing editable profile text box; review and save as usual. Spoken turn instructions use the selected language and keep proper place names unchanged. The full interface and free-form hazard descriptions are not translated; unknown instruction formats retain the English text. **Repeat direction** repeats the current instruction even when automatic spoken directions are muted. Phone speech voices vary; use Test voice, install the desired language voice if unavailable, and turn off Silent Mode on iPhones when using `expo-speech`.

The `expo-audio` recorder and `expo-file-system` cleanup work with Expo Go; microphone permission is requested. Speech recognition uses `POST /voice/transcribe` on the backend, which forwards audio to OpenAI's transcription endpoint using `OPENAI_API_KEY`. `OPENAI_TRANSCRIBE_MODEL` defaults to `gpt-transcribe`. Audio is not saved by the backend; client cache recordings are deleted after processing or cancellation. OpenAI's applicable API data policies still apply. Transcription needs a network connection and API billing; device speech output uses the phone's installed voices. Recordings above 20 MB are rejected. Place recognition can be imperfect, so the flow asks for a numbered selection and final confirmation rather than silently choosing a location. Speech input and output require real-device testing for accents, background noise, and each language. Automated tests cover prompt sets, number choices, direction translation, and transcription handling.

Live navigation now presents metric distance-to-turn and the following maneuver, beginning with a labeled route-start preview. It follows foreground GPS at approximately 1 m / 1 second requested intervals (actual delivery depends on the phone). Guidance pauses for fixes older than 30 seconds or worse than 35 m reported accuracy. Three consecutive fixes more than 30 m from the mapped route trigger a reroute; retry attempts are throttled to avoid repeated requests. Progress moving backward by over 20 m displays a direction warning. This requires outdoor device validation and does not provide background navigation.

### Routing performance (first bug-fix item)

Install the Python 3.12 runtime with `python -m pip install -r requirements.txt`; developer checks use `requirements-dev.txt`. No new paid service is used. SciPy supplies the reusable spherical node KD-tree, and Shapely supplies the projected edge STRtree. Indexes are built once for a loaded graph. Treat loaded graph topology, coordinates, and attributes as immutable; after an importer changes an existing graph object, call both `backend.spatial.clear_spatial_indexes()` and `backend.routing.clear_routing_caches()`, or load a new graph object.

Personalized routes reuse bounded weighted MultiDiGraph bases. Cache keys include graph identity, complete capabilities/multipliers/speed, active report contents, grades, and avoided report IDs. Expired reports are filtered on every request. `refresh_hazards` clears weighted and report-association caches and rebuilds the legacy per-edge lookup. The active API also detects report edits through content-based keys, without requiring the legacy refresh function.

Each request uses read-only adjacency overlays to isolate virtual endpoint nodes and split only its start/end edges. Cached base topology is not copied; only visited adjacency lists are filtered. This avoids re-evaluating all edge costs and transforming all edge geometry. Geometry/report spatial matching and weighted bases are bounded process-local caches; a new process must prepare them again. Response fields are unchanged.

Run `.venv/bin/python -m pytest tests/test_routing_performance.py -q -s` for the synthetic 2,047-edge/200-report benchmark. The timed first request includes report assignment and weighted graph construction, after the one-time spatial-index preparation that startup performs. Both first and repeated requests must be under 200 ms on this machine; this is not a universal latency guarantee or a network benchmark.

All pytest tests disable network/DNS connections and OSM downloads. Routing tests use synthetic MultiGraphs. The required lint and format checks cover the Python repository; this change includes mechanical formatting/import cleanup of existing files so those checks pass.

### Cost model and report confidence

`backend/profiles.py:routing_cost` contains the model table. Soft penalties use severity × personal multiplier × 40 meters × confidence. The single-report starting weight is 0.6. Only distinct trusted reporter identities within 15 m and 30 days increase it (up to 0.95); anonymous submissions do not corroborate each other. Current public forms do not authenticate identities or accept `reporter_verified`; trusted identity data is a hook for an independently verified import, not a claim that device IDs prove independence. Confidence decays using per-type half-lives and is evaluated hourly for cache reuse. Missing timestamps remain explicitly unknown. This is a ranking heuristic, not a probability of safety. Hard restrictions and closures are never relaxed by low confidence.

OSM stairs and rough surfaces (including grass and sett) produce route evidence marked `implicit: true`, source OpenStreetMap. Their severity 1 and confidence 1 are cost conventions, not measured condition severity or field verification. They are not inserted into community reports. Mapped numeric inclines take priority over terrain estimates; raw geometry plus a single OSMnx reversal flag is required to establish travel direction. Otherwise the absolute incline is conservatively applied in both directions. Non-numeric up/down labels, degrees, and mixed simplified values remain unknown. Uphill ETAs use an explicit heuristic slowdown, with no downhill speed bonus; missing grade retains base speed.

`profile_route` stays empty and blocked if no permitted route exists. The additive `fallback_route` is a separately marked blocked reference, never navigable as an accessible route. Both the app and dashboard label the reference and distinguish mapped observations from unverified reports.

### Diverse route alternatives

Route responses add `alternatives` (ranked route objects with `cost` and `reason`) and `alternatives_note`, retaining all previous fields. HTTP route endpoints request up to three; personalized requests can set `max_alternatives` from 1 to 3. The mobile app requests one during active reroutes for responsiveness, and three when initially planning. The primary route is unchanged by requesting additional options. Core `plan` defaults to one so the primary-route performance benchmark remains separate from the more expensive alternative search.

After hard constraints are removed, parallel edges are collapsed to their cheapest permitted representative for `nx.shortest_simple_paths`. At most 24 candidates are inspected. Accepted options must share less than 70% of the shorter route's physical segment length with every earlier option. Fewer than three is expected where alternatives are too similar or unavailable; the bounded search is not an exhaustive claim that no other path exists. Reasons reference actual mapped/reported obstacles on the baseline and show estimated extra minutes. The app and dashboard let the user inspect/select these alternatives.

### Maneuvers and nearby barrier warnings

Directions merge bends on the same named street, using Bear at 25–60 degrees, Turn at 60–120, and Sharp at 120 or more. Shallow turns after approaches under 10 m are suppressed as geometry jitter; real turns of at least 60 degrees are retained even on short approaches. Sharp reversals on the same street are retained. Street-name underscores are removed for speech.

During foreground navigation, the phone projects its GPS fix and each barrier onto the selected route. Nearby barriers trigger once at 30 m and once at 10 m along the route; jumping directly inside 10 m skips the stale 30 m warning. Reports behind the traveler or more than 30 m off the selected route are excluded. Baseline barriers absent from the selected route use “Your route goes around it.” These are approximate proximity warnings, not surveyed clearances. Known hazard types have templates in all six voice languages; raw IDs and report descriptions are not spoken by this warning system. The announcement history resets for each trip and survives rerouting. Accuracy and timing still need outdoor device validation.

### Safe manual photo-label import

Keep the manual ChatGPT workflow: attach photos with their report IDs and use `scripts/LABEL_PROMPT.md`; save the returned JSON as `labels.json`. The model is offering visual guesses for review, not verifying accessibility. Stop the backend before importing to avoid competing report writes.

```bash
# Preview suggestions without changing any files.
.venv/bin/python -m scripts.relabel labels.json --dry-run
# Store guesses under suggested; every original report field is preserved.
.venv/bin/python -m scripts.relabel labels.json
# Only after human review: preview and apply changes to the original fields.
.venv/bin/python -m scripts.relabel labels.json --trust-labels --dry-run
.venv/bin/python -m scripts.relabel labels.json --trust-labels
```

Use `--hazards /path/to/hazards.json` for another local report file. Invalid or duplicate labels reject the entire batch before any writes. Changed imports make a unique exact-byte backup under the report file's `backups/` directory before an atomic replacement; backup `.bak` files are ignored by Git. Repeating an unchanged import writes nothing. The app and dashboard show pending suggestions as unapplied; routing uses only the original fields until labels are explicitly trusted. Restart the backend after importing so cached routing data refreshes. Backups preserve the original data but do not coordinate concurrent server writes, so keep the backend stopped during this operation.
