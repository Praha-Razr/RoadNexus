"""Report retention candidates by default. Explicit --apply is needed for deletion."""

import argparse
from datetime import datetime, timedelta, timezone
from sqlalchemy import delete, select, func
from db import engine
from schema import rides, events, sessions, photos, haz


def run(days, apply=False):
    cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days)
    old = select(rides.c.id).where(rides.c.created < cutoff)
    closed = select(haz.c.id).where(
        haz.c.created < cutoff,
        haz.c.status.in_(["Resolved", "Rejected", "Duplicate", "Inactive"]),
    )
    with engine.begin() as c:
        for table, condition in [
            (events, events.c.ride.in_(old)),
            (rides, rides.c.created < cutoff),
            (photos, photos.c.hid.in_(closed)),
            (sessions, sessions.c.created < cutoff),
        ]:
            print(
                table.name,
                c.scalar(select(func.count()).select_from(table).where(condition)),
            )
            if apply:
                c.execute(delete(table).where(condition))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--days", type=int, default=90)
    p.add_argument("--apply", action="store_true")
    args = p.parse_args()
    if args.days < 7:
        p.error("Use a window of at least seven days")
    run(args.days, args.apply)
