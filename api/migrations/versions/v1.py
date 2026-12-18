from alembic import op
from schema import m, roles

revision = "001"
down_revision = None


def upgrade():
    c = op.get_bind()
    m.create_all(c)
    op.bulk_insert(roles, [dict(id=1, name="citizen"), dict(id=2, name="authority")])
    if c.dialect.name == "postgresql":
        op.execute("CREATE EXTENSION IF NOT EXISTS postgis")
        for t in ["road_hazards", "road_signs", "emergency_broadcasts"]:
            op.execute(
                f"ALTER TABLE {t} ADD COLUMN position geography(Point,4326) GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint(lon,lat),4326)::geography) STORED"
            )
            op.execute(f"CREATE INDEX {t}_geo ON {t} USING gist(position)")
        for t, col, kind in [
            ("road_segments", "path", "LineString"),
            ("jurisdictions", "boundary", "MultiPolygon"),
        ]:
            op.execute(f"ALTER TABLE {t} ADD COLUMN {col} geometry({kind},4326)")
            op.execute(f"CREATE INDEX {t}_geom ON {t} USING gist({col})")


def downgrade():
    m.drop_all(op.get_bind())
