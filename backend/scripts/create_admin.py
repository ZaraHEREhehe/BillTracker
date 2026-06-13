"""
Create the first admin user.

Usage (from the backend/ directory):
    python scripts/create_admin.py <username> <password> [full_name]

Example:
    python scripts/create_admin.py admin secret123 "System Admin"
"""
import sys
from pathlib import Path

# Allow running from backend/ without installing the package.
sys.path.insert(0, str(Path(__file__).parent.parent))

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core.security import hash_password
from app.db.models.system import AdminUser
from app.db.session import SessionLocal


def main() -> None:
    if len(sys.argv) < 3:
        print("Usage: python scripts/create_admin.py <username> <password> [full_name]")
        sys.exit(1)

    username = sys.argv[1]
    password = sys.argv[2]
    full_name = sys.argv[3] if len(sys.argv) > 3 else None

    db = SessionLocal()
    try:
        existing = db.scalar(select(AdminUser).where(AdminUser.username == username))
        if existing:
            print(f"Error: username '{username}' already exists.")
            sys.exit(1)

        user = AdminUser(
            username=username,
            password_hash=hash_password(password),
            full_name=full_name,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        print(f"Admin user created: id={user.user_id} username={user.username}")
    except IntegrityError:
        db.rollback()
        print(f"Error: username '{username}' already exists.")
        sys.exit(1)
    finally:
        db.close()


if __name__ == "__main__":
    main()
