"""Database engine and session configuration."""

import logging
import os
import sqlite3
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.db.base import Base

logger = logging.getLogger(__name__)

DATABASE_URL = f"sqlite+pysqlite:///{settings.database_path}"

engine = create_engine(
    DATABASE_URL,
    echo=False,
    future=True,
    connect_args={"check_same_thread": False},
)

@event.listens_for(Engine, "connect")
def _configure_sqlite_connection(
    dbapi_connection: sqlite3.Connection, _connection_record: object
) -> None:
    """Per-connection SQLite setup: lock-wait timeout + FK enforcement.

    ``busy_timeout`` (set on EVERY connection, including the seeder's) makes a
    writer WAIT up to 5s for a held lock instead of failing immediately with
    ``SQLITE_BUSY: database is locked``. The engine uses
    ``check_same_thread=False``, so FastAPI's threadpool runs sync endpoints on
    multiple threads/connections concurrently; with the default timeout of 0,
    two overlapping writes (e.g. a read-state ack racing another write) throw an
    unhandled 500. This was firing intermittently — set a real timeout so writers
    queue instead.

    FK enforcement: SQLite ships with FK checks OFF, so ``ondelete="CASCADE"``
    declarations stay inert until ``PRAGMA foreign_keys=ON`` is set per
    connection. Without it, deleting a server leaves orphaned roles / members /
    categories / channels behind (and those orphans later collide with a new
    guild's inserts on the reused ``server_id``). The bulk seeder opts out via
    ``RL_DISABLE_FK_ENFORCEMENT`` because its data is FK-valid but inserted in
    flush order rather than dependency order.
    """

    cursor = dbapi_connection.cursor()
    # Always wait for locks rather than erroring out — applies to the seeder too.
    cursor.execute("PRAGMA busy_timeout=5000")
    if os.environ.get("RL_DISABLE_FK_ENFORCEMENT") != "1":
        cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def init_db() -> None:
    """Run Alembic migrations to ensure database is up to date."""

    from app import models  # noqa: F401  # Import for side-effects (registers models)

    # Skip migrations if we're running Alembic commands (prevent recursion)
    if os.environ.get("ALEMBIC_RUNNING"):
        return

    # Get the path to alembic.ini
    backend_root = Path(__file__).resolve().parents[2]
    alembic_ini_path = backend_root / "alembic.ini"

    if not alembic_ini_path.exists():
        logger.warning(
            f"alembic.ini not found at {alembic_ini_path}. "
            "Falling back to create_all() - migrations are not configured."
        )
        Base.metadata.create_all(bind=engine)
        return

    # Create Alembic config and run migrations
    alembic_cfg = Config(str(alembic_ini_path))
    try:
        # Set environment variable to prevent recursion
        os.environ["ALEMBIC_RUNNING"] = "1"
        # Upgrade to the latest migration (head)
        command.upgrade(alembic_cfg, "head")
        logger.info("Database migrations applied successfully")
    except Exception as e:
        logger.error(f"Failed to run migrations: {e}")
        raise
    finally:
        # Clean up environment variable
        os.environ.pop("ALEMBIC_RUNNING", None)
