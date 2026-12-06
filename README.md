# NavAble

**Campus directions that fit how *you* move.**

NavAble is a phone app, plus a ChatGPT plugin, that finds walking routes across the University of Maryland campus based on what each person can and can't do: no stairs, gentle slopes only, wide enough for a wheelchair, away from a broken elevator someone reported an hour ago.

> Helping people with mobility disabilities get around a campus built mostly for people without them.

---

## TL;DR

- **The problem.** Map apps give everyone the same walking route. For someone in a wheelchair, on crutches, or using a cane, that route can end at a staircase, a steep hill, or a closed path, with no warning until they're standing in front of it.
- **What NavAble does.** You describe your needs once ("I use a manual wheelchair, no stairs, nothing steeper than 5%"). Every route after that is planned around *your* limits, side by side with the standard route, so you can see what it avoids.
- **It stays current.** Anyone can report a barrier (a broken elevator, construction, a blocked curb cut) with a photo. NavAble reroutes around it within seconds, including for people already walking.
- **It works the way people do.** Turn-by-turn directions are spoken aloud and shown on a live map, with warnings before you reach a reported barrier. You can speak instead of type, and the whole app runs in six languages: English, Spanish, Hindi, French, Chinese and Arabic (right to left).
- **It works inside ChatGPT.** The NavAble plugin lets anyone ask ChatGPT, *"I use a wheelchair and can't do stairs. Get me from Allegany Hall to South Campus Dining Hall,"* and get a real route back, computed from the campus map rather than guessed by the AI.
- **It's honest about what it doesn't know.** Unassessed paths and unverified reports are labeled. AI only suggests; people review, and the map decides the route.
- **Built with Codex.** Codex wrote NavAble, from the routing engine and phone app to the ChatGPT plugin and the tests that check it.
- **It's tested.** 136 automated tests (93 backend, 43 app), plus end-to-end checks of the ChatGPT plugin against the live backend.

---

## The problem

Picture a student who uses a manual wheelchair and lives in Allegany Hall. Dinner is at South Campus Dining Hall, a few hundred meters away. A typical map app shows one walking route, the same one it shows everyone. It doesn't know whether that route has steps, how steep the hill is, or that the curb cut on the corner has been blocked by construction since Tuesday.

So the student does what many disabled students do: memorizes the routes that work, asks friends, or finds out the hard way and backtracks. Every new building, every detour and every closure becomes a problem to solve alone. And the people who *do* know about a barrier have no quick way to warn the next person.

**A better outcome:** open an app, pick a destination, and get a route you can actually take, one that knows your limits and what other people saw on campus today.

---

## Why NavAble, when map apps already exist

Most map apps answer *"what's the shortest way?"* NavAble answers *"what's the best way **for me**, right now?"*

| | General map apps (walking) | UMD campus map | **NavAble** |
|---|---|---|---|
| Route shaped by *your* limits (stairs, slope %, path width, rough ground) | One route for everyone | One shared accessible-pathways option | ✅ Set once, used on every route |
| Shows what your route avoids, next to the standard route | — | — | ✅ Side by side, with the extra time it costs |
| Barriers reported by people on campus today | — | Official construction notices | ✅ Anyone can report, with a photo; routes update within seconds |
| Warns you *before* you reach a reported barrier while walking | — | — | ✅ Spoken and vibration warnings at 30 m and 10 m |
| Reroutes mid-walk when a new barrier is reported on your path | — | — | ✅ Checks for new reports every 5 seconds |
| Speak your trip instead of typing | Varies | — | ✅ Voice input in 6 languages |
| Ask an AI assistant for an accessible route | — | — | ✅ ChatGPT plugin |

To be fair to what already exists: UMD's [Campus Web Map](https://maps.umd.edu/map/) has an **Accessible Pathways** option, and Google Maps offers wheelchair-accessible routes for public transit. Those are valuable, and NavAble doesn't replace them. What it adds is a route that's personal (your own limits, not one shared definition of "accessible") and live (it reacts to what people reported today).

---

## What it looks like in use

1. **Describe yourself once.** In Settings, tap a quick profile (manual wheelchair, crutches, cane or walker, low vision, stroller) or say/type your needs in your own words. Fine-tune the details:
   - Stairs: OK, avoid, or never.
   - Steepest uphill and downhill you can manage, in percent.
   - Minimum path width.
   - How to treat rough ground.
   - Whether to allow paths nobody has assessed.
2. **Pick where you're going.** Search any of **1,923 campus places** (dorms, dining halls, libraries, buildings), use your current location, or say it out loud.
3. **Compare your options.** NavAble draws the standard walking route (dashed red) next to *your* route (green), and an extra route that dodges a freshly reported barrier when there is one (blue), plus up to three alternatives, each with its distance, time and reason.
4. **Walk it.** Live turn-by-turn directions, spoken in your language, with the map following you. Warnings come before reported barriers; if you wander off the path, it reroutes; if someone reports a new barrier on your route, it reroutes again.
5. **Pay it forward.** See a broken elevator? Report it with a photo in a few taps: pick the type, set severity 1–5, mark it on the map, and optionally have it expire after an hour, a day or a week. The next person's route already knows.

**A real example**, computed by NavAble on the campus map. From Stamp Student Union to McKeldin Library for a manual wheelchair user who can't use stairs:

| | Standard walking route | NavAble wheelchair route |
|---|---|---|
| Distance | 329 m | 373 m |
| Time | 7.3 min | 8.1 min |
| Barriers on the way | 1 | **0** |

**Less than a minute longer, with no barrier in the way.** Showing that trade-off openly, instead of hiding it, is the point.

---

## Ask ChatGPT: the NavAble plugin (MCP)

NavAble also runs as a **ChatGPT plugin**, built on the Model Context Protocol (MCP), so people can get an accessible route just by asking, without installing anything.

### What the plugin can do

| Tool | What it does |
|---|---|
| `list_campus_places` | Searches the full campus directory ("Allegany" → Allegany Hall) so ChatGPT confirms the exact place before routing |
| `recommend_accessible_route` | Takes the start, the destination, and the person's needs in plain words, and returns a personalized route compared with the standard one: distance, time, barriers avoided, turn-by-turn steps, and warnings |
| `get_live_hazards` | Lists barriers people reported recently, with when they were reported |
| `submit_barrier_report` | Files a new barrier report, after ChatGPT confirms the details with the person |

### Try it

Select the plugin with **@NavAble** in ChatGPT and ask:

> I use a manual wheelchair and can't do stairs. Get me from Allegany Hall to South Campus Dining Hall.

**The real conversation in ChatGPT:**

![ChatGPT using the NavAble plugin: a stair-free route from Allegany Hall to South Campus Dining Hall, 7.6 minutes and 391 meters, with no mapped stairs on the route](docs/images/chatgpt-plugin-route.png)

![ChatGPT listing NavAble's route directions and accessibility warnings: a mapped staircase was avoided, 29 path segments are unassessed, and slopes are estimates](docs/images/chatgpt-plugin-warnings.png)

**Checking the answer.** We compared ChatGPT's answer with the raw response NavAble's backend gave for the same trip:

| | ChatGPT's answer | NavAble backend | Match |
|---|---|---|---|
| Time | 7.6 min | 7.6 min | ✅ |
| Distance | 391 m | 390.9 m | ✅ |
| Stairs on route | None (a mapped staircase avoided) | 0 barriers; the standard route's staircase avoided | ✅ |
| Unassessed segments | 29 | 29 | ✅ |

So the numbers come from NavAble, not from the AI. Two parts of the screenshots come from ChatGPT rather than NavAble, so don't read them as NavAble's results:
- **The map card.** Its "Walk ~5 min" and "Closed" labels are ChatGPT's own place details, not a route NavAble checked.
- **The wording of the directions.** ChatGPT shortens NavAble's 13 steps into 7, so it's worth checking them against the app.

The full comparison NavAble returned, including the standard walking route:

| | Standard walking route | Wheelchair route |
|---|---|---|
| Distance | 387.8 m | 390.9 m |
| Time | 7.9 min | 7.6 min |
| Barriers on the way | 1 | **0** |
| Stairs | allowed | **blocked** |

The wheelchair route is 3 m longer but estimated to be faster. That isn't a typo: the standard route climbs a mapped staircase and about 190 m of uphill (up to an estimated 21% grade), and NavAble's time estimates slow down for uphill. The wheelchair route keeps every climb under about 6%.

It also returns 13 turn-by-turn steps (including "Turn right onto Calvert Service Lane") and the warnings described below.

### What changed because of the plugin

Without the plugin, getting an accessible route meant installing the app. With it, anyone already using ChatGPT can ask in plain language, in a conversation, and the answer comes from NavAble's campus map and live reports rather than the AI's guess. NavAble turns *"I can't do stairs"* into route settings, and **its routing engine picks the actual paths and enforces the limits.** The AI never invents a route.

### How we checked it

- **Tests.** Automated tests (`tests/test_plugin.py`) send the plugin's requests through the real backend. They cover campus search, routing by place name, and rejecting places that don't exist.
- **End to end.** We called the plugin through its public link, the same way ChatGPT does, and compared the result with the same trip in the app.
- **A bug we caught this way.** Testing the plugin end to end showed the route tool crashing before it reached the backend (a naming clash in the code). We fixed it and added the test above so it can't come back silently.

### What it can't do (yet)

- Every route comes back with warnings for ChatGPT to pass on. For the trip above: *"29 path segments have unassessed properties"* and *"No route is certified accessible."* NavAble is honest that much of campus hasn't been surveyed.
- Reports are from the community and aren't verified, so a missing report doesn't mean a path is clear.
- The plugin needs NavAble's backend to be running and reachable from the internet. For now that means a computer running it behind a secure tunnel, not a hosted service.

Setup steps are under [Run it yourself](#run-it-yourself).

---

## How we built it: Codex

**NavAble was developed with Codex.** Codex wrote the project end to end, working from plain-English descriptions of each feature or bug. We reviewed every change, ran it, and added tests before moving on.

### What Codex built

Taken from the project's commit history:

- **The routing engine.** Personalized routes that treat "never" limits as hard rules and preferences as costs. Routes that avoid reported barriers. Up to three genuinely different alternatives, each with an explanation.
- **Speed.** Spatial indexes and cached route graphs, so routes come back in a fraction of a second.
- **The phone app.** Place search, the live route map, turn-by-turn guidance, GPS tracking and rerouting, and spoken barrier warnings.
- **Voice and languages.** Speak your trip, with spoken directions in six languages.
- **Community reports.** Photo reports, optional AI photo suggestions, and safeguards that keep AI labels as suggestions until a person approves them.
- **The campus directory.** 1,923 OpenStreetMap places with fast, indexed search.
- **The ChatGPT plugin.** The MCP server and its four tools.
- **Maintainability.** A restructure of the backend and the app into clear, testable modules.

### A Codex example: warning travelers about reported barriers

**The prompt we gave Codex:**

> Keep showing the route, but warn travelers if it may have a reported issue. Say something neutral like "Possible issue with staircase, might be best to avoid," and let us delete reports.

**What Codex produced:**
- Route warnings driven by community reports, in neutral wording. The app today says *"Possible issue with a staircase; it might be best to avoid this route."*
- An alternative route that avoids the reported issue where one exists. It's drawn in blue on the map.
- Controls to delete reports, behind a confirmation step.

**How we checked it:**
- **Routing tests.** We tested the routing against a small synthetic map graph (a `networkx` MultiGraph), so the tests don't download any map data.
- **The test suite.** We ran it: 28 tests passed at the time, and it has since grown to 136.
- **The app build.** We confirmed the phone app still built (exported) for Android.

**One limitation we found:** shared community reports need rules about who may delete them, and phones couldn't delete reports at all. We added ownership: each report now comes with a private delete key that only the reporter's phone keeps, so people can remove their own reports and nobody else's.

### How we checked Codex's work

- **Automated tests.** Each feature came with automated tests that run offline: 136 today.
- **Real devices.** We ran the app on a phone through Expo Go throughout the build.
- **Measured routes.** We compared routes against the standard walking route to confirm what they avoid and what they cost in extra time.
- **Edge cases.** Codex also did dedicated bug-fix and edge-case passes, which are visible in the commit history.

---

## Built to be trusted

Navigation for disabled people is high-stakes: a wrong route isn't an inconvenience, it can mean being stranded. NavAble was designed around that.

- **AI suggests; people decide.** AI can turn your description into settings, suggest a barrier type from a photo, and transcribe your voice. In every case you see the result and can change it before it counts.
- **The map decides the route, not the AI.** Routes come from a real campus walking map: 6,527 intersections and 8,935 path segments from OpenStreetMap, with slope estimates from USGS terrain data. Hard limits like "never stairs" are never bent to make a route work.
- **It says what it doesn't know.**
  - Paths without accessibility data are labeled unassessed.
  - Slopes are labeled estimates.
  - Community reports are labeled unverified.
  - When no route fits your limits, NavAble says so plainly and shows the standard route only as a clearly marked reference, with turn-by-turn disabled.
- **Only the reporter can remove a report.** Each report comes with a private key kept on the reporter's phone; the server stores only a scrambled (hashed) copy, so nobody else can delete it.
- **Reporters' words aren't repeated.** Warnings use standard wording ("Possible issue with a staircase") rather than repeating a stranger's free text to other users.
- **Privacy.**
  - API keys stay on the server, never on the phone.
  - Voice recordings aren't stored.
  - Photo metadata is stripped before any AI check.
  - Your profile lives on your own phone.
- **Friendly when things go wrong.** Errors are short, translated, and tell you what to do ("Can't reach NavAble. Check your internet connection"), never raw error codes. If something breaks, the app shows a calm "Try again" screen.

**Limitations, and how NavAble handles them**

We'd rather be upfront about what NavAble doesn't know yet. Each limit below is already handled in the app, and each one has a clear next step.

| Limitation | How NavAble handles it today | What's next |
|---|---|---|
| **Map detail.** Entrances, curb heights and cross-slopes are mostly missing from OpenStreetMap. | Unsurveyed paths are labeled *unassessed*, never presented as accessible. Every community report fills in a gap. | Partner with UMD Facilities and accessibility groups to survey key routes. |
| **Slope precision.** Terrain data can miss a short ramp or a steep spot. | Slopes are labeled as estimates, and anyone can report a steep section on the spot. | Add measured slopes from field surveys and phone sensors. |
| **Reports tied to one phone.** There are no user accounts yet. | Only the phone that made a report can delete it, so nobody can remove someone else's report. | Optional accounts, so your reports follow you to a new phone. |
| **Translation polish.** The six languages are machine-translated. | All six are complete, with right-to-left support for Arabic. | Review by native speakers in the UMD community. |
| **Outdoor testing.** GPS guidance is covered by automated tests. | Guidance pauses until it has an accurate GPS position, and it reroutes when you leave the route. | Longer guided walks across campus with real users. |

## How we know it works

| Check | Result |
|---|---|
| Automated tests | **136 passing**: 93 backend (routing, reports, report ownership, search, plugin, error handling) and 43 app (directions, GPS, translations, errors). They run offline. |
| Translations | A test confirms all 6 languages have every message, with matching `{placeholders}`, so no screen falls back to blank text |
| Route speed | Our demo trip takes 0.6 s the first time and about 0.03 s after that |
| Place search | We measured 2.6–3 s per search and traced it to a database timeout. Now about 2 ms. |
| Starting a route from "My location" | Reuses a recent GPS fix (under 2 minutes old) instead of waiting for a new one indoors |
| ChatGPT plugin | Verified end to end through a public link. A bug found this way is fixed and covered by a test. |
| Production polish | No technical error text reaches users. A crash shows a recovery screen. Server-only settings are hidden in real builds. |

---

## How it works

```mermaid
flowchart LR
  Phone["📱 NavAble app<br/>(React Native / Expo)"] --> API
  GPT["💬 ChatGPT"] -->|"@NavAble"| MCP["🔌 NavAble plugin<br/>(MCP server)"] --> API
  Web["🖥️ Web dashboard"] --> API
  API["⚙️ NavAble backend<br/>(FastAPI)"] --> Graph["🗺️ Campus walking map<br/>OpenStreetMap + USGS slopes"]
  API --> Reports["⚠️ Community reports<br/>and photos"]
  API --> Places["📍 1,923 campus places"]
  API -. "optional" .-> AI["✨ OpenAI<br/>needs, photos, voice"]
```

- **Routing.** The backend scores every path segment against your limits. Hard limits (like "never stairs") remove segments entirely; preferences (like "avoid rough ground") make them cost more. It then finds the best route through what's left, plus genuinely different alternatives.
- **Reports.** Each report is attached to the path segment it's on. Only active, unexpired reports affect routes.
- **AI is optional.** With an OpenAI key, NavAble uses it to read your needs, suggest barrier types from photos, and transcribe voice. Without one, typed needs fall back to a built-in interpreter and photos to manual reporting; only spoken input needs the key.

---

## Run it yourself

You need Python 3.12, Node.js, and the Expo Go app on your phone. From the project folder in PowerShell:

**1. Backend**
```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000
```

**2. Phone app.** Copy `mobile/.env.example` to `mobile/.env.local` and set `EXPO_PUBLIC_API_URL=http://YOUR_LAPTOP_IP:8000` (find the IP with `ipconfig`). Then:
```powershell
cd mobile
npm install
npx expo start --tunnel
```
Scan the QR code with Expo Go.

**3. ChatGPT plugin (optional).** With the backend still running, open two more windows:
```powershell
.\.venv\Scripts\python.exe -m uvicorn plugin.mcp_server:app --host 127.0.0.1 --port 8001
```
```powershell
cloudflared tunnel --url http://localhost:8001
```
In ChatGPT on the web, open **Plugins → Add → Create custom MCP server**. Paste the tunnel's `https://….trycloudflare.com` address with `/mcp` added to the end, choose **No authentication**, and save. Then type `@NavAble` in a chat. If you can't find the option, turn on Developer Mode under Settings → Apps → Advanced settings.

**4. Web dashboard (optional).** Open http://localhost:8000 while the backend runs.

**Run the tests**
```powershell
python -m pytest
```
```powershell
cd mobile; npm test
```

---

## Learn more

- **[Developer guide](docs/DEVELOPER.md):** repository layout, every API endpoint, the routing cost model, voice and GPS details, and where to make changes.
- **[Data sources](DATA_SOURCES.md):** where the map, slope and place data come from, their licenses, and their gaps.

*NavAble is a prototype, not an official UMD service. Routes are not certified accessible. Always check conditions on the ground. Map data © OpenStreetMap contributors (ODbL).*
