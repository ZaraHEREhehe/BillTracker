# Utility Bill Tracking & Monitoring System — Backend

This is the project skeleton (scaffold). It runs, but features are added phase by phase.

## What's here

```
backend/
├── app/
│   ├── main.py            FastAPI app (has a /health endpoint)
│   ├── config.py          Settings from environment / .env
│   ├── api/               API layer  (routers + request/response schemas)
│   ├── services/          Business logic (added per feature)
│   ├── domain/            Pure rules (fingerprinting, status transitions)
│   ├── db/                SQLAlchemy engine, models, repositories
│   ├── workers/           Celery app, beat schedule, background tasks
│   ├── scraping/          Playwright provider scrapers
│   ├── ocr/               OCR engine wrapper
│   └── core/              Auth, logging, audit, exceptions
├── alembic/               Database migrations (run `alembic init` once)
├── tests/
├── requirements.txt
├── Dockerfile
├── docker-compose.yml
└── .env.example
```

## Run it locally (without Docker)

1. Create a virtual environment and install deps:
   ```bash
   python -m venv .venv
   source .venv/bin/activate        # Windows: .venv\Scripts\activate
   pip install -r requirements.txt
   ```
2. Copy the env file and fill in your MySQL password:
   ```bash
   cp .env.example .env
   ```
3. Start Redis (needed by Celery). Easiest: `docker run -p 6379:6379 redis:7-alpine`
4. Start the API:
   ```bash
   uvicorn app.main:app --reload
   ```
5. Open http://localhost:8000/health — you should see
   `{"status":"ok","database":"connected"}`.
6. Open http://localhost:8000/docs — FastAPI's auto-generated API docs.

### Start the background workers (separate terminals)

```bash
# the workers that do the jobs
celery -A app.workers.celery_app worker -l info -Q scraping,ocr,alerts,reports,maintenance

# the scheduler (alarm clock) that triggers jobs on time
celery -A app.workers.celery_app beat -l info
```

## Run it with Docker (everything at once)

```bash
cp .env.example .env      # set your DB password
docker compose up --build
```
This starts the API, a worker, beat, and Redis. It connects to the MySQL
already running on your machine (see the note in docker-compose.yml).

## Database migrations

The schema already exists in your `billtracker` database. To manage future
changes with Alembic:
```bash
alembic init alembic       # one time
# then configure alembic to use app.db.base and settings.database_url
```

## Build order (what to implement next)

1. ORM models under `app/db/models/` mirroring the existing schema
2. Auth (login + JWT) in `app/api/routers/auth.py` + `app/core/security.py`
3. Branches & accounts read endpoints
4. Bills endpoints + status change (with audit)
5. Scraping (one provider end-to-end) + OCR
6. Alerts, reports, dashboard, monitoring
