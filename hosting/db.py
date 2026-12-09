"""Hosting module: separate SQLite database so the bot panel never touches the shop.

The database lives next to the shop database (``data/hosting/hosting.db``) and
uploads live in ``data/hosting/bots/<bot id>/files``.
"""

import os
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from db import DATA_DIR

HOST_DIR = Path(os.environ.get("HOSTING_DATA_DIR", DATA_DIR / "hosting"))
BOTS_DIR = HOST_DIR / "bots"
DB_PATH = HOST_DIR / "hosting.db"

HOST_DIR.mkdir(parents=True, exist_ok=True)
BOTS_DIR.mkdir(parents=True, exist_ok=True)

SCHEMA = """
CREATE TABLE IF NOT EXISTS bots (
    id                TEXT PRIMARY KEY,
    user_id           INTEGER NOT NULL,
    owner_name        TEXT NOT NULL DEFAULT '',
    name              TEXT NOT NULL,
    type              TEXT NOT NULL DEFAULT 'telegram',
    description       TEXT NOT NULL DEFAULT '',
    contact           TEXT NOT NULL DEFAULT '',
    runtime           TEXT NOT NULL DEFAULT 'python',
    entry             TEXT,
    status            TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'approved', 'rejected')),
    reason            TEXT NOT NULL DEFAULT '',
    runtime_state     TEXT NOT NULL DEFAULT 'not_installed',
    runtime_message   TEXT NOT NULL DEFAULT 'Waiting for admin review',
    requirements      TEXT NOT NULL DEFAULT '',
    env_text          TEXT NOT NULL DEFAULT '',
    scan_json         TEXT NOT NULL DEFAULT '{}',
    size_bytes        INTEGER NOT NULL DEFAULT 0,
    created_at        TEXT NOT NULL DEFAULT (datetime('now')),
    resolved_at       TEXT,
    resolved_by       TEXT
);

CREATE TABLE IF NOT EXISTS files (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    bot_id    TEXT NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
    path      TEXT NOT NULL,
    size      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS events (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    bot_id     TEXT,
    type       TEXT NOT NULL DEFAULT 'info',
    message    TEXT NOT NULL DEFAULT '',
    actor      TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_bots_user ON bots(user_id);
CREATE INDEX IF NOT EXISTS idx_bots_status ON bots(status);
CREATE INDEX IF NOT EXISTS idx_files_bot ON files(bot_id);
"""


def new_id() -> str:
    return "b_" + secrets.token_hex(4)


def connect() -> sqlite3.Connection:
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


@contextmanager
def get_db():
    con = connect()
    try:
        yield con
        con.commit()
    except Exception:
        con.rollback()
        raise
    finally:
        con.close()


def init_db() -> None:
    with get_db() as con:
        con.executescript(SCHEMA)


def fetch_all(sql: str, params=()) -> list[dict]:
    with get_db() as con:
        return [dict(row) for row in con.execute(sql, params).fetchall()]


def fetch_one(sql: str, params=()):
    with get_db() as con:
        row = con.execute(sql, params).fetchone()
        return dict(row) if row else None


def execute(sql: str, params=()) -> int:
    with get_db() as con:
        cur = con.execute(sql, params)
        return cur.rowcount


def add_event(bot_id: str | None, kind: str, message: str, actor: str = "") -> None:
    execute(
        "INSERT INTO events (bot_id, type, message, actor) VALUES (?, ?, ?, ?)",
        (bot_id, kind, message[:2000], actor[:120]),
    )


def bot_dir(bot_id: str) -> Path:
    return BOTS_DIR / bot_id


def files_dir(bot_id: str) -> Path:
    return bot_dir(bot_id) / "files"


def human_size(size: int) -> str:
    size = int(size or 0)
    for unit in ("B", "KB", "MB", "GB"):
        if size < 1024 or unit == "GB":
            return f"{size:.0f} {unit}" if unit == "B" else f"{size:.1f} {unit}"
        size /= 1024
    return f"{size:.1f} GB"


def time_ago(value: str | None) -> str:
    if not value:
        return "—"
    try:
        then = datetime.fromisoformat(str(value).replace("Z", ""))
    except ValueError:
        return str(value)
    seconds = int((datetime.utcnow() - then).total_seconds())
    if seconds < 60:
        return "just now"
    if seconds < 3600:
        return f"{seconds // 60}m ago"
    if seconds < 86400:
        return f"{seconds // 3600}h ago"
    return f"{seconds // 86400}d ago"


init_db()
