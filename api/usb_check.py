"""Run from api/ with one authorized Android phone and adb on PATH.

Requests originate on Android using its curl binary. No app UI automation.
Uses a temporary database, USB reverse mapping and synthetic photo on Android.
"""

from datetime import datetime, timezone, timedelta
import json, os, secrets, subprocess, sys, tempfile, time, socket
from pathlib import Path
import base64
from PIL import Image
from io import BytesIO


def adb(*args, data=None):
    return subprocess.run(
        ["adb", *args], input=data, stdout=subprocess.PIPE, check=True, timeout=25
    ).stdout


def check(port, password):
    total = 0

    def request(path, session=None, body=None, code=200, method=None, file=None):
        nonlocal total
        method = method or ("POST" if body is not None or file else "GET")
        headers = {}
        if session:
            headers["Authorization"] = "Bearer " + session["access"]
        if file:
            payload = file[1]
        else:
            payload = json.dumps(body).encode() if body is not None else b""
            headers["Content-Type"] = "application/json"
        # Pass credentials on stdin. Only the synthetic fixture is staged on Android.
        config = (
            'url = "http://127.0.0.1:'
            + str(port)
            + path
            + '"\nrequest = "'
            + method
            + '"\n'
        )
        config += "".join(
            'header = "' + k + ": " + v + '"\n' for k, v in headers.items()
        )
        if payload:
            if file:
                fixture_path = (
                    "/data/local/tmp/roadnexus-" + secrets.token_hex(8) + ".bin"
                )
                adb(
                    "shell",
                    "-T",
                    "umask 077; base64 -d > " + fixture_path,
                    data=base64.b64encode(payload),
                )
                try:
                    config += f'form = "file=@{fixture_path};filename={file[0]};type={file[2]}"\n'
                    raw = adb(
                        "shell",
                        "-T",
                        "curl -sS --max-time 12 -w '%{http_code}' -K -",
                        data=config.encode(),
                    )
                finally:
                    adb("shell", "rm", fixture_path)
            else:
                config += "data-binary = " + json.dumps(payload.decode()) + "\n"
                raw = adb(
                    "shell",
                    "-T",
                    "curl -sS --max-time 12 -w '%{http_code}' -K -",
                    data=config.encode(),
                )
        else:
            raw = adb(
                "shell",
                "-T",
                "curl -sS --max-time 12 -w '%{http_code}' -K -",
                data=config.encode(),
            )
        status = int(raw[-3:])
        assert status == code, (method, path, status, code)
        total += 1
        return json.loads(raw[:-3])

    def login(name):
        return request(
            "/login", body=dict(email=name + "@road.test", password=password)
        )

    request("/feed", code=401)
    a, r = login("officer"), login("rider")
    user = dict(email="second@road.test", password=password)
    request("/register", body=dict(**user, role=2), code=422)
    b = request("/register", body=user)
    assert b["role"] == "citizen" and a["role"] == "authority"
    request("/audit", r, code=403)
    old = dict(refresh=r["refresh"])
    r = request("/refresh", body=old)
    request("/refresh", body=old, code=401)
    print("Phase 1 passed", total, flush=True)
    body = dict(category="Speed breaker", lat=10.99, lon=76.96, road="Demo", severity=3)
    speed = request("/hazards", a, body)["id"]
    body.update(category="Pothole", lat=10.988)
    report = request("/hazards", r, body)["id"]
    assert report in request("/hazards", b, body)["duplicates"]
    path = f"/hazards/{report}"
    request(path, r, dict(status="Verified"), 403, "PATCH")
    request(f"/confirm/{report}", r, {}, 403)
    request(f"/confirm/{report}", b, {})
    request(f"/confirm/{report}", b, {}, 409)
    img = BytesIO()
    Image.new("RGB", (10, 10), "orange").save(img, "PNG")
    fixture = ("fixture.png", img.getvalue(), "image/png")
    request(f"/evidence/{report}", r, file=fixture)
    assert request(f"/evidence/{report}", a)
    request(f"/evidence/{report}", b, code=403)
    for state in ["Under Verification", "Verified"]:
        request(path, a, dict(status=state), method="PATCH")

    def active():
        return {h["id"] for h in request("/feed", r)["hazards"] if h["active"]}

    assert active() == {speed, report}
    print("Phase 2 passed", total, flush=True)
    request("/hazards", r, dict(body, lat=100), 422)
    request("/hazards", a, dict(body, direction=360), 422)
    request("/hazards", a, dict(body, expires="2020-01-01T00:00:00Z"), 422)
    print("Phase 3/4 input validation passed", total, flush=True)
    assert request("/classify", a, file=fixture)["manual"]
    now = datetime.now(timezone.utc)
    sign = dict(hid=speed, lat=10.9903, lon=76.96, inspection=now.date().isoformat())
    i = request("/signs", a, sign)
    request("/signs", a, sign, 409)
    request(f"/signs/{i}/photo", a, file=fixture)
    assert len(request("/signs", a)) == 1
    request("/signs", r, code=403)
    contact = request("/contacts", r, dict(name="Fixture", phone="+12025550123"))
    assert not request("/personal", b)["contacts"]
    request("/personal", a, code=403)
    request(f"/contacts/{contact}", r, method="DELETE")
    assert not request("/personal", r)["contacts"]
    broadcast = dict(
        category="Flooding",
        lat=11,
        lon=77,
        message="Demo only",
        severity=4,
        radius=500,
        starts=now.isoformat(),
        expires=(now + timedelta(hours=1)).isoformat(),
    )
    request("/broadcasts", r, broadcast, 403)
    request("/broadcasts", a, broadcast)
    assert len(request("/feed", r)["alerts"]) == 1
    print("Phase 5 passed", total, flush=True)
    request(
        "/rides",
        r,
        dict(
            km=0.3,
            seconds=25,
            simulation=True,
            warnings=["Speed breaker", "Pothole"],
            violations=0,
        ),
    )
    assert len(request("/personal", r)["rides"][0]["warnings"]) == 2
    for state in ["Repair Scheduled", "Resolved"]:
        request(path, a, dict(status=state), method="PATCH")
    assert active() == {speed}
    assert any(x["action"] == "Resolved" for x in request("/audit", a))
    for s in [a, b, r]:
        request("/logout", s, {})
        request("/me", s, code=401)
    print("Phase 6 passed. Android HTTP checks:", total, flush=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        password = secrets.token_hex(14)
        env = dict(
            os.environ,
            DEMO="1",
            DATABASE_URL="sqlite:///" + str(Path(tmp) / "usb.db"),
            JWT_SECRET=secrets.token_hex(32),
            DEMO_PASSWORD=password,
            VISION_URL="",
        )
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        for args in [["-m", "alembic", "upgrade", "head"], ["seed.py"]]:
            subprocess.run([sys.executable, *args], env=env, check=True)
        server = subprocess.Popen(
            [
                sys._base_executable,
                "-c",
                "import sys;sys.path.insert(0,sys.argv.pop(1));import uvicorn;uvicorn.main()",
                str(Path(sys.prefix) / "Lib" / "site-packages"),
                "main:app",
                "--port",
                str(port),
                "--log-level",
                "error",
            ],
            env=env,
        )
        try:
            for _ in range(60):
                try:
                    with socket.create_connection(("127.0.0.1", port), timeout=0.5):
                        break
                except OSError:
                    time.sleep(0.2)
            adb("reverse", "--no-rebind", f"tcp:{port}", f"tcp:{port}")
            try:
                check(port, password)
            finally:
                adb("reverse", "--remove", f"tcp:{port}")
        finally:
            server.terminate()
            server.wait()
