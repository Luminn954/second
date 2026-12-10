from __future__ import annotations

from sqlalchemy import inspect
from sqlalchemy.engine import Engine
from sqlalchemy.schema import CreateColumn

from app.db.base import Base
from app.db import models as _models  # noqa: F401 — register all mapped tables


def ensure_database_schema(engine: Engine) -> None:
    """Create missing tables and safely add nullable/defaulted model columns.

    Existing rows are never dropped or rewritten. A new required column without a
    server default needs an explicit backfill migration, so startup stops with a
    clear error instead of serving requests that would fail on every write.
    """
    Base.metadata.create_all(bind=engine, checkfirst=True)

    for table in Base.metadata.sorted_tables:
        inspector = inspect(engine)
        if not inspector.has_table(table.name):
            continue
        existing_columns = {column["name"] for column in inspector.get_columns(table.name)}

        for column in table.columns:
            if column.name in existing_columns:
                continue
            if column.primary_key or (not column.nullable and column.server_default is None):
                raise RuntimeError(
                    f"Database schema is missing required column {table.name}.{column.name}. "
                    "Add a backfill migration before starting the backend."
                )

            definition = str(CreateColumn(column).compile(dialect=engine.dialect))
            table_name = engine.dialect.identifier_preparer.format_table(table)
            with engine.begin() as connection:
                connection.exec_driver_sql(f"ALTER TABLE {table_name} ADD COLUMN {definition}")
            existing_columns.add(column.name)
