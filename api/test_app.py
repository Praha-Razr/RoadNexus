import os, tempfile, secrets

tmp = tempfile.TemporaryDirectory()
os.environ.update(
    DEMO="1",
    DATABASE_URL="sqlite:///" + tmp.name + "/test.db",
    JWT_SECRET=secrets.token_hex(32),
)
from alembic import command
from alembic.config import Config

command.upgrade(Config("alembic.ini"), "head")
from seed import *
from fastapi.testclient import TestClient

pw = secrets.token_hex(10)
seed(pw)
client = TestClient(app)


def auth(name):
    result = client.post(
        "/login", json=dict(email=name + "@road.test", password=pw)
    ).json()
    return {"Authorization": "Bearer " + result["access"]}


r = auth("rider")
a = auth("officer")


def test_auth():
    assert client.get("/audit").status_code == 401
    assert client.get("/audit", headers=r).status_code == 403
    assert client.get("/audit", headers=a).status_code == 200
    data = dict(email="new@road.test", password=pw)
    assert client.post("/register", json=dict(**data, role=2)).status_code == 422
    session = client.post("/register", json=data).json()
    assert session["role"] == "citizen"
    body = dict(refresh=session["refresh"])
    fresh = client.post("/refresh", json=body).json()
    assert client.post("/refresh", json=body).status_code == 401
    h = {"Authorization": "Bearer " + fresh["access"]}
    assert client.post("/logout", headers=h).status_code == 200
    assert client.get("/me", headers=h).status_code == 401


def teardown_module():
    engine.dispose()
    tmp.cleanup()


def hazard(**kw):
    return dict(
        dict(
            category="Pothole",
            lat=10.99,
            lon=76.96,
            road="NH 83",
            description="Test hole",
            severity=3,
        ),
        **kw,
    )


def post(h=r, **kw):
    response = client.post("/hazards", headers=h, json=hazard(**kw))
    assert response.status_code == 200, response.text
    return response.json()


def patch(i, status, h=a, **kw):
    return client.patch(f"/hazards/{i}", headers=h, json=dict(status=status, **kw))


def test_review():
    i = post()["id"]
    assert i in post()["duplicates"]
    assert patch(i, "Verified", r).status_code == 403
    assert patch(i, "Under Verification").is_success
    assert patch(i, "Verified").is_success
    assert patch(i, "Repair Scheduled").is_success
    assert patch(i, "Resolved", reason="Filled").is_success
    assert (
        next(
            x for x in client.get("/feed", headers=r).json()["hazards"] if x["id"] == i
        )["status"]
        == "Resolved"
    )
    with engine.begin() as c:
        c.execute(update(haz).where(haz.c.id == i).values(district=2))
    assert patch(i, "Resolved").status_code == 403
    assert post(a, category="Speed breaker")["id"] > 0


def test_signs():
    i = post(a)["id"]
    head = ["hid", "lat", "lon", "remarks", "inspection"]
    row = [i, 11, 77, "inspected", "2026-01-01"]

    def send(name, data, save=False):
        return client.post(
            "/signs/import?publish_rows=" + str(save),
            headers=a,
            files={"file": (name, data)},
        )

    data = ",".join(head) + "\n" + ",".join(map(str, row)) + "\n"
    assert send("a.csv", data + data.splitlines()[1]).json()["errors"]
    assert send("a.csv", "wrong").status_code == 422
    from openpyxl import Workbook

    book = Workbook()
    book.active.append(head)
    book.active.append(row)
    out = io.BytesIO()
    book.save(out)
    assert len(send("a.xlsx", out.getvalue()).json()["preview"]) == 1
    assert send("a.csv", data, True).json()["published"] == 1
    assert send("a.xlsx", out.getvalue()).json()["errors"]


def test_private_and_broadcast():
    body = dict(
        lat=11,
        lon=77,
        category="Flooding",
        message="Road closed",
        radius=500,
        severity=4,
        starts=now().isoformat(),
        expires=(now() + timedelta(hours=1)).isoformat(),
    )
    assert client.post("/broadcasts", json=body, headers=r).status_code == 403
    assert client.post("/broadcasts", json=body, headers=a).is_success
    assert client.get("/feed", headers=r).json()["alerts"]
    assert client.get("/personal", headers=a).status_code == 403
    assert client.post(
        "/rides",
        json=dict(km=1, seconds=120, simulation=True, warnings=["Test"], violations=1),
        headers=r,
    ).is_success
    assert client.get("/personal", headers=r).json()["rides"][0]["violations"] == 1


def test_dept_evidence_and_merge():
    original = post(a)["id"]
    child = post()["id"]
    assert (
        client.post(
            f"/evidence/{child}", headers=r, files={"file": ("x.jpg", b"fake")}
        ).status_code
        == 422
    )
    assert patch(child, "Duplicate", merged=original).status_code == 422
    assert patch(child, "Duplicate", merged=original, reason="Same location").is_success
    assert patch(original, "Verified", dept=2).is_success
    assert patch(original, "Resolved").status_code == 403
    assert original not in [
        h["id"] for h in client.get("/feed", headers=a).json()["hazards"]
    ]


def test_rejected_report_and_expiry():
    i = post()["id"]
    assert patch(i, "Rejected", reason="Invalid").is_success
    assert not next(
        x for x in client.get("/feed", headers=r).json()["hazards"] if x["id"] == i
    )["active"]
    assert (
        client.post(
            "/hazards", headers=a, json=hazard(expires="2021-01-01T00:00:00Z")
        ).status_code
        == 422
    )
