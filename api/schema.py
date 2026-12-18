from sqlalchemy import (
    Table,
    Column,
    MetaData,
    Integer,
    String,
    Float,
    ForeignKey,
    UniqueConstraint,
    DateTime,
    LargeBinary,
    func,
    CheckConstraint,
)

m = MetaData()


def table(name, *cols):
    return Table(name, m, Column("id", Integer, primary_key=True), *cols)


def s(name, default=""):
    return Column(name, String, nullable=False, default=default)


def fk(name, target, optional=False):
    return Column(name, Integer, ForeignKey(target + ".id"), nullable=optional)


def f(name):
    return Column(name, Float, nullable=False)


def stamp(name="created"):
    return Column(name, DateTime, server_default=func.now(), nullable=False)


def point():
    return (
        f("lat"),
        f("lon"),
        CheckConstraint("lat between -90 and 90 and lon between -180 and 180"),
    )


def scope():
    return fk("dept", "departments"), fk("district", "jurisdictions")


roles = table("roles", s("name"), UniqueConstraint("name"))
users = table(
    "users",
    s("email"),
    s("password"),
    fk("role", "roles"),
    UniqueConstraint("email"),
    stamp(),
)


def owner():
    return fk("uid", "users")


sessions = table("sessions", owner(), s("nonce"), stamp())
departments = table("departments", s("name"))
districts = table("jurisdictions", s("name"), fk("default_dept", "departments", True))
profiles = table("authority_profiles", owner(), *scope(), UniqueConstraint("uid"))
segments = table("road_segments", s("name"), fk("district", "jurisdictions"))
haz = table(
    "road_hazards",
    s("category"),
    s("description"),
    *point(),
    s("road"),
    fk("segment", "road_segments", True),
    Column("direction", Float),
    Column("severity", Integer),
    CheckConstraint("severity between 1 and 4"),
    s("status"),
    s("source"),
    f("confidence"),
    *scope(),
    stamp(),
    Column("verified", DateTime),
    Column("expires", DateTime),
    fk("merged", "road_hazards", True),
)


def issue():
    return fk("hid", "road_hazards")


reports = table("hazard_reports", issue(), owner(), UniqueConstraint("hid"), stamp())
votes = table("hazard_confirmations", issue(), owner(), UniqueConstraint("uid", "hid"))
photos = table(
    "hazard_evidence", issue(), Column("data", LargeBinary), UniqueConstraint("hid")
)
history = table(
    "complaint_status_history", issue(), s("status"), s("reason"), owner(), stamp()
)
jobs = table(
    "maintenance_assignments", issue(), *scope(), owner(), s("remarks"), stamp()
)
signs = table(
    "road_signs",
    issue(),
    *point(),
    s("remarks"),
    s("inspection"),
    Column("photo", LargeBinary),
    stamp(),
)
alerts = table(
    "emergency_broadcasts",
    *point(),
    *scope(),
    s("category"),
    s("message"),
    f("radius"),
    Column("severity", Integer),
    Column("starts", DateTime),
    Column("expires", DateTime),
    stamp(),
)
contacts = table("emergency_contacts", owner(), s("name"), s("phone"))
rides = table(
    "ride_sessions",
    owner(),
    f("km"),
    Column("seconds", Integer),
    Column("simulation", Integer),
    stamp(),
)
events = table(
    "ride_events", fk("ride", "ride_sessions"), s("kind"), s("detail"), stamp()
)
prefs = table("user_preferences", owner(), s("language"), UniqueConstraint("uid"))
audit = table("audit_logs", owner(), *scope(), s("action"), s("detail"), stamp())
