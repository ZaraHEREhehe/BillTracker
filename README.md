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

#### Job statuses — what each one means

A `scrape_job` is one attempt-cycle to fetch **one bill for one utility account**. The monitor's Status column shows:

| Status | Meaning | Retryable? |
|---|---|---|
| **PENDING** | Job row created and queued, but no worker has picked it up yet. | — (already queued) |
| **RUNNING** | A worker has claimed it and the scraper is talking to the portal right now. | — |
| **SUCCESS** | The bill was fetched, parsed, and inserted. The bill starts as UNPAID (or PAID if the portal reports it already settled, e.g. PTCL). | — |
| **SKIPPED** | The scrape worked, but the bill was **already in the database**. Deduplication is by SHA-256 fingerprint of `(account_id, billing_month, billing_year, due_date, amount_payable)`. **This is a success, not an error** — it just means nothing new to store (e.g. the portal still shows last month's bill). | — |
| **RETRYING** | An attempt failed (timeout, portal down, parse miss) and the job is waiting to be tried again. | ✅ |
| **FAILED** | All attempts are exhausted (`attempt_count` reached `max_attempts`). The job is hard-stopped and a **MISSING_BILL alert** is raised. | ✅ (manual retry resets it to PENDING) |

#### Attempts — why it reads "x/25"

`max_attempts` is the **hard stop**, set by `SCRAPE_MAX_ATTEMPTS` in config (**default 25**). Because the daily retry task runs once a day, 25 attempts ≈ **25 days** of trying before the job is declared FAILED and an alert is raised. So "3/25" means *three tries used, twenty-five allowed* — it is **not** a count of bills or errors.

> **Fixed (migration `011`):** the `scrape_job.max_attempts` column default was `3`, but the monthly scheduler explicitly passed `25` while the manual-trigger endpoint passed nothing. Manually-triggered jobs therefore showed "x/3" and scheduled ones "x/25" — the same kind of job with two different retry budgets. The API now always passes `SCRAPE_MAX_ATTEMPTS`, and the column default is aligned to 25. Open jobs (PENDING/RUNNING/RETRYING) created with the old default were re-aligned; finished jobs keep their real history.

#### Schedule (Celery Beat) — see `app/workers/beat_schedule.py`

| When | Task | What it does |
|---|---|---|
| **1st of each month, 02:00** | `create_monthly_jobs` | Creates one scrape job per **active** utility account. Skips an account that already has a job this calendar month (so re-running is safe). |
| **Daily, 06:00** | `retry_pending_jobs` | Re-queues **this month's** jobs still in PENDING/RETRYING. Jobs from earlier months are never re-queued — they've either finished or been hard-stopped to FAILED. This is what stops months-old jobs retrying forever. |
| **Nightly, 01:00** | `mark_overdue_bills` | Flips UNPAID bills past their due date to OVERDUE. |
| **Nightly, 01:30** | `run_alert_checks` | Raises alerts: missing bills, overdue, scrape failures, abnormal spikes. |

Manual scrapes (`POST /scraping/trigger/{account_id}`) bypass the schedule and queue immediately. A 409 is returned if a PENDING/RUNNING job already exists for that account.

#### Monitor filters

- **Date "Last updated from/to"** filters on `scrape_job.updated_at` — **when the job last changed state** (the Updated column). It is *not* the bill's due date, the billing month, or when the job was scheduled.
- **The four summary cards are clickable** and toggle the matching status filter (Succeeded Today → SUCCESS, Failed, Retrying, Running); clicking an active card clears it.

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

---

## Deployment

### Prerequisites

- **Docker** and **Docker Compose** installed
- **MySQL 8.0+** (can be containerized or managed separately)
- **Node.js 18+** (for building the frontend)
- **Python 3.10+** (for running the backend)
- **.env configuration file** (see examples below)

### Quick Start with Docker Compose

The easiest way to deploy is using Docker Compose. This brings up the backend, frontend, MySQL, and Redis containers together.

#### 1. Prepare Environment Files

Create `.env.docker` in the project root:

```bash
# Database
DB_HOST=mysql
DB_PORT=3306
DB_USER=billtracker
DB_PASSWORD=changeme123!
DB_NAME=billtracker

# Backend
BACKEND_WORKERS=4
BACKEND_PORT=8000
JWT_SECRET=your-super-secret-key-min-32-chars-CHANGEME
REDIS_URL=redis://redis:6379/0

# Frontend
VITE_API_URL=http://localhost:8000

# Email (for alerts)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=noreply@example.com
SMTP_PASSWORD=app-specific-password

# Scraping
SCRAPE_HEADLESS=true
SCRAPE_TIMEOUT=30
SCRAPE_MAX_ATTEMPTS=25
```

#### 2. Build and Run

```bash
docker-compose up -d
```

This will:
- Build the frontend (Node.js → static assets)
- Build the backend (Python FastAPI)
- Start MySQL with `billtracker` database
- Start Redis for rate limiting and caching
- Expose the frontend on `http://localhost:3000`
- Expose the API on `http://localhost:8000`

#### 3. Initialize the Database

Run migrations (if any):

```bash
docker-compose exec backend alembic upgrade head
```

Seed initial data (optional):

```bash
docker-compose exec backend python -m app.extras.seed_data
```

#### 4. Create First Admin User

```bash
docker-compose exec backend python -c "
from app.db.session import SessionLocal
from app.db.models.system import AdminUser
from app.utils.security import hash_password

db = SessionLocal()
admin = AdminUser(
    username='admin',
    email='admin@example.com',
    password_hash=hash_password('InitialPassword123!'),
    role='SUPER_ADMIN',
    force_password_reset=True
)
db.add(admin)
db.commit()
print('Admin user created. Will be forced to reset password on first login.')
"
```

### Manual Deployment (without Docker)

#### Backend (FastAPI)

1. **Install dependencies:**
   ```bash
   cd backend
   python -m venv venv
   source venv/bin/activate  # or `venv\Scripts\activate` on Windows
   pip install -r requirements.txt
   ```

2. **Configure environment:**
   ```bash
   cp .env.example .env  # Edit with your settings
   ```

3. **Run migrations:**
   ```bash
   alembic upgrade head
   ```

4. **Start server:**
   ```bash
   uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4
   ```

#### Frontend (React + Vite)

1. **Install dependencies:**
   ```bash
   cd frontend
   npm install
   ```

2. **Build for production:**
   ```bash
   npm run build
   ```

3. **Serve static assets** (use a reverse proxy like Nginx):
   ```nginx
   server {
       listen 80;
       server_name _;
       
       root /path/to/billtracker/frontend/dist;
       index index.html;
       
       location / {
           try_files $uri /index.html;
       }
       
       location /api/ {
           proxy_pass http://localhost:8000/;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
       }
   }
   ```

### Production Considerations

- **HTTPS**: Use a reverse proxy (Nginx, Caddy) with SSL certificates (Let's Encrypt)
- **Database backups**: Schedule daily MySQL dumps
- **Log rotation**: Use Docker's built-in log drivers or external aggregation (ELK, Datadog)
- **Resource limits**: Set memory/CPU limits in docker-compose.yml
- **Secrets management**: Use Docker secrets or a secret manager (HashiCorp Vault) instead of .env files

---

## Scheduler & Bill Processing

### How Accounts and Bills Flow Through the System

#### Monthly Account Creation (Automatic)
- **When:** First run of each month (configured in `backend/app/scheduler.py`)
- **What:** The scheduler queries all **active** branches with `is_active=True` and creates a **new ScrapeJob** for each branch's utility accounts
- **Benefit:** Bills are scraped once per month per account without manual intervention

#### Daily Retry Sweep (Automatic)
- **When:** Runs daily at 02:00 AM (UTC, configurable)
- **What:** Finds all ScrapeJobs with status `FAILED` or `RETRYING` that have remaining attempts (< 25 max attempts) and retries them
- **Benefit:** Transient failures (network timeout, portal down) don't permanently block an account; jobs retry up to 25 times over a ~week period

#### Manual Retry (User-Triggered)
- **Where:** Accounts page → Scrape Health column → "Retry" button
- **What:** Immediately re-queues a single failed scrape job
- **Max attempts:** Job will not retry if it has already failed 25 times (configurable via `SCRAPE_MAX_ATTEMPTS`)

### Bill Status & Transitions

Each bill in the system has a `current_status` field (immutable) and a history table `bill_status_history` that tracks all state changes:

#### Bill Status States

| Status | Meaning |
|---|---|
| **PENDING** | Bill exists but status is unknown (e.g., scraped but not yet classified) |
| **UNPAID** | Bill amount is due; payment date has not passed |
| **OVERDUE** | Payment deadline has passed; amount remains unpaid |
| **PAID** | User marked bill as paid (immutable audit entry created) |
| **SKIPPED** | Bill is a duplicate (same fingerprint as previous scrape — not inserted) |

#### When Bill Status Changes

1. **On scrape success** (UNPAID → OVERDUE or stay UNPAID):
   - Scraper fetches bill from provider portal
   - Backend calculates `daysUntilDue = due_date - today()`
   - If `daysUntilDue < 0` → bill moves to OVERDUE
   - If `daysUntilDue >= 0` → bill stays UNPAID
   - A new `bill_status_history` entry is created if status changed

2. **When user marks as PAID**:
   - Dashboard or Bills table → "Mark as Paid" button
   - Creates audit log entry (who, when, original amount)
   - Original bill record is never modified; a new history entry is appended
   - Future scrapes cannot un-pay a bill (PAID is terminal)

3. **Monthly reconciliation** (future enhancement):
   - Could auto-transition old UNPAID bills to OVERDUE based on due date
   - Currently done only at scrape time

### Monitoring Scrape Health

The Accounts table shows a "Scrape Health" column for each account:

| Health Status | Meaning |
|---|---|
| **Healthy** (green) | Last scrape succeeded (SUCCESS) |
| **Failed** (red) | Last scrape failed; showing error message |
| **Retrying** (amber) | Job is queued or in progress (RUNNING/RETRYING) |
| **Never run** (gray) | No scrape job has ever run for this account |

Clicking **"Retry"** on a Failed/Retrying account immediately re-queues it for scraping.

### Scrape Job Attempts & Exponential Backoff

- Each scrape job has `max_attempts = 25` (configurable)
- Failures are tracked in `scrape_attempt` table with error message, duration, and timestamp
- Retry strategy is exponential backoff (configurable in scheduler)
- After 25 failures, the job stops retrying; manual retry still possible via UI

### Database Transaction Guarantees

- Every scrape result (success or failure) is written in a single transaction
- If a scrape partially succeeds (some bills fetched, then network fails), no bills are inserted; the job is retried
- Bill deduplication (SHA-256 fingerprint) prevents double-counting the same bill across multiple scrapes

---