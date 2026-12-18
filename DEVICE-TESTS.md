# RoadNexus device test report

17 December 2026 • Motorola Edge 70 • Android 17 / API 37 • Expo Go 54.0.8 • USB debugging • local demo API with SQLite

## Results by phase

| Phase | Verified on the phone | Other checks and boundaries |
|---|---|---|
| 1. Identity | Native rider and officer login, invalid email, logout, session recovery on app remount, navigation and dark theme | Fresh temporary database tested registration, token rotation, role denial and logout. Department and district restrictions passed in pytest. |
| 2. Shared review | Rider submitted demo pothole #9. Officer API changed its status. Phone showed the active issue and subsequent removal. Officer interface displayed complaint history and a previous photo fixture. | Android HTTP multipart upload and permission checks used a synthetic PNG. Chrome exercised the actual file picker and review controls. |
| 3. Routing | Native map and heatmap rendered. Map tap set sign coordinates. The live OSRM demo query returned one 41.2 km, 45 minute route. One-time GPS access returned a fix. Weather refreshed with rounded coordinates. A stationary test away from the route withheld warnings. | Reported accuracy varied. Recorded fixes included ±22 m and ±23 m. Some fixes indicated 2–4 km/h during testing. No calibrated speed, heading or moving-road test. |
| 4. Warning and offline | Native direct simulation displayed speed breaker and pothole alerts. Android speech completion callbacks fired with English, Tamil and Hindi requested. After disconnecting only the API port, an app remount recovered the selected route from SQLite. A simulated speed breaker warning still displayed. Sync recovered when the port was restored. Repeated cache recovery after SQLite fix. | The phone retained internet and the Metro connection. Full airplane mode, process restart in a standalone build and pronunciation were not tested. |
| 5. Services | Added and removed an emergency contact fixture. GPS preview displayed the message and uncertainty. Registered demo sign #1 and confirmed its audit record. | No SMS composer or send action. Temporary API checked contact privacy, broadcast permissions, manual vision fallback, sign photo and ride history. CSV and XLSX imports tested on the laptop. No live AI model, camera or personal gallery access. |
| 6. Integration | Changed speed from 45 to 55 km/h, paused and resumed, observed warning removal after authority resolution, ended rides and viewed history. Verified a zero-distance GPS ride shows no score. | Chrome workflow repeated with two isolated sessions, including blocked feed, restored cache and recovery. The intentional network error in the smoke log is expected. |

## Checks and fixes

- 50 HTTP responses checked from the Android curl client using an isolated API, disposable credentials, SQLite and synthetic evidence. This count excludes manual UI checks.
- Six backend tests and seven client tests passed. TypeScript and both Expo bundle exports passed. Browser automation passed.
- Corrected Android status and navigation bar overlap, exposed selected hazard category, replaced the raw email validation pattern, handled stale network feedback and improved missing-fix and off-route states.
- A first cache write intermittently failed in Expo SQLite with NativeDatabase.execAsync and NullPointerException. Changed to a dedicated connection and synchronous schema initialization, with asynchronous record reads and writes. Subsequent saves and recovery succeeded. Recheck long-running sessions on a standalone build.

## Repeat the USB API checks

With exactly one authorized Android device that has curl and base64 installed, run from the repository root in PowerShell.

```powershell
$env:Path = "$env:LOCALAPPDATA\RoadNexusTools\platform-tools;$env:Path"
adb devices -l
Set-Location api
../.venv/Scripts/python usb_check.py
```

The script creates a separate local test server, temporary USB port mapping and temporary image fixture. The native app uses ports 8000 and 8081. To reconnect after unplugging, start the local servers as described in README, run `adb reverse tcp:8000 tcp:8000` and `adb reverse tcp:8081 tcp:8081`, then open `exp://127.0.0.1:8081` in the matching Expo Go version.

The shared demo database retains test history and the registered sign. Duplicate browser speed breakers were deactivated and test complaints resolved. No actual GPS coordinates appear in this report. No signed APK, PostGIS database, physical road trial, production integration or safety validation is covered.
