import os, secrets
from dotenv import load_dotenv
from sqlalchemy import create_engine, event
from schema import *

load_dotenv()
demo = os.getenv("DEMO") == "1"
key = os.getenv("JWT_SECRET") or (secrets.token_hex(32) if demo else "")
url = os.getenv("DATABASE_URL", "sqlite:///road.db")
engine = create_engine(url, pool_pre_ping=True)
if engine.dialect.name == "sqlite":

    @event.listens_for(engine, "connect")
    def constraints(db, _):
        db.execute("PRAGMA foreign_keys=ON")


def one(c, q):
    row = c.execute(q).mappings().first()
    return dict(row) if row else None


def rows(c, q):
    return [dict(r) for r in c.execute(q).mappings()]


def add(c, t, **values):
    return c.execute(t.insert().values(**values)).inserted_primary_key[0]
