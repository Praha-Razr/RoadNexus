# RoadNexus HTTP contracts

FastAPI exposes /openapi.json and /docs. Send JSON unless a file is specified. Use Authorization Bearer with the access token. Date inputs accept ISO 8601, naive times mean UTC. Coordinates use decimal degrees and direction is clockwise from north.

| Endpoint | Access | Request and result |
|---|---|---|
| POST /register, /login | Public | email and password of 10–128 characters → access, refresh, role, demo |
| POST /refresh | Refresh | refresh → rotated pair. Previous pair is invalidated |
| GET /me, POST /logout | Session | Identity and scope, or revoke the session |
| GET /feed | Session | Hazards with active state, history where permitted, categories, departments, alerts and aggregate performance |
| POST /hazards | Session | category, lat, lon, road, severity 1–4, optional direction, description, expires → id and nearby matching IDs. Citizen creates Reported. Officer creates Verified |
| PATCH /hazards/{id} | Scoped authority | status, optional full details, dept, reason and merged original ID. Duplicate and Rejected require reason |
| POST /confirm/{id} | Other citizen | One confirmation for a pending report |
| POST /evidence/{id}, GET /evidence/{id} | Reporter, scoped authority | Multipart file on new report, or sanitized JPEG as a JSON base64 string |
| POST /corridor | Citizen with PostGIS | points array of lat and lon → nearby candidate IDs for local filtering |
| GET /audit | Scoped authority | Latest 100 actions including responsible user and time |
| GET and POST /signs | Scoped authority | List registry or register hid, lat, lon, inspection date and optional remarks |
| POST /signs/{id}/photo, /classify | Scoped authority | Multipart file → attach JPEG or suggest category with confidence or manual flag |
| POST /signs/import | Scoped authority | Multipart file, optional publish_rows=true. Preview, errors, published count. Up to 500 rows, 2 MB |
| POST /broadcasts | Scoped authority | category, message, lat, lon, radius metres, severity, starts, expires |
| GET /personal | Citizen | Own ride summaries and contacts |
| POST /contacts, DELETE /contacts/{id} | Citizen | name and phone or delete own contact |
| POST /rides | Citizen | km, seconds, simulation, warnings list, violations count. No GPS trace |
| WS /live | Session | Send raw access JWT as first frame. Heartbeat frames check for changes. On reload fetch fresh data |

Access lasts 15 minutes, refresh seven days per rotation. The API uses Argon2 and a per-process sensitive endpoint throttle. Errors carry detail with HTTP 401 for expired sessions, 403 for authorization, 409 for conflicts, 413 for oversized files, 422 for invalid fields and 429 for throttling. Photo limits are 4 MB and 16 megapixels. Imported sign coordinates refer to physical signs. The hazard ID supplies actual coordinates, direction, road and category.

Reported → Under Verification → Verified → Repair Scheduled → Resolved. Officials can resolve verified issues directly or deactivate them as Inactive. Duplicate links the original and removes the duplicate from warnings. The citizen can read response history.
