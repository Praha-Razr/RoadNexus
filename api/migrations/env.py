from alembic import context
from db import engine, m

with engine.begin() as c:
    context.configure(connection=c, target_metadata=m)
    with context.begin_transaction():
        context.run_migrations()
