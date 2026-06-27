"""
FastAPI application factory.
Run locally with:  uvicorn app.main:app --reload
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
import app.db.base  # noqa: F401 — registers all ORM models before any query
from app.api.routers import accounts, admin, alerts, areas, audit_logs, auth, bills, branches, dashboard, geography, health, notes, providers, reports, scraping, users


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.APP_NAME,
        debug=settings.DEBUG,
    )

    # CORS — allows the Vite dev server (and any other configured origins) to call
    # the API from a browser. Origins are read from CORS_ORIGINS in .env so this
    # never needs a code change for staging/production deployments.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS.split(),
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    # Register routers here as you build features.
    app.include_router(health.router,      tags=["health"])
    app.include_router(auth.router)
    app.include_router(areas.router,       prefix="/areas")
    app.include_router(geography.router,   prefix="/geography")
    app.include_router(branches.router,  prefix="/branches")
    app.include_router(accounts.router,  prefix="/accounts")
    app.include_router(bills.router,     prefix="/bills")
    app.include_router(providers.router, prefix="/providers")
    app.include_router(scraping.router,  prefix="/scraping")
    app.include_router(dashboard.router,   prefix="/dashboard")
    app.include_router(alerts.router,      prefix="/alerts")
    app.include_router(audit_logs.router,  prefix="/audit-logs")
    app.include_router(users.router,       prefix="/users")
    app.include_router(notes.router,       prefix="/notes")
    app.include_router(reports.router,     prefix="/reports")
    app.include_router(admin.router,       prefix="/admin")

    return app


app = create_app()
