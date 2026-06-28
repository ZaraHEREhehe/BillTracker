# Backend Architecture — Utility Bill Tracking & Monitoring System

**Document type:** Architecture design (backend)
**Stack:** Python · FastAPI · Celery · Redis · MySQL · Playwright · OCR
**Status:** Draft for review

---

## 1. Purpose & scope

This document describes how the backend is structured: the architecture style, the internal layers, the runtime processes, the key data flows, the technology choices and why, and the folder layout. It deliberately stops short of endpoint-level API contracts (covered in the API design deliverable) and the detailed scraping/OCR internals (covered in the automation and OCR deliverables). It defines the skeleton those later pieces plug into.

The backend serves two very different kinds of work:

- **Synchronous, user-facing work** — the React admin app needs fast CRUD, dashboard queries, bill status changes, alert views, and report requests.
- **Asynchronous, machine-facing work** — bills are retrieved automatically from utility portals on a schedule using a real browser and OCR. This work is slow, failure-prone, and must not block or slow the user-facing API.

Keeping these two cleanly separated is the central architectural idea.

---

## 2. Architecture principles

Each principle traces back to a requirement in the SRS.

| Principle | Driven by | What it means in practice |
|---|---|---|
| Separate API, worker, and frontend layers | NFR-6 maintainability | API and workers are distinct processes sharing one core library |
| Read path never waits on scraping | NFR-2 performance, NFR-5 availability | Scraping runs in background workers; the API only reads results |
| Fail safely and retry | NFR-4 reliability | Jobs retry with backoff; nothing is lost on worker crash |
| Bills are write-once | Business rule §6, FR-4.4 | Bill records are inserted, never mutated; status lives separately |
| Everything is traceable | NFR-7 auditability, EPIC 8 | Every admin action writes an audit record |
| Scale horizontally | NFR-3 scalability | Add API nodes or worker nodes independently as load grows |
| Don't over-engineer | bank context, small team | Modular monolith, not microservices |

---

## 3. Architecture style: modular monolith + worker tier

The backend is a **modular monolith** — one codebase, organized into clear internal modules with enforced boundaries — that is **deployed as two process types**: the API server and the background workers. Both import the same core (domain rules, database models, services), but they run as separate processes and scale separately.

**Why not microservices.** Microservices would split this into independently deployed services (a branch service, a billing service, a scraping service, etc.), each with its own database and network API. For a single-admin internal tool run by a small team, that buys distributed-systems complexity — network failures between services, data consistency across service boundaries, multiple deployment pipelines — without a matching benefit. The SRS asks for *modularity and layer separation*, which a well-structured monolith delivers, not *independent deployability*, which is the thing microservices actually trade complexity for.

**Why still split API from workers.** Even within one codebase, scraping a utility portal can take 30+ seconds, can hang, and can crash a browser. If that ran inside the API process, one bad scrape could tie up request-handling capacity and make the dashboard slow. So scraping runs in a separate worker process pool, fed by a queue. The API and workers share code but never share a process.

```mermaid
flowchart TB
    subgraph one_codebase["One codebase — shared core"]
        CORE["domain rules · services · ORM models · config"]
    end
    CORE --> APIPROC["API process<br/>FastAPI (Uvicorn/Gunicorn)"]
    CORE --> WORKPROC["Worker processes<br/>Celery (scraping, OCR, alerts, reports)"]
    CORE --> BEATPROC["Scheduler process<br/>Celery Beat"]
```

---

## 4. High-level architecture

```mermaid
flowchart TB
    UI["React SPA<br/>Vite + Tailwind"]
    LB["Reverse proxy<br/>Nginx / TLS"]
    API["FastAPI app<br/>Uvicorn workers"]
    BEAT["Celery Beat<br/>scheduler"]
    WS["Scraping workers<br/>Playwright"]
    WO["OCR workers"]
    WG["Alert / report / maintenance workers"]
    REDIS[("Redis<br/>broker + result + cache")]
    DB[("MySQL<br/>billtracker")]
    PORTALS["Utility portals<br/>IESCO / LESCO / SNGPL / ..."]

    UI -->|HTTPS REST| LB --> API
    API -->|read / write| DB
    API -->|cache, enqueue on-demand| REDIS
    BEAT -->|read due accounts| DB
    BEAT -->|enqueue jobs| REDIS
    REDIS --> WS
    REDIS --> WO
    REDIS --> WG
    WS -->|automate login + fetch| PORTALS
    WS -->|hand off page/image| WO
    WS -->|write scrape state| DB
    WO -->|write extracted bill| DB
    WG -->|write alerts / metrics| DB
```

The browser-facing API and the portal-facing workers are two independent halves joined only by Redis (the job queue) and MySQL (the shared data). Either half can be scaled or restarted without affecting the other.

---

## 5. Logical layers

Inside the codebase, code is organized into strict layers. Calls only go downward; a lower layer never imports an upper one.

```mermaid
flowchart TB
    A["API layer<br/>FastAPI routers · request/response schemas · auth guards"]
    W["Worker layer<br/>Celery tasks · scrape · ocr · alerts · reports"]
    B["Service layer<br/>business logic · orchestration · transactions"]
    C["Domain layer<br/>fingerprinting · status rules · validation"]
    D["Data access layer<br/>SQLAlchemy models · repositories · migrations"]
    DB[("MySQL")]
    A --> B
    W --> B
    B --> C
    B --> D
    D --> DB
```

| Layer | Responsibility | Does NOT |
|---|---|---|
| API | Translate HTTP ↔ service calls, validate input, enforce auth | Contain business logic or SQL |
| Worker | Run scheduled/background tasks, drive Playwright + OCR | Contain business logic — it calls services |
| Service | Orchestrate use cases, own transactions, write audit entries | Know about HTTP or Celery |
| Domain | Pure rules: fingerprint a bill, decide a status transition | Touch the database or network |
| Data access | Read/write via ORM, expose repositories | Make business decisions |

The key benefit: **both the API and the workers call the same service layer.** "Create a bill" is one service method whether it's triggered by a scraping worker or (rarely) a manual admin action. Business rules live in exactly one place.

---

## 6. Runtime / process view

```mermaid
flowchart TB
    subgraph api_nodes["API nodes (scale: N)"]
        G["gunicorn + uvicorn workers<br/>FastAPI"]
    end
    subgraph worker_nodes["Worker nodes (scale: N)"]
        CS["celery worker -Q scraping<br/>(low concurrency, browser-heavy)"]
        CO["celery worker -Q ocr"]
        CA["celery worker -Q alerts,reports,maintenance"]
    end
    subgraph sched_node["Scheduler node (scale: 1)"]
        CB["celery beat"]
    end
    REDIS[("Redis")]
    MYSQL[("MySQL<br/>primary + read replica")]

    api_nodes --> REDIS
    api_nodes --> MYSQL
    worker_nodes --> REDIS
    worker_nodes --> MYSQL
    sched_node --> REDIS
    sched_node --> MYSQL
```

Notes on the runtime:

- **API nodes** are stateless — any node can serve any request, so they sit behind a load balancer and scale by adding replicas.
- **Worker nodes** run separate Celery worker processes per queue. Scraping workers run at *low* concurrency because each Playwright browser is memory-heavy; OCR and alert workers can run higher concurrency.
- **The scheduler (Beat) runs as a single instance** to avoid duplicate job emission. It is lightweight and restart-safe.
- **Redis** is the message broker, the Celery result store, and the dashboard cache.
- **MySQL** is the single source of truth. A read replica can offload heavy dashboard/report queries from the primary later if needed.

---

## 7. Core modules

| Module | Owns |
|---|---|
| `auth` | Admin login, JWT issuing/verification, password hashing |
| `branches` | Branch + geography CRUD and hierarchy reads |
| `accounts` | Utility account CRUD, account change history |
| `providers` | Utility types and providers (and their scraper config) |
| `bills` | Bill creation (from scrapes), status changes, history, fingerprinting |
| `scraping` | Playwright provider adapters, scrape orchestration |
| `ocr` | OCR engine wrapper and field extraction |
| `alerts` | Detection rules (overdue, missing, spike, failure) and alert lifecycle |
| `reports` | Report generation (expense, overdue, branch-wise) and export |
| `dashboard` | Aggregation queries for analytics and drill-down |
| `audit` | Append-only audit writer used by all services |
| `monitoring` | Job metrics, health checks, OCR accuracy tracking |

---

## 8. Key flows

### 8.1 Admin action (synchronous, with audit)

```mermaid
sequenceDiagram
    participant UI as React SPA
    participant API as FastAPI
    participant SVC as Service layer
    participant DB as MySQL

    UI->>API: PATCH /bills/{id}/status (mark PAID)
    API->>API: verify JWT, validate body
    API->>SVC: update_status(bill_id, PAID, admin)
    SVC->>SVC: check rule (PAID only manual)
    SVC->>DB: INSERT bill_status_history (is_manual=true)
    SVC->>DB: INSERT audit_log (actor, before, after)
    SVC-->>API: updated status
    API-->>UI: 200 OK
```

Every state-changing admin action follows this pattern: validate at the API, apply the rule in the service, and write both the change and an audit record in the same transaction.

### 8.2 Automated bill retrieval (asynchronous) — the central flow

```mermaid
sequenceDiagram
    participant Beat as Celery Beat
    participant Q as Redis queue
    participant W as Scraping worker
    participant P as Utility portal
    participant O as OCR
    participant DB as MySQL

    Beat->>DB: find accounts due this cycle
    Beat->>DB: create scrape_job (PENDING)
    Beat->>Q: enqueue scrape(job_id)
    Q->>W: deliver task
    W->>DB: scrape_job RUNNING + scrape_attempt started
    W->>P: Playwright login + navigate to bill
    P-->>W: bill document (PDF / image)
    W->>O: extract fields
    O-->>W: amount, due_date, units... + confidence
    W->>W: compute bill_fingerprint
    alt fingerprint already exists
        W->>DB: scrape_attempt SUCCESS (no new bill)
    else new bill
        W->>DB: INSERT bill (write-once)
        W->>DB: INSERT bill_status_history (UNPAID)
    end
    W->>DB: scrape_job SUCCESS
    Note over W,DB: on error → retry with backoff;<br/>after max_attempts → scrape_job FAILED + raise alert
```

Important properties of this flow:

- **Idempotent.** The `bill_fingerprint` unique key means re-running a scrape for a cycle that was already captured produces no duplicate (FR-4.2, FR-3.4). Safe to retry freely.
- **No file storage.** OCR extracts the fields; the source document is processed in the worker's temp space and discarded. Only structured fields land in the database — per your decision.
- **Every attempt is logged.** `scrape_attempt` rows record each try, success or failure, with OCR confidence — feeding the monitoring dashboard (FR-3.6, FR-10.2, FR-10.3).

### 8.3 Bill status lifecycle

```mermaid
stateDiagram-v2
    [*] --> UNPAID: created by scraper
    UNPAID --> OVERDUE: due date passed (daily sweep job)
    UNPAID --> PAID: admin marks paid (manual only)
    OVERDUE --> PAID: admin marks paid (manual only)
    PAID --> [*]
```

UNPAID and OVERDUE are set by the system (OVERDUE by a daily maintenance task that scans for passed due dates). PAID is only ever written by an explicit admin action — the system never marks a bill paid (FR-4.4, Business rule §6). The bill row itself never changes; only new `bill_status_history` rows are appended.

### 8.4 Alert generation

Periodic maintenance tasks (run by Beat) evaluate detection rules and append alert rows:

- **Overdue** — bills past due date still unpaid (FR-7.1)
- **Missing** — an expected bill for a billing cycle never arrived (FR-7.2, FR-4.7)
- **Scrape failure** — a job exhausted its retries (FR-7.3)
- **Abnormal spike** — an amount far outside an account's recent range (FR-7.4)

Each rule writes to the `alert` table; the API exposes them to the dashboard. Notification channels (email, etc.) are an extension point handled in the alerting deliverable.

### 8.5 Reporting

Report requests are generated on demand. Small reports are produced inline and streamed back as a download; large or scheduled reports are handed to a report worker so the API stays responsive. Generated files are streamed to the user, not stored long-term (consistent with the no-file-storage decision); each generation writes a `report_run` row for auditability (FR-9.x, FR-8 report logging).

---

## 9. Technology stack & rationale

| Concern | Choice | Why |
|---|---|---|
| Web framework | **FastAPI** | Async, automatic OpenAPI docs (jump-starts the API deliverable), Pydantic validation built in |
| App server | **Gunicorn + Uvicorn workers** | Production-grade process management for the async app |
| ORM + migrations | **SQLAlchemy 2.0 + Alembic** | Mature, supports the layered repository pattern; Alembic versions the schema you already built |
| MySQL driver | **PyMySQL / mysqlclient** | Standard, well-supported MySQL connectivity |
| Task queue | **Celery** | The de-facto Python background-job framework; mature retry/routing |
| Broker + cache | **Redis** | Doubles as Celery broker and dashboard cache; one dependency, two jobs |
| Scheduler | **Celery Beat (DB-backed schedule)** | Periodic + adaptive scheduling; DB-backed so cadence can change without redeploy |
| Browser automation | **Playwright (Python)** | Required by SRS; robust against modern portal JS |
| OCR | *(decided in OCR deliverable)* | Chosen on accuracy/cost/scale trade-offs separately |
| Auth | **JWT (access + refresh), Argon2/bcrypt hashing** | Stateless API auth; strong password hashing |
| Validation | **Pydantic** | Single validation layer for API and config |
| Config | **pydantic-settings (env-driven)** | 12-factor config; secrets from environment/secret manager |
| Logging | **Structured JSON logging (structlog)** | Machine-parseable logs for the monitoring stack |

This is the recommended set; none of it contradicts the mandated stack (Python backend, MySQL, Playwright), it just fills in the gaps the SRS left to best practice.

---

## 10. Concurrency & worker model

Work is split across **dedicated queues**, each served by its own worker pool, so a slow scrape never starves alert processing:

| Queue | Concurrency | Notes |
|---|---|---|
| `scraping` | Low (e.g. 2–4 browsers/node) | Playwright is memory-heavy; cap to protect the node |
| `ocr` | Medium | CPU-bound field extraction |
| `alerts` | Low–medium | Short periodic rule checks |
| `reports` | Low | Occasional, can be heavy |
| `maintenance` | Single | Status sweep, archiving, metric capture |

**Per-provider politeness.** Scraping is rate-limited *per utility provider* so the system never hammers a single portal (which risks IP bans or lockouts). Two accounts on different DISCOs scrape in parallel; many accounts on the same DISCO are paced. This limit lives in the provider's `scraper_config`.

---

## 11. Reliability & fault tolerance

| Mechanism | How |
|---|---|
| Retries | Celery auto-retry with exponential backoff, bounded by `scrape_job.max_attempts` (FR-3.5) |
| Idempotency | `bill_fingerprint` unique key makes re-runs safe (FR-3.4, FR-4.2) |
| Dead-lettering | After max attempts a job is marked FAILED and raises a scrape-failure alert (FR-7.3) |
| Crash recovery | Workers are stateless; a killed worker's job is redelivered. Beat restarts and resumes its schedule (NFR-5) |
| No data loss | Bills and audit rows are committed transactionally; the queue persists in Redis (NFR-4) |
| Graceful failure visibility | Every attempt and failure is recorded for the monitoring dashboard (EPIC 10) |

---

## 12. Scheduling strategy

### First — what is Celery Beat?

Think of Celery Beat as an **alarm clock** that lives inside the system. You set it once, and it wakes up at the right time and tells the workers "go do this job now." Without Beat, someone would have to manually trigger every scrape. Beat removes the human from that loop entirely.

### What is a Celery Worker?

A Celery Worker is like a **staff member** waiting for tasks. Beat (the alarm clock) rings and says "go fetch the bill for branch 45 LESCO." The worker picks that task up, does the work — opens the portal, reads the bill, saves it to the database — and then waits for the next task. You can have multiple workers running at the same time handling different accounts simultaneously.

### What is Redis doing here?

Redis is the **notice board** between Beat and the Workers. Beat pins a task on the notice board ("fetch bill for account 45"). A worker walks up, takes that task off the board, and goes do it. This means Beat and the workers never talk to each other directly — the notice board (Redis) sits in between. This is called a **message queue**.

---

### The exact scheduling logic (decided)

**Step 1 — On the 1st of every month:**

Celery Beat wakes up and creates one scrape job for every active utility account in the database. It pins all those jobs on the Redis notice board. Workers pick them up and start fetching bills from utility portals.

**Step 2 — After each scrape attempt:**

```
Worker scrapes the utility portal for account X
        ↓
Did we get the bill with all required fields
(amount, due date, reference number etc.)?
        │
       YES ──→ Save bill to database as UNPAID
               Stop scraping this account until next month ✓
        │
        NO ──→ Bill not generated yet on the portal
               Wait 24 hours, try again tomorrow
               (increment attempt_count in scrape_job table)
        │
    Still NO after 25 days?
               Mark job as FAILED
               Raise a MISSING BILL alert for Admin to see
```

**Step 3 — After bill is saved, no more scraping needed:**

- Status is `UNPAID` — no scraping needed, Admin changes this manually
- Every night a maintenance job checks all unpaid bills — if `due_date` has passed, it automatically flips status to `OVERDUE`
- `OVERDUE` also needs no scraping — due date is already stored, portal has nothing new to offer
- `PAID` is only ever set manually by Admin — never by the system

---

### Why this is the right approach

| Decision | Reason |
|---|---|
| Start on 1st of month | Bills are generated monthly — no point checking before that |
| Retry daily (not hourly) | Utility portals generate bills once — checking hourly wastes requests and risks getting blocked |
| Stop once bill found | Once stored, the bill never changes on the portal — re-scraping gives nothing new |
| Hard stop at day 25 | Prevents zombie jobs running forever; triggers a missing-bill alert so Admin knows |
| OVERDUE by date, not scraping | Due date is already in the database — no need to re-visit the portal to know it has passed |

---

### How the database tracks all of this

Every scrape job has a matching row in the `scrape_job` table:

| Column | What it tracks |
|---|---|
| `status` | PENDING → RUNNING → SUCCESS or FAILED |
| `attempt_count` | How many times we have tried so far |
| `max_attempts` | The hard stop limit (set to 25) |
| `scheduled_for` | When this job was first created (1st of month) |
| `last_error` | What went wrong on the last attempt if it failed |

And the `bill_fingerprint` unique key in the `bill` table means even if a job somehow runs twice for the same account and month, the second insert is rejected — no duplicate bills ever.

---

## 13. Caching strategy

Redis caches expensive, slowly-changing reads — primarily dashboard aggregates and the geography hierarchy used for drill-down filters. Caches are short-TTL and invalidated when underlying data changes (e.g. a status update busts the relevant dashboard cache). The goal is the 2–3 second dashboard response target under load (NFR-2) without serving stale liabilities.

---

## 14. Cross-cutting concerns

- **Authentication & session management** — JWT tokens are issued at login and delivered as `HttpOnly; SameSite=Lax` cookies. The cookie has `Secure=true` in production (HTTPS) and `Secure=false` in local development (HTTP). No token is ever stored in JavaScript or localStorage — it cannot be read by browser scripts. A Bearer token fallback (`Authorization: Bearer <token>`) is accepted so API tools (Postman, scripts) continue to work. On logout, the token's JTI (unique identifier embedded in the JWT) is written to a Redis deny-list so the token is immediately invalidated even before its natural expiry — this prevents token theft from having a long window.

- **Role-based access control (RBAC)** — Three roles are enforced via FastAPI dependencies injected into every protected route:
  - `SUPER_ADMIN` — full system access including user management and data reset
  - `ADMIN` — all operational features; no user management or data reset
  - `REGIONAL_USER` — read-only access, silently scoped to their assigned `region_id`

  Region scoping is applied at the **query level** via a `get_region_scope()` dependency that returns the authenticated user's `region_id` (or `None` for Admin/SuperAdmin). Routers enforce this by filtering or rejecting records that don't belong to the user's region — a REGIONAL_USER cannot access another region's data even by guessing an ID in a direct API call.

- **Rate limiting** — Login attempts are rate-limited per IP using Redis as the counter store. The limiter is configured fail-open: if Redis is unavailable, requests are allowed through rather than locking users out (availability over security for this internal tool).

- **Password policy** — Argon2 hashing (via passlib). New passwords must be at least 10 characters with at least one digit and one uppercase letter. A pre-computed dummy Argon2 hash is used in the login path to equalise timing between "user not found" and "wrong password" responses, preventing user enumeration via response-time analysis.

- **Audit** — a single `audit_service` writes append-only records capturing actor username, role, action type, entity type, entity ID, before/after JSON snapshot, client IP address, and timestamp. All state-changing services call it inside the same database transaction so an action and its audit trail commit together or neither does (NFR-7, FR-8.x). Audit rows are never updated or deleted.

- **Logging** — structured JSON with correlation IDs so an API request and any background jobs it spawned can be traced end to end.

- **Error handling** — a consistent error envelope at the API edge; internal exceptions are typed in the domain layer and mapped to HTTP responses at the boundary only.

- **Configuration & secrets** — environment-driven via pydantic-settings; DB credentials, JWT secret, and portal credentials come from the environment or a secret manager, never from the codebase or committed files (Architecture §14, SRS NFR-1).

---

## 15. Security considerations (overview)

The following security controls are implemented and active:

| Control | Implementation |
|---|---|
| Token storage | HttpOnly cookies — tokens cannot be read by browser JavaScript (prevents XSS-based token theft) |
| Token invalidation | JTI deny-list in Redis — logout is immediate, not "wait for expiry" |
| Session integrity | `SameSite=Lax` cookie prevents cross-site request forgery for state-changing requests |
| Password hashing | Argon2 (memory-hard) via passlib — resistant to GPU-based cracking |
| Timing attacks | Pre-computed dummy hash ensures login timing is identical whether the username exists or not |
| Credential exposure | All secrets in environment variables; extras/ scripts read from env, never from hardcoded strings |
| RBAC enforcement | Role and region checks are server-side dependencies, not UI-only hiding |
| File upload safety | Bulk upload endpoints enforce 10 MB size cap and magic-byte XLSX validation (rejects disguised executables) |
| SSL/TLS | Terminated at the reverse proxy (Nginx); scraper uses system-default certificate validation (no SSL bypass) |
| Least-privilege DB | Application user should be denied `DELETE` on `bill`, `audit_log`, `bill_status_history` tables to reinforce immutability at the DB level |
| Audit trail | Every state-changing action — including login, logout, password change, bulk import, and data reset — is logged with IP and actor context |

Full threat modeling, encryption-at-rest specifics, and portal-credential vaulting are covered in the security deliverable.

---

## 16. Backend project structure

```
backend/
├── app/
│   ├── main.py                 # FastAPI app factory, router registration
│   ├── config.py               # pydantic-settings (env-driven)
│   │
│   ├── api/                    # ── API LAYER ──
│   │   ├── deps.py            # shared deps: db session, current admin
│   │   ├── routers/
│   │   │   ├── auth.py
│   │   │   ├── branches.py
│   │   │   ├── accounts.py
│   │   │   ├── providers.py
│   │   │   ├── bills.py
│   │   │   ├── alerts.py
│   │   │   ├── reports.py
│   │   │   ├── dashboard.py
│   │   │   └── monitoring.py
│   │   └── schemas/           # Pydantic request/response models
│   │
│   ├── services/              # ── SERVICE LAYER ──
│   │   ├── branch_service.py
│   │   ├── account_service.py
│   │   ├── bill_service.py
│   │   ├── alert_service.py
│   │   ├── report_service.py
│   │   ├── dashboard_service.py
│   │   └── audit_service.py
│   │
│   ├── domain/               # ── DOMAIN RULES (pure) ──
│   │   ├── fingerprint.py    # bill fingerprint computation
│   │   ├── status_rules.py   # allowed status transitions
│   │   └── constants.py
│   │
│   ├── db/                   # ── DATA ACCESS LAYER ──
│   │   ├── session.py        # engine + session factory
│   │   ├── base.py
│   │   ├── models/           # SQLAlchemy models mirroring the schema
│   │   └── repositories/
│   │
│   ├── workers/             # ── WORKER LAYER ──
│   │   ├── celery_app.py     # Celery instance + queue routing
│   │   ├── beat_schedule.py  # periodic task definitions
│   │   └── tasks/
│   │       ├── scraping.py
│   │       ├── ocr.py
│   │       ├── alerts.py
│   │       ├── reports.py
│   │       └── maintenance.py  # status sweep, archiving, metrics
│   │
│   ├── scraping/            # Playwright provider adapters
│   │   ├── base_scraper.py
│   │   ├── registry.py
│   │   └── providers/
│   │       ├── iesco.py
│   │       ├── lesco.py
│   │       └── ...
│   │
│   ├── ocr/                 # OCR engine wrapper (strategy chosen later)
│   │
│   └── core/               # ── CROSS-CUTTING ──
│       ├── security.py       # JWT, password hashing
│       ├── logging.py        # structured logging setup
│       ├── audit.py          # audit writer
│       └── exceptions.py
│
├── alembic/                 # database migrations
├── tests/
├── pyproject.toml
├── .env.example
├── Dockerfile
└── docker-compose.yml       # api + worker + beat + redis + mysql for local dev
```

The folder layout is the layered architecture made physical: `api/`, `services/`, `domain/`, `db/`, and `workers/` map one-to-one to the layers in §5.

---

## 17. How this connects to the next deliverables

| Next deliverable | Builds on this by |
|---|---|
| API design | Specifying the actual endpoints, request/response schemas, and auth flows for the `api/` layer |
| Automation architecture | Detailing the `scraping/` adapters, the queue routing, and retry/scheduling internals |
| OCR strategy | Choosing the OCR engine that sits in `ocr/` and defining the extraction/confidence pipeline |
| Frontend architecture | Defining the React app that consumes the API tier |
| Alerting / monitoring / security | Expanding §14–§15 into full designs |
| Deployment architecture | Turning §6 (runtime view) into concrete infrastructure |

---

*End of backend architecture document.*
