# Utility Bill Tracking & Monitoring System — Backend

A FastAPI backend that automatically scrapes electricity bills from Pakistani utility provider portals, stores them in a MySQL database, and exposes a clean REST API for managing branches, accounts, bills, and payments.

---

## What Has Been Built

### Authentication
- JWT-based login for admin users
- Protected routes using Bearer token middleware

### Branches API
- Create, list, and manage company branches
- Each branch holds multiple utility accounts

### Accounts API
- Manage utility accounts per branch (consumer number, reference number, billing cycle)
- Linked to a specific utility provider

### Bills API
- List bills with filters (account, branch, month, year, status)
- View individual bill details
- Mark a bill as PAID (immutable audit trail — original bill record never changes)
- Full bill status history per bill (UNPAID → OVERDUE → PAID)

### Scraping Engine
Automatic bill fetching from live utility provider portals. Bills are inserted into the database and immediately marked as UNPAID.

**Supported Providers:**

| Provider | Type | Method |
|---|---|---|
| IESCO | Electricity | Playwright (headless) |
| GEPCO | Electricity | Playwright (headless) |
| FESCO | Electricity | Playwright (headless) |
| MEPCO | Electricity | Playwright (headless) |
| PESCO | Electricity | Playwright (headless) |
| HEPCO (Hazara) | Electricity | Playwright (headless) |
| HESCO (Hyderabad) | Electricity | Playwright (headless) |
| SEPCO | Electricity | Playwright (headless) |
| QESCO | Electricity | Playwright (headless) |
| LESCO | Electricity | Playwright (headless) |
| **K-Electric (KE)** | Electricity | Playwright (headless) + DOM CAPTCHA reading |

**How scraping works:**
- `POST /scraping/trigger/{account_id}` queues a background job
- Celery worker picks it up, calls the right scraper based on the provider NTN
- Bill fields are parsed (billing month, due date, amount payable, amount after due date)
- A SHA-256 fingerprint prevents duplicate bills from being saved
- Job status can be polled via `GET /scraping/jobs/{job_id}`

**K-Electric CAPTCHA handling:**
The KE portal shows a plain-text CAPTCHA (`#lblCaptcha` DOM element). The scraper reads it directly from the page HTML — no OCR or third-party CAPTCHA service needed. The answer is submitted automatically.

---

## Project Structure

```
backend/
├── app/
│   ├── main.py                     FastAPI app entry point
│   ├── config.py                   Settings loaded from .env
│   ├── api/
│   │   └── routers/
│   │       ├── auth.py             POST /auth/login
│   │       ├── branches.py         CRUD for branches
│   │       ├── accounts.py         CRUD for utility accounts
│   │       ├── bills.py            Bill listing, status updates, history
│   │       ├── scraping.py         Trigger and monitor scrape jobs
│   │       └── health.py           GET /health
│   ├── db/
│   │   └── models/                 SQLAlchemy ORM models (Bill, Account, Branch, etc.)
│   ├── scraping/
│   │   ├── base_scraper.py         Abstract scraper interface
│   │   ├── registry.py             Maps provider NTN → scraper instance
│   │   └── providers/
│   │       ├── pitc.py             Handles all 10 PITC-portal DISCOs
│   │       └── ke.py               K-Electric scraper (CAPTCHA-aware)
│   ├── workers/
│   │   ├── celery_app.py           Celery configuration
│   │   ├── beat_schedule.py        Scheduled scraping jobs
│   │   └── tasks/
│   │       └── scraping.py         Core Celery task: scrape → parse → DB insert
│   └── core/                       Auth, logging, exceptions
├── requirements.txt
├── Dockerfile
├── docker-compose.yml
└── .env.example
```

---

## Running Locally

### 1. Set up the virtual environment

```cmd
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

### 2. Configure environment

```cmd
copy .env.example .env
```

Edit `.env` and set your MySQL password and other values.

### 3. Start Redis (required by Celery)

```cmd
docker run -p 6379:6379 redis:7-alpine
```

### 4. Start the API server

```cmd
uvicorn app.main:app --reload
```

Visit:
- `http://localhost:8000/health` — health check
- `http://localhost:8000/docs` — interactive API docs

### 5. Start the background worker (separate terminal)

```cmd
celery -A app.workers.celery_app worker -l info -Q scraping,ocr,alerts,reports,maintenance
```

### 6. Start the beat scheduler (separate terminal)

```cmd
celery -A app.workers.celery_app beat -l info
```

---

## Running with Docker

```cmd
copy .env.example .env
docker compose up --build
```

Starts the API, Celery worker, beat scheduler, and Redis together.

---

## Triggering a Bill Scrape

```http
POST /scraping/trigger/{account_id}
Authorization: Bearer <token>
```

Returns a `job_id`. Poll the status:

```http
GET /scraping/jobs/{job_id}
Authorization: Bearer <token>
```

---

## Bill Deduplication

Every bill is fingerprinted using SHA-256 of `(account_id, billing_month, billing_year, due_date, amount_payable)`. If the same bill is scraped twice, the second attempt is marked `SKIPPED` — no duplicate is inserted.

---

## Database

MySQL database named `billtracker`. Key tables:

| Table | Purpose |
|---|---|
| `branch` | Company branches |
| `utility_account` | Consumer accounts per branch |
| `utility_provider` | Provider registry with NTN keys |
| `bill` | Immutable bill records |
| `bill_status_history` | Status changes (UNPAID / OVERDUE / PAID) |
| `scrape_job` | Job queue records |
| `scrape_attempt` | Per-attempt logs with success/failure detail |
