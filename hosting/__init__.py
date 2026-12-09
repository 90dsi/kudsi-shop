"""Kudasai Hostings — bot-hosting panel mounted at /host/.

The panel reuses the shop's accounts and sessions, but keeps its own SQLite
database and uploads under ``<data>/hosting/`` so nothing touches store.db.
"""

from .views import bp

__all__ = ["bp"]
