"""
Shared API dependencies (database session, current authenticated admin, etc.).
The current-admin dependency will be filled in when auth is built.
"""
from app.db.session import get_db  # re-exported for convenience  # noqa: F401
