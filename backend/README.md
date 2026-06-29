# Utility Bill Tracking & Monitoring System — Backend

A FastAPI backend that automatically scrapes electricity and telecom bills from Pakistani utility provider portals, stores them in a MySQL database, and exposes a clean REST API for managing users, branches, accounts, bills, reports, alerts, and audit logs.

---

## What Has Been Built

### Authentication & User Management
- HttpOnly cookie-based JWT authentication (SameSite=Lax; Secure in production)
- Bearer token fallback for API tools / Postman
- JWT deny-list (JTI-based) — logout immediately invalidates the token even before expiry
- Argon2 password hashing with pre-computed dummy hash for timing-safe login
- Forced password reset flow — Admin sets a temporary password; user must change on first login
- Redis-backed rate limiting on login (fail-open so Redis outages don't lock users out)
- Password policy: minimum 10 characters, at least one digit, at least one uppercase letter

### Role-Based Access Control (RBAC)
Three user roles with distinct permissions enforced at the API level:

| Role | What they can do |
|---|---|
| **SUPER_ADMIN** | Full access — user management, settings, data reset, all branches and accounts |
| **ADMIN** | All operational features — branches, accounts, bills, reports, alerts, audit logs; cannot manage users or run data reset |
| **REGIONAL_USER** | Read-only access scoped to their assigned region — can view but not modify; cannot see audit logs or settings |

Region scoping is enforced at the **query level** — a REGIONAL_USER cannot access another region's bill, account, or branch even by guessing an ID directly in the API.

### Branches API
- Create, list, update, and soft-deactivate branches
- Full geography hierarchy: Province → Region → Area → City → Branch
- Bulk Excel upload with conflict preview (classify rows as NEW / UPDATE / NO CHANGE / NEEDS ATTENTION before writing anything to the database)
- Each branch holds multiple utility accounts

### Accounts API
- Manage utility accounts per branch (consumer number, reference number, billing cycle)
- Linked to a specific utility provider
- Bulk Excel upload with the same preview-before-commit pattern as branches
- File upload protection: 10 MB size limit + magic-byte XLSX validation (rejects disguised files)
- Scrape history endpoint shows last 3 job attempts per account

### Bills API
- List bills with filters (account, branch, region, month, year, status, provider)
- View individual bill details
- Mark a bill as PAID (immutable audit trail — original bill record never changes)
- Full bill status history per bill (UNPAID → OVERDUE → PAID)
- Bill notes — add free-text notes to any bill

### Dashboard API
- Organization-wide aggregates: total bills, unpaid/overdue counts, amounts
- Drill-down by Province → Region → Area → Branch
- Trend charts (monthly spend, overdue rate over time)
- Filters by region, area, branch, provider, date range

### Alerts API
- Overdue bill alerts (bills past due date still unpaid)
- Missing bill alerts (expected bill for a billing cycle never arrived)
- Scrape failure alerts (a job exhausted all retries)
- Abnormal spike alerts (amount far outside an account's recent range)
- Acknowledge / dismiss alerts; alert history retained

### Reports API
- On-demand report generation: per-DISCO summary, branch-wise, date-range filters
- Export to Excel and PDF
- Each report generation is logged in the audit trail

### Audit Logs API
- Append-only record of every state-changing action (create, update, delete, login, logout, password change, bulk import, data reset)
- Captures: actor username, role, action type, entity type, entity ID, before/after JSON snapshot, IP address, timestamp
- Filterable by actor, action type, entity type, date range

### Users API
- List all users, approve or reject pending sign-up requests
- Create / deactivate users
- Force-reset a user's password (SUPER_ADMIN only for Admin users; Admin for Regional Users)
- Suspend / reinstate accounts

### Scraping Monitor API
- View all `scrape_job` and `scrape_attempt` records
- Success/failure rates per provider
- Manual retry trigger for a failed job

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
| PTCL | Telecom | Playwright (headless) |

**How scraping works:**
- `POST /scraping/trigger/{account_id}` queues a background job
- Celery worker picks it up, calls the right scraper based on the provider NTN
- Bill fields are parsed (billing month, due date, amount payable, amount after due date)
- A SHA-256 fingerprint prevents duplicate bills from being saved
- Job status can be polled via `GET /scraping/jobs/{job_id}`

**K-Electric CAPTCHA handling:**
The KE portal shows a plain-text CAPTCHA (`#lblCaptcha` DOM element). The scraper reads it directly from the page HTML — no OCR or third-party CAPTCHA service needed.

---

## Project Structure

```
backend/
├── app/
│   ├── main.py                     FastAPI app entry point + CORS + router registration
│   ├── config.py                   Settings loaded from .env (pydantic-settings)
│   ├── api/
│   │   ├── deps.py                 Shared dependencies: db session, current user, region scope
│   │   └── routers/
│   │       ├── auth.py             POST /auth/login, /logout, /me, /change-password
│   │       ├── users.py            User management (list, approve, deactivate, force-reset)
│   │       ├── branches.py         CRUD for branches + bulk upload
│   │       ├── accounts.py         CRUD for utility accounts + bulk upload
│   │       ├── bills.py            Bill listing, status updates, history
│   │       ├── notes.py            Bill notes (add / list)
│   │       ├── scraping.py         Trigger and monitor scrape jobs
│   │       ├── alerts.py           Alert list, acknowledge, dismiss
│   │       ├── reports.py          On-demand report generation + export
│   │       ├── dashboard.py        Aggregates and drill-down analytics
│   │       ├── audit_logs.py       Audit trail query
│   │       ├── providers.py        Utility provider registry (read-only)
│   │       ├── geography.py        Province / region / area / city lookups
│   │       ├── areas.py            Area management
│   │       ├── admin.py            Admin-only operations (data reset)
│   │       └── health.py           GET /health
│   ├── core/
│   │   ├── security.py             JWT issue/verify, Argon2 hashing, JTI deny-list
│   │   └── audit.py                Append-only audit writer (all services call this)
│   ├── db/
│   │   └── models/                 SQLAlchemy ORM models
│   ├── scraping/
│   │   ├── base_scraper.py         Abstract scraper interface
│   │   ├── registry.py             Maps provider NTN → scraper instance
│   │   └── providers/
│   │       ├── pitc.py             Handles all 10 PITC-portal DISCOs
│   │       ├── ke.py               K-Electric scraper (CAPTCHA-aware)
│   │       └── ptcl.py             PTCL landline scraper
│   ├── workers/
│   │   ├── celery_app.py           Celery configuration
│   │   ├── beat_schedule.py        Scheduled scraping jobs
│   │   └── tasks/
│   │       └── scraping.py         Core Celery task: scrape → parse → DB insert
│   └── extras/                     One-off utility scripts (read credentials from env)
├── requirements.txt
├── Dockerfile
├── docker-compose.yml
└── .env.example
```

---

## Environment Variables

Copy `.env.example` to `.env` and set the following:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | MySQL connection string |
| `SECRET_KEY` | JWT signing secret (generate with `openssl rand -hex 32`) |
| `REDIS_URL` | Redis connection URL |
| `DEBUG` | `true` in dev (relaxes cookie Secure flag); `false` in production |
| `ACCESS_TOKEN_MINUTES` | JWT expiry in minutes (default: 60) |
| `ALLOWED_ORIGINS` | Comma-separated CORS origins for the frontend |
| `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Used by utility scripts in `extras/` |

Never commit `.env` or any file containing real credentials.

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

Edit `.env` and set your MySQL connection, SECRET_KEY, and Redis URL.

### 3. Start Redis (required by Celery and rate limiting)

```cmd
docker run -p 6379:6379 redis:7-alpine
```

### 4. Start the API server

```cmd
uvicorn app.main:app --reload
```

Visit:
- `http://localhost:8000/health` — health check
- `http://localhost:8000/docs` — interactive API docs (Swagger UI)

### 5. Start the background worker (separate terminal)

```cmd
celery -A app.workers.celery_app worker -l info -Q scraping,ocr,alerts,reports,maintenance
```

### 6. Start the beat scheduler (separate terminal)

```cmd
celery -A app.workers.celery_app beat -l info
```
### 7. Start the frontend 

```cmd
cd BillTracker\frontend npm run dev
```
---

## Running with Docker

```cmd
copy .env.example .env
docker compose up --build
```

Starts the API, Celery worker, beat scheduler, Redis, and MySQL together.

---

## Authentication

Login sets an HttpOnly cookie (`access_token`). The frontend uses `credentials: 'include'` on every fetch. No token is stored in JavaScript or localStorage.

```http
POST /auth/login
Content-Type: application/json

{ "username": "admin", "password": "yourpassword" }
```

Returns `{ "must_change_password": false }`. Subsequent requests automatically include the cookie.

Logout clears the cookie and deny-lists the token's JTI so it cannot be reused even if intercepted:

```http
POST /auth/logout
```

For API tools (Postman, scripts), Bearer token auth still works as a fallback:

```http
GET /bills/
Authorization: Bearer <token>
```

---

## Triggering a Bill Scrape

```http
POST /scraping/trigger/{account_id}
```

Returns a `job_id`. Poll the status:

```http
GET /scraping/jobs/{job_id}
```

---

## Bill Deduplication

Every bill is fingerprinted using SHA-256 of `(account_id, billing_month, billing_year, due_date, amount_payable)`. If the same bill is scraped twice, the second attempt is marked `SKIPPED` — no duplicate is inserted.

---

## Database

MySQL database named `billtracker`. Key tables:

| Table | Purpose |
|---|---|
| `admin_user` | Users with role (SUPER_ADMIN / ADMIN / REGIONAL_USER) and optional region_id |
| `branch` | Company branches |
| `utility_account` | Consumer accounts per branch |
| `utility_provider` | Provider registry with NTN keys |
| `bill` | Immutable bill records |
| `bill_status_history` | Status changes (UNPAID / OVERDUE / PAID) |
| `bill_note` | Free-text notes attached to bills |
| `scrape_job` | Job queue records |
| `scrape_attempt` | Per-attempt logs with success/failure detail |
| `alert` | System-generated alerts (overdue, missing, failure, spike) |
| `audit_log` | Append-only record of every admin action |
| `report_run` | Record of each report generation |
| `province`, `region`, `area`, `city` | Geography hierarchy tables |
