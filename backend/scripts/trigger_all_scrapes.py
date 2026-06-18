"""
One-time backfill script: queue scrape jobs for all active utility accounts.

Usage (from the backend/ directory):
    python scripts/trigger_all_scrapes.py
    python scripts/trigger_all_scrapes.py --limit 10

Reuses the same scrape_account Celery task as the POST /scraping/trigger/{account_id}
endpoint — no scraping logic is duplicated here.

Only accounts whose provider NTN is in app.scraping.registry.REGISTRY are queued;
all others are skipped (no working scraper yet).
"""
import argparse
import sys
from datetime import datetime, timezone
from pathlib import Path

# Allow running from backend/ without installing the package.
sys.path.insert(0, str(Path(__file__).parent.parent))

import app.db.base  # noqa: F401 — registers all ORM models before queries
from sqlalchemy import select

from app.db.models.scraping import ScrapeJob, ScrapeJobStatus
from app.db.models.utility import UtilityAccount, UtilityProvider
from app.db.session import SessionLocal
from app.scraping.registry import REGISTRY
from app.workers.tasks.scraping import scrape_account


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Queue scrape jobs for all active utility accounts."
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        metavar="N",
        help="Only queue the first N eligible accounts (for testing).",
    )
    args = parser.parse_args()

    db = SessionLocal()
    try:
        # Load all active accounts with their provider eagerly.
        stmt = (
            select(UtilityAccount)
            .join(UtilityProvider, UtilityAccount.provider_id == UtilityProvider.provider_id)
            .where(UtilityAccount.is_active.is_(True))
            .order_by(UtilityAccount.account_id)
        )
        accounts = db.scalars(stmt).all()

        queued = 0
        skipped_no_scraper = 0

        for account in accounts:
            if args.limit is not None and queued >= args.limit:
                break

            provider: UtilityProvider = account.provider

            # Skip providers with no working scraper registered.
            if provider.ntn not in REGISTRY:
                skipped_no_scraper += 1
                continue

            # Create a PENDING scrape job — identical to what the API endpoint does.
            job = ScrapeJob(
                account_id=account.account_id,
                provider_id=account.provider_id,
                scheduled_for=_now(),
                status=ScrapeJobStatus.PENDING,
            )
            db.add(job)
            db.commit()
            db.refresh(job)

            # Enqueue on Celery (non-blocking).
            scrape_account.delay(job.job_id)

            queued += 1
            print(
                f"  Queued job #{job.job_id} for account {account.account_id}"
                f" ({account.consumer_no}, {provider.provider_name})"
            )

    finally:
        db.close()

    # Summary
    print()
    print(f"Done. {queued} job(s) queued, {skipped_no_scraper} account(s) skipped (no scraper).")
    if queued:
        print(
            "Check the Celery worker terminal for progress. "
            "Each scrape takes ~5–10 seconds and they run one at a time with --pool=solo, "
            f"so the full batch may take up to ~{queued * 10 // 60 + 1} minute(s)."
        )


if __name__ == "__main__":
    main()
