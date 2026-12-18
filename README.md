# RoadNexus
**Predict Risks. Connect Communities. Protect Lives.**

A software prototype for the IIT Madras Road Safety Hackathon 2027. One Expo application serves riders and road authorities through a shared FastAPI backend. The demo is isolated from real government systems. All records in DEMO=1, including the departments and calculated metrics, are demonstration data.

## Run on Windows

Use PowerShell 7, Python 3.14 with the Windows py launcher, Node 24 and npm. Run from the repository root. The local demo uses SQLite. Docker is optional for this path.

```powershell
./init.ps1
Get-Content .env | Select-String '^DEMO_PASSWORD='
Set-Location api
../.venv/Scripts/python -m uvicorn main:app --port 8000
```

In another terminal from the root run the following.

```powershell
Set-Location client
npm.cmd run web -- --port 8081
```

On subsequent runs skip initialization. Open [RoadNexus](http://localhost:8081) and [interactive API docs](http://localhost:8000/docs). Use separate tabs opened independently for each account. On mobile, use Profile to sign out. On desktop use Settings.

| Role | Demo email | Password |
|---|---|---|
| Citizen | rider@road.test | Local DEMO_PASSWORD |
| Authority | officer@road.test | Local DEMO_PASSWORD |

Initialization generates the password once and stores it in the ignored root .env file. The seed never overwrites an existing account. Do not share .env. Use isolated demo data only. A public signup always creates a citizen. The seed creates the Coimbatore State Highways officer and reference departments. The web workflow and manual demonstration create the actual examples. An empty database starts with zero hazards.

## Live presentation

1. In the command centre select Add hazard. Keep the demo speed breaker at 10.990000, 76.960000 on NH 83. Save. If already registered, reuse it.
2. As a stationary citizen select Report. Keep the demo pothole at 10.988000, 76.960000, enter a description and add a small JPEG or PNG. Save and note the ID.
3. In Citizen Reports open the ID, inspect evidence, choose Under Verification, reopen it and choose Verified. Use Sync if needed. Items are highlighted in the feed even before verification. Only active records generate ride warnings.
4. In Navigate select Load demo routes. Compare the illustrative direct and west alternatives. Choose direct, select the voice language and start simulation. The default 45 km/h approaches the first warning in a few seconds and the second around 20 seconds. Pause, resume or adjust speed. Keep the screen awake. Voice availability depends on the installed speech engine.
5. Pause at the pothole warning. As the officer reopen the issue, add a response and mark it Resolved. Sync on the rider screen. The pothole warning clears. End ride, then check Activity for the status and ride summary. Replay to verify exclusion. Multiple unresolved reports at the same point must be merged or resolved separately.
6. To register a physical sign link an existing verified hazard, select the sign position, check the category against the photograph and confirm. For imports use UTF-8 CSV or XLSX with these exact headers and a valid hazard ID. Review all rows before publishing.

```csv
hid,lat,lon,remarks,inspection
1,10.9905,76.9600,Demo sign,2026-12-01
```

## GPS and external services

- Choose Navigate and tap origin then destination, or type latitude and longitude. Use GPS to set the origin. Compare driving routes, select a route and start GPS ride. This is foreground route guidance. It does not provide turn-by-turn rerouting. The sample paths are approximate polylines for simulation only.
- MapLibre GL JS in the web frame or native WebView loads from unpkg and displays OpenStreetMap raster tiles with attribution. Network access is required for imagery. The OSRM driving endpoint receives both route endpoints. Open-Meteo receives a rounded position for current weather. Set EXPO_PUBLIC_ROUTER in client/.env.local to a compatible host, without a trailing slash. Public services can throttle or return one route. Use contracted or self-hosted services before wider deployment.
- Native route cache uses Expo SQLite, web uses localStorage. Only the selected route and nearby registered hazards and restrictions are saved. Signing out clears this cache. Offline alerts depend on a previous sync. Resolutions and new warnings cannot arrive while offline. An installed app can use the cache after restarting. A browser still needs the web application files. Map tiles, offline route calculation and queued report submission are excluded.
- A configured VISION_URL accepts multipart field file with a sanitized JPEG and bearer VISION_KEY. Return JSON with category matching the feed and confidence in [0,1]. Unavailable providers fall back to manual category confirmation. Sign category, direction and actual hazard coordinates are inherited from the linked hazard. The officer must choose the correct linked record.
- Profile stores private emergency contacts. Home → SOS gets a fresh GPS position for a preview. After choosing a contact, open the phone's SMS composer and send there. This app cannot confirm carrier delivery. A desktop may lack a handler. No emergency service integration is assumed.

## PostgreSQL, PostGIS and deployment

Generate the root .env via initialization or copy .env.example and supply long random URL-safe secrets. The demo Docker database is independent of the local SQLite file. Stop the local API before using the same port. Run `docker compose up --build` in the root and start Expo separately. Only the API is published to loopback. The database uses a persistent volume. Alembic creates tables, spatial columns, GiST indexes and roles. The demo seeds on startup. See [architecture](ARCHITECTURE.md) and [API](API.md).

Use a separate clean database for deployment. Disable DEMO, set exact HTTPS ORIGINS, use a deployment secret manager and restrict database privileges. Provision the extension and migrations with an administrative account, then use a restricted runtime account. Provision departments, jurisdictions with SRID 4326 MultiPolygon boundaries and default_dept, and assign vetted users role 2 plus a matching authority_profiles row through a trusted administrator. Missing production boundary configuration fails closed. The demo maps incoming reports to one department. Reassignment moves the record out of the old officer's scope.

Terminate TLS in a reverse proxy supporting WebSocket upgrades to /live and cap upload requests at 5 MB. Configure external rate limiting, backups and access logging with sensitive data redaction. In client set EXPO_PUBLIC_API_URL to the HTTPS origin and run `npx.cmd expo export --platform web`. Serve dist on an HTTPS static host with fallback to index.html. Never use EXPO_PUBLIC_ for secrets. Audit records have no API mutation routes. Restrict UPDATE and DELETE on audit_logs at the database layer before deployment. From api run `../.venv/Scripts/python retention.py --days 90` to count old sessions, rides, events and closed-case evidence by creation date. Review the window before adding --apply. Contacts can be removed by their owner.

## Android APK and device checks

From client, configure EXPO_PUBLIC_API_URL to an accessible HTTPS server. A phone's localhost points to the phone. Use `npx.cmd expo start` with a compatible SDK 54 client or create the installable preview APK with `npx.cmd eas-cli login`, `npx.cmd eas-cli init` and `npx.cmd eas-cli build --platform android --profile preview`. EAS requires your Expo account and signing setup. Install the resulting APK on the test phone. A JavaScript bundle export alone cannot be installed.

With a stationary tester check location permission rejection, weak GPS, camera permissions, invalid uploads, screen rotation and secure session restoration. Install English, Tamil and Hindi voices and replay the simulation in each language. With a second tester check foreground GPS on a controlled course. Verify heading, speed, inaccurate fix suppression, flight-mode cached alerts and reconnection. Use a consenting test contact to inspect the SMS preview and cancel before sending. Verify no delivery claim. Never operate the UI while moving.

## Tests

```powershell
Set-Location api
../.venv/Scripts/python -m pytest -q
Set-Location ../client
npm.cmd run check
npm.cmd test
npx.cmd expo install --check
npx.cmd expo export --platform android --platform web
# With both local servers running and Chrome installed
node smoke.mjs
# Writes demonstration records. Use an isolated demo database.
$env:RUN_WORKFLOW=1
node smoke.mjs
Remove-Item Env:RUN_WORKFLOW
```

The browser workflow uses a screenshot as a test image fixture. It checks the shared report lifecycle, both visual warnings, resolution and cached-route recovery. It cannot verify audible output. See [checklist](CHECKLIST.md) for verification boundaries.

## Prototype limitations

Warnings are explainable estimates with unvalidated thresholds. Available road records may be incomplete. Parallel roads, overlapping paths and sparse GPS can produce mismatches. No visibility, safe speed or absence of danger can be inferred. Route comparison is limited to returned alternatives. Weather is a point observation. Ride distances use route progress, including any skipped section. The score counts recorded exceedances near numeric restrictions only. No background tracking, automatic crash detection or hardware sensing is included.

Before public deployment replace the demo-wide feed and per-record history queries with paged spatial reads, add durable shared rate limiting, harden mobile and browser storage, validate geospatial matching and evaluate accessibility and safety on devices. The current dashboard reports scoped operations and district aggregates. It does not administer government identities or jurisdiction boundaries.

See the [Motorola Edge 70 test report](DEVICE-TESTS.md) for results, limitations and repeatable USB checks.
 
## Theme and problem

Theme 2, Protecting Two-Wheeler Riders and Pedestrians. A rider approaching a pothole may see it too late to slow down gradually. The proposed Coimbatore–Pollachi pilot connects officer verification to rider warnings and removes the warning after repair and sync.

## Solution and operation

A stationary citizen submits a location and optional evidence. An officer verifies or rejects it. FastAPI stores changes in a shared database and signals clients to refresh. The Expo client checks upcoming hazards against route progress and direction, adjusts lead time and speaks an alert. See [architecture](ARCHITECTURE.md) for thresholds and assumptions.

## Data and credits

The simulation paths, demo accounts and department records are illustrative. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), rendered with MapLibre GL JS. Live routes use OSRM and weather uses Open-Meteo. No trained model or field crash dataset is bundled. Expo and React Native provide the client, FastAPI and SQLAlchemy serve the API, and SQLite or PostgreSQL with PostGIS stores data. See client/package-lock.json and api/requirements.txt for dependency credits and versions.

## Results and limits

The Android HTTP harness checked 50 responses. Six backend tests and seven client tests passed. The 18 December browser rehearsal confirmed warning removal and recovery after a simulated outage. These tests measure application behaviour. Crash reduction is unmeasured. See [device report](DEVICE-TESTS.md) for conditions and limitations.

## Scarlet Heist

Sri Krishna College of Engineering and Technology, Coimbatore. Second-year B.Tech Information Technology.

| Member | Contribution |
|---|---|
| Prahadeesh Kalimuthu, team lead | Backend and security |
| Divakar S | Testing and reporting |
| Monashree S V | Frontend |
| Gopika A | UI and UX design |

## Demonstration and pitch

Open the [100-second demo](docs/RoadNexus-Demo.mp4), [nine-slide pitch](docs/RoadNexus-Pitch.pdf) and [idea submission](docs/RoadNexus-Idea.pdf) after extracting the submission ZIP. The recording shows a simulated ride and uses captions. Two labelled English warning examples use Microsoft Zira synthetic speech with the warning text from client/ranking.ts. They are added in editing and do not record Android audio. To reproduce the four simulated first-warning distances on slide 5, run `npx.cmd tsx lead-check.ts` from client after setup. The thresholds have no field validation. The source supports the full workflow in the walkthrough above.

