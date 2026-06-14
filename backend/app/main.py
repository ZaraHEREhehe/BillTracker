"""
FastAPI application factory.
Run locally with:  uvicorn app.main:app --reload
"""
from fastapi import FastAPI

from app.config import settings
import app.db.base  # noqa: F401 — registers all ORM models before any query
from app.api.routers import accounts, auth, bills, branches, health, scraping


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.APP_NAME,
        debug=settings.DEBUG,
    )

    # Register routers here as you build features.
    app.include_router(health.router, tags=["health"])
    app.include_router(auth.router)
    app.include_router(branches.router, prefix="/branches")
    app.include_router(accounts.router, prefix="/accounts")
    app.include_router(bills.router,     prefix="/bills")
    app.include_router(scraping.router,  prefix="/scraping")

    return app


app = create_app()
