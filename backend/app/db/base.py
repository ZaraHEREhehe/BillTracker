"""
Import every ORM model here so Alembic can discover them for migrations.
Import order matters: models with no FK dependencies come first.
"""
from app.db.session import Base  # noqa: F401

# 0. Auth (no FK deps)
from app.db.models.system import AdminUser, AccessRequest, ReportRun, SystemMetric  # noqa: F401

# 1. Geography (no FK deps except within the chain)
from app.db.models.geography import Province, Division, District, Tehsil, City  # noqa: F401

# 2. Bank org (Region/Area have no external deps; Branch refs Area + City)
from app.db.models.branch import Region, Area, Branch  # noqa: F401

# 3. Utilities (UtilityType has no deps; Provider refs Type; Account refs Branch+Provider)
from app.db.models.utility import (  # noqa: F401
    UtilityType,
    UtilityProvider,
    UtilityAccount,
    UtilityAccountChange,
)

# 4. Automation (ScrapeJob refs Account+Provider; ScrapeAttempt refs Job)
from app.db.models.scraping import ScrapeJob, ScrapeAttempt  # noqa: F401

# 5. Bills (Bill refs Account+ScrapeAttempt; BillStatusHistory refs Bill+AdminUser)
from app.db.models.bill import Bill, BillStatusHistory  # noqa: F401

# 6. Alerts (refs Branch+Account+AdminUser)
from app.db.models.alert import Alert  # noqa: F401

# 7. Audit (refs AdminUser)
from app.db.models.audit import AuditLog  # noqa: F401

# 8. Notes (refs AdminUser)
from app.db.models.note import AdminNote  # noqa: F401
