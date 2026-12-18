import time, jwt
from datetime import datetime, timedelta, timezone
from fastapi import FastAPI, Depends, HTTPException, Request, Header
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, delete, update
from sqlalchemy.exc import IntegrityError
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from pydantic import BaseModel, Field, ConfigDict
from db import *

if len(key) < 32:
    raise RuntimeError("Set JWT_SECRET with at least 32 random characters")
app = FastAPI(title="RoadNexus")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv(
        "ORIGINS", "http://localhost:8081,http://localhost:8082"
    ).split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)
ph = PasswordHasher()


def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def require(ok, msg="Forbidden", code=403):
    if not ok:
        raise HTTPException(code, msg)


def connection():
    try:
        with engine.begin() as c:
            yield c
    except IntegrityError:
        raise HTTPException(409, "Already exists or invalid reference")


DB = Depends(connection)
hits = {}


def limit(request: Request):
    k = (request.client.host, request.url.path, int(time.time() / 60))
    hits[k] = hits.get(k, 0) + 1
    require(hits[k] <= 30, "Please retry in one minute", 429)
    if len(hits) > 5000:
        for old in list(hits):
            if old[2] < k[2]:
                hits.pop(old, None)


class Input(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, allow_inf_nan=False
    )


class Login(Input):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$", max_length=160)
    password: str = Field(min_length=10, max_length=128)


class Refresh(Input):
    refresh: str


def tokens(c, uid, sid=None):
    nonce = secrets.token_hex(20)
    if sid:
        c.execute(update(sessions).where(sessions.c.id == sid).values(nonce=nonce))
    else:
        sid = add(c, sessions, uid=uid, nonce=nonce)

    def token(kind, ttl):
        return jwt.encode(
            dict(sid=sid, kind=kind, nonce=nonce, exp=int(time.time()) + ttl),
            key,
            algorithm="HS256",
        )

    return dict(
        access=token("access", 900),
        refresh=token("refresh", 604800),
        role=c.scalar(select(roles.c.name).join(users).where(users.c.id == uid)),
        demo=demo,
    )


@app.post("/register", dependencies=[Depends(limit)])
def register(body: Login, c=DB):
    return tokens(
        c,
        add(
            c, users, email=body.email.lower(), password=ph.hash(body.password), role=1
        ),
    )


@app.post("/login", dependencies=[Depends(limit)])
def login(body: Login, c=DB):
    u = one(c, select(users).where(users.c.email == body.email.lower()))
    try:
        require(
            u and ph.verify(u["password"], body.password), "Invalid credentials", 401
        )
    except VerifyMismatchError:
        raise HTTPException(401, "Invalid credentials")
    return tokens(c, u["id"])


def authenticate(c, token, kind="access"):
    try:
        t = jwt.decode(token, key, algorithms=["HS256"])
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Session expired")
    q = (
        select(
            sessions.c.id.label("sid"),
            sessions.c.uid,
            users.c.role,
            profiles.c.dept,
            profiles.c.district,
        )
        .select_from(
            sessions.join(users).outerjoin(profiles, profiles.c.uid == users.c.id)
        )
        .where(sessions.c.id == t["sid"], sessions.c.nonce == t["nonce"])
    )
    u = one(c, q.with_for_update(of=sessions) if kind == "refresh" else q)
    require(u and t["kind"] == kind, "Session expired", 401)
    return u


def current(authorization: str = Header(""), c=DB):
    return authenticate(c, authorization.removeprefix("Bearer "))


def official(u=Depends(current)):
    require(u["role"] == 2 and u["dept"] and u["district"])
    return u


def citizen(u=Depends(current)):
    require(u["role"] == 1)
    return u


AUTH = Depends(official)
USER = Depends(current)
RIDER = Depends(citizen)


@app.post("/refresh", dependencies=[Depends(limit)])
def refresh(body: Refresh, c=DB):
    u = authenticate(c, body.refresh, "refresh")
    return tokens(c, u["uid"], u["sid"])


@app.post("/logout")
def logout(u=USER, c=DB):
    c.execute(delete(sessions).where(sessions.c.id == u["sid"]))


@app.get("/me")
def me(u=USER):
    return u


@app.get("/audit")
def logs(u=AUTH, c=DB):
    return rows(
        c,
        select(audit)
        .where(audit.c.dept == u["dept"], audit.c.district == u["district"])
        .order_by(audit.c.id.desc())
        .limit(100),
    )


from fastapi import WebSocket, UploadFile, Response
from sqlalchemy import text, and_, or_
import math, io, asyncio, base64
from PIL import Image, ImageOps

CATEGORIES = "Speed breaker|Rumble strips|Sharp curve|Hairpin bend|Blind turn|Pothole|Damaged road|Dangerous intersection|Narrow bridge|School zone|Village zone|Town zone|Railway crossing|Animal crossing|Accident-prone zone|Construction|Closure|Congestion|Waterlogging|Slippery surface|Speed restriction".split(
    "|"
)
ACTIVE = ["Verified", "Repair Scheduled"]
FLOW = {
    "Reported": ["Under Verification"],
    "Under Verification": ["Verified"],
    "Verified": ["Repair Scheduled", "Resolved", "Inactive"],
    "Repair Scheduled": ["Resolved", "Inactive"],
}


class Point(Input):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class Hazard(Point):
    category: str
    description: str = Field(default="", max_length=800)
    road: str = Field(min_length=1, max_length=120)
    severity: int = Field(ge=1, le=4)
    direction: float | None = Field(None, ge=0, lt=360)
    expires: datetime | None = None


class Edit(Input):
    status: str
    reason: str = Field("", max_length=500)
    dept: int | None = None
    merged: int | None = None
    details: Hazard | None = None


def scoped(t, u):
    return and_(t.c.dept == u["dept"], t.c.district == u["district"])


def get_issue(c, i, u):
    x = one(c, select(haz).where(haz.c.id == i).with_for_update())
    require(
        x
        and (u["role"] == 1 or (x["dept"], x["district"]) == (u["dept"], u["district"]))
    )
    return x


def record(c, u, x, action, detail):
    add(
        c,
        audit,
        uid=u["uid"],
        dept=x["dept"],
        district=x["district"],
        action=action,
        detail=str(detail),
    )


def nearby(c, p, radius, category=None, path=None):
    q = select(haz.c.id).where(
        haz.c.status.in_(list(FLOW)), or_(haz.c.expires == None, haz.c.expires > now())
    )
    if category:
        q = q.where(haz.c.category == category)
    if c.dialect.name == "postgresql":
        geo = (
            "ST_GeomFromText(:path,4326)"
            if path
            else "ST_SetSRID(ST_MakePoint(:lon,:lat),4326)"
        )
        return list(
            c.scalars(
                q.where(text(f"ST_DWithin(position, CAST({geo} AS geography), :r)")),
                dict(lat=p.lat, lon=p.lon, r=radius, path=path),
            )
        )
    return [
        x.id
        for x in c.execute(q.add_columns(haz.c.lat, haz.c.lon))
        if math.hypot(x.lat - p.lat, (x.lon - p.lon) * math.cos(math.radians(p.lat)))
        * 111195
        <= radius
    ]


def inside(c, p, district):
    if demo:
        return
    require(
        c.dialect.name == "postgresql"
        and c.scalar(
            text(
                "SELECT ST_Covers(boundary, ST_SetSRID(ST_MakePoint(:lon,:lat),4326)) FROM jurisdictions WHERE id=:district"
            ),
            dict(lon=p.lon, lat=p.lat, district=district),
        ),
        "Outside assigned jurisdiction",
    )


def clean(b):
    require(b.category in CATEGORIES, "Unknown category", 422)
    if b.expires:
        if b.expires.tzinfo:
            b.expires = b.expires.astimezone(timezone.utc).replace(tzinfo=None)
        require(b.expires > now(), "Expiry must be in the future", 422)
    return b.model_dump()


@app.post("/hazards", dependencies=[Depends(limit)])
def create(body: Hazard, c=DB, u=USER):
    citizen_report = u["role"] == 1
    dept, district = u["dept"], u["district"]
    if citizen_report:
        if demo:
            dept, district = 1, 1
        elif c.dialect.name == "postgresql":
            assignment = c.execute(
                text(
                    "SELECT id, default_dept FROM jurisdictions WHERE ST_Covers(boundary, ST_SetSRID(ST_MakePoint(:lon,:lat),4326)) LIMIT 1"
                ),
                body.model_dump(),
            ).first()
            if assignment:
                district, dept = assignment
    require(dept and district, "No configured jurisdiction for this location", 422)
    inside(c, body, district)
    duplicates = nearby(c, body, 50, body.category)
    status = "Reported" if citizen_report else "Verified"
    x = dict(
        **clean(body),
        source="Citizen" if citizen_report else "Authority",
        dept=dept,
        district=district,
        status=status,
        confidence=0.35 if citizen_report else 1,
        verified=None if citizen_report else now(),
    )
    i = add(c, haz, **x)
    if citizen_report:
        add(c, reports, hid=i, uid=u["uid"])
    add(c, history, hid=i, status=status, uid=u["uid"])
    record(c, u, x, "Created", i)
    return dict(id=i, duplicates=duplicates)


@app.patch("/hazards/{i}")
def edit(i: int, body: Edit, c=DB, u=AUTH):
    x = get_issue(c, i, u)
    status = body.status
    allowed = FLOW.get(x["status"], [])
    if x["status"] in ["Reported", "Under Verification"]:
        allowed = allowed + ["Rejected", "Duplicate"]
    require(status == x["status"] or status in allowed, "Invalid transition", 409)
    require(
        status not in ["Rejected", "Duplicate"] or body.reason, "Reason required", 422
    )
    if body.details:
        inside(c, body.details, u["district"])
    values = clean(body.details) if body.details else {}
    if status == "Duplicate":
        require(
            body.merged
            and body.merged != i
            and get_issue(c, body.merged, u)["status"] in FLOW,
            "Select active original",
            422,
        )
        values["merged"] = body.merged
    if status == "Verified" and status != x["status"]:
        values.update(verified=now(), confidence=0.95)
    if body.dept or status == "Repair Scheduled":
        values["dept"] = body.dept or x["dept"]
        add(
            c,
            jobs,
            hid=i,
            uid=u["uid"],
            district=x["district"],
            dept=values["dept"],
            remarks=body.reason,
        )
    c.execute(update(haz).where(haz.c.id == i).values(status=status, **values))
    add(c, history, hid=i, status=status, reason=body.reason, uid=u["uid"])
    record(c, u, x, status, (i, values, body.reason))
    return {"id": i}


@app.post("/confirm/{i}")
def confirm(i: int, c=DB, u=RIDER):
    x = get_issue(c, i, u)
    require(
        x["status"] in ["Reported", "Under Verification"]
        and not c.scalar(
            select(reports.c.id).where(reports.c.hid == i, reports.c.uid == u["uid"])
        )
    )
    add(c, votes, hid=i, uid=u["uid"])
    c.execute(
        update(haz)
        .where(haz.c.id == i)
        .values(confidence=min(0.85, x["confidence"] + 0.1))
    )
    record(c, u, x, "Confirmed", i)


def jpeg(file):
    raw = file.file.read(4000001)
    require(len(raw) <= 4000000, "Maximum 4 MB", 413)
    try:
        im = Image.open(io.BytesIO(raw))
        require(
            im.format in ["JPEG", "PNG", "WEBP"] and im.width * im.height <= 16000000,
            "Unsupported image",
            422,
        )
        im.thumbnail((1280, 1280))
        out = io.BytesIO()
        ImageOps.exif_transpose(im).convert("RGB").save(out, "JPEG", quality=82)
        return out.getvalue()
    except Exception:
        raise HTTPException(422, "Choose a valid JPEG, PNG or WebP up to 16 MP")


@app.post("/evidence/{i}", dependencies=[Depends(limit)])
def evidence(i: int, file: UploadFile, c=DB, u=RIDER):
    x = get_issue(c, i, u)
    require(
        x["status"] == "Reported"
        and c.scalar(
            select(reports.c.id).where(reports.c.hid == i, reports.c.uid == u["uid"])
        )
    )
    add(c, photos, hid=i, data=jpeg(file))
    record(c, u, x, "Evidence", i)


@app.get("/evidence/{i}")
def photo(i: int, c=DB, u=AUTH):
    get_issue(c, i, u)
    return base64.b64encode(
        c.scalar(select(photos.c.data).where(photos.c.hid == i)) or b""
    ).decode()


@app.get("/feed")
def feed(c=DB, u=USER):
    official = u["role"] == 2
    q = select(haz).order_by(haz.c.id.desc())
    mine = set(c.scalars(select(reports.c.hid).where(reports.c.uid == u["uid"])))
    if official:
        q = q.where(scoped(haz, u))
    else:
        q = q.where(or_(haz.c.id.in_(mine), haz.c.status.in_(list(FLOW))))
    items = rows(c, q)
    evidence_ids = set(c.scalars(select(photos.c.hid)))
    for x in items:
        x["mine"] = x["id"] in mine
        x["photo"] = x["id"] in evidence_ids
        x["history"] = (
            rows(
                c,
                select(history.c.status, history.c.reason, history.c.created)
                .where(history.c.hid == x["id"])
                .order_by(history.c.id.desc()),
            )
            if official or x["mine"]
            else []
        )
        x["active"] = x["status"] in ACTIVE and (
            not x["expires"] or x["expires"] > now()
        )
    performance = []
    if official:
        performance = rows(
            c,
            select(
                haz.c.dept,
                func.count().label("count"),
                func.count().filter(haz.c.status == "Resolved").label("resolved"),
            )
            .where(haz.c.district == u["district"], haz.c.source == "Citizen")
            .group_by(haz.c.dept),
        )
    return dict(
        performance=performance,
        hazards=items,
        categories=CATEGORIES,
        departments=rows(c, select(departments)),
        alerts=rows(
            c, select(alerts).where(alerts.c.starts <= now(), alerts.c.expires > now())
        ),
        district=c.scalar(
            select(districts.c.name).where(districts.c.id == u["district"])
        ),
    )


@app.websocket("/live")
async def live(ws: WebSocket):
    await ws.accept()
    try:
        token = await asyncio.wait_for(ws.receive_text(), 8)
        last = None
        while True:
            with engine.connect() as c:
                authenticate(c, token)
                n = c.scalar(select(func.max(audit.c.id)))
            if n != last:
                await ws.send_text("reload")
            last = n
            await asyncio.wait_for(ws.receive_text(), 40)
    except Exception:
        try:
            await ws.close()
        except Exception:
            pass


import csv, zipfile, httpx
from openpyxl import load_workbook
from pydantic import ValidationError
from datetime import date


class Sign(Point):
    hid: int = Field(gt=0)
    remarks: str = Field("", max_length=500)
    inspection: date


def check_sign(c, u, b):
    inside(c, b, u["district"])
    h = get_issue(c, b.hid, u)
    require(h["status"] in ACTIVE, "Select a verified hazard", 422)
    require(b.inspection <= date.today(), "Inspection is in the future", 422)
    require(
        not c.scalar(
            select(signs.c.id).where(
                signs.c.hid == b.hid,
                func.abs(signs.c.lat - b.lat) < 0.00005,
                func.abs(signs.c.lon - b.lon) < 0.00005,
            )
        ),
        "Duplicate sign",
        409,
    )
    return h


def publish(c, u, b, photo=None):
    h = check_sign(c, u, b)
    if not h["segment"]:
        segment = add(c, segments, name=h["road"], district=h["district"])
        c.execute(update(haz).where(haz.c.id == b.hid).values(segment=segment))
    i = add(c, signs, **b.model_dump(mode="json"), photo=photo)
    record(c, u, h, "Sign registered", i)
    return i


@app.get("/signs")
def registry(c=DB, u=AUTH):
    return rows(
        c,
        select(
            signs.c.id,
            signs.c.hid,
            signs.c.lat,
            signs.c.lon,
            signs.c.inspection,
            signs.c.remarks,
            haz.c.category,
            haz.c.road,
            haz.c.direction,
            haz.c.lat.label("hazard_lat"),
            haz.c.lon.label("hazard_lon"),
        )
        .join(haz)
        .where(scoped(haz, u)),
    )


@app.post("/signs")
def manual(body: Sign, c=DB, u=AUTH):
    return publish(c, u, body)


@app.post("/signs/{i:int}/photo")
def attach(i: int, file: UploadFile, c=DB, u=AUTH):
    x = one(c, select(haz).join(signs).where(signs.c.id == i, scoped(haz, u)))
    require(x)
    c.execute(update(signs).where(signs.c.id == i).values(photo=jpeg(file)))
    record(c, u, x, "Sign photo", i)


@app.post("/classify", dependencies=[Depends(limit)])
def classify(file: UploadFile, u=AUTH):
    data = jpeg(file)
    url = os.getenv("VISION_URL")
    if url:
        try:
            result = (
                httpx.post(
                    url,
                    headers={"Authorization": "Bearer " + os.getenv("VISION_KEY", "")},
                    files={"file": ("sign.jpg", data, "image/jpeg")},
                    timeout=8,
                )
                .raise_for_status()
                .json()
            )
            if (
                result["category"] in CATEGORIES
                and 0 <= float(result["confidence"]) <= 1
            ):
                return dict(
                    category=result["category"], confidence=float(result["confidence"])
                )
        except Exception:
            pass
    return {"manual": True}


@app.post("/signs/import", dependencies=[Depends(limit)])
def bulk(file: UploadFile, publish_rows: bool = False, c=DB, u=AUTH):
    data = file.file.read(2000001)
    require(len(data) <= 2000000, "Maximum 2 MB", 413)
    try:
        if file.filename.lower().endswith(".xlsx"):
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                if sum(e.file_size for e in z.infolist()) > 10000000:
                    raise ValueError()
            sheet = load_workbook(io.BytesIO(data), read_only=True).active
            records = sheet.iter_rows(values_only=True, max_row=502, max_col=6)
        else:
            records = csv.reader(io.StringIO(data.decode("utf-8-sig")))
        keys = [str(k).strip() for k in next(records) if k != None]
        if (
            set(keys) != {"hid", "lat", "lon", "remarks", "inspection"}
            or len(keys) != 5
        ):
            raise ValueError()
        errors = []
        valid = []
        seen = set()
        for n, row in enumerate(records, 2):
            if not any(row):
                continue
            if n > 501:
                raise ValueError()
            try:
                if any(row[5:]) or len(row) < 5:
                    raise ValueError("Expected five columns")
                item = Sign.model_validate(
                    dict(zip(keys, ["" if x is None else x for x in row]))
                )
                check_sign(c, u, item)
                k = (item.hid, round(item.lat, 5), round(item.lon, 5))
                if k in seen:
                    raise ValueError("Duplicate row")
                seen.add(k)
                valid.append(item)
            except ValidationError as e:
                errors.append(f"Row {n} {e.errors()[0]['loc']} {e.errors()[0]['msg']}")
            except HTTPException as e:
                errors.append(f"Row {n} {e.detail}")
            except ValueError as e:
                errors.append(f"Row {n} {e}")
    except Exception:
        raise HTTPException(
            422, "Use CSV or XLSX, up to 500 rows with hid,lat,lon,remarks,inspection"
        )
    if publish_rows and not errors:
        for item in valid:
            publish(c, u, item)
    return dict(
        preview=valid,
        errors=errors,
        published=len(valid) if publish_rows and not errors else 0,
    )


class Broadcast(Point):
    category: str = Field(min_length=2, max_length=80)
    message: str = Field(min_length=3, max_length=500)
    severity: int = Field(ge=1, le=4)
    radius: float = Field(gt=0, le=50000)
    starts: datetime
    expires: datetime


@app.post("/broadcasts")
def broadcast(body: Broadcast, u=AUTH, c=DB):
    inside(c, body, u["district"])
    d = body.model_dump()
    for k in ["starts", "expires"]:
        if d[k].tzinfo:
            d[k] = d[k].astimezone(timezone.utc).replace(tzinfo=None)
    require(d["expires"] > max(now(), d["starts"]), "Check UTC dates", 422)
    i = add(c, alerts, dept=u["dept"], district=u["district"], **d)
    record(c, u, u, "Broadcast published", i)
    return i


class Contact(Input):
    name: str = Field(min_length=1, max_length=80)
    phone: str = Field(pattern=r"^\+?[0-9]{7,15}$")


@app.post("/contacts")
def contact(body: Contact, c=DB, u=RIDER):
    return add(c, contacts, uid=u["uid"], **body.model_dump())


@app.delete("/contacts/{i}")
def remove(i: int, c=DB, u=RIDER):
    c.execute(delete(contacts).where(contacts.c.id == i, contacts.c.uid == u["uid"]))


class Ride(Input):
    km: float = Field(ge=0, le=5000)
    seconds: int = Field(ge=0, le=604800)
    simulation: bool
    warnings: list[str] = Field(max_length=1000)
    violations: int = Field(ge=0, le=10000)


@app.post("/rides")
def ride(body: Ride, c=DB, u=RIDER):
    require(demo or not body.simulation)
    i = add(
        c,
        rides,
        uid=u["uid"],
        simulation=int(body.simulation),
        km=body.km,
        seconds=body.seconds,
    )
    for label in body.warnings:
        add(c, events, ride=i, kind="Warning", detail=label[:80])
    add(c, events, ride=i, kind="Violations", detail=str(body.violations))
    return i


@app.get("/personal")
def private(c=DB, u=RIDER):
    trips = rows(
        c, select(rides).where(rides.c.uid == u["uid"]).order_by(rides.c.id.desc())
    )
    for t in trips:
        t["warnings"] = list(
            c.scalars(
                select(events.c.detail).where(
                    events.c.ride == t["id"], events.c.kind == "Warning"
                )
            )
        )
        t["violations"] = int(
            c.scalar(
                select(events.c.detail).where(
                    events.c.ride == t["id"], events.c.kind == "Violations"
                )
            )
            or 0
        )
    return dict(
        contacts=rows(c, select(contacts).where(contacts.c.uid == u["uid"])),
        rides=trips,
    )


class Corridor(Input):
    points: list[Point] = Field(min_length=2, max_length=5000)


@app.post("/corridor")
def corridor(body: Corridor, c=DB, u=RIDER):
    if c.dialect.name != "postgresql":
        raise HTTPException(501, "Use on-device route matching in local mode")
    path = "LINESTRING(" + ",".join(f"{p.lon} {p.lat}" for p in body.points) + ")"
    return nearby(c, body.points[0], 30, path=path)
