# Project To-Do List
## Utility Bill Tracking System — Backend Gaps + Super Admin Frontend Build Order

---

## PART 1 — Backend gaps to close

### Scrapers missing
- [ ] **SNGPL scraper** (Sui Northern Gas Pipelines) — 0 accounts currently, build when accounts arrive
- [ ] **SSGC scraper** (Sui Southern Gas Company) — 0 accounts currently, build when accounts arrive
- [ ] **PTCL scraper** — 0 accounts currently, build when accounts arrive
- [ ] **NTC scraper** (National Telecommunication Corporation) — 0 accounts currently, build when accounts arrive
- [ ] **Nayatel scraper** — 0 accounts currently, build when accounts arrive
- [ ] **WAPDA scraper** — check account count, build if needed
- [ ] **AJKESCO scraper** — placeholder provider only, check if portal exists
- [ ] **GBESCO scraper** — placeholder provider only, check if portal exists

### K-Electric fixes needed
- [ ] Map **GST equivalent** field — KE has no line literally called "GST"; decide whether "Sales Tax u/s 3(1)" is the correct equivalent (flagged as a business decision — confirm with supervisor/bank before implementing)
- [ ] Map **Income Tax** field — likely "Income Tax U/S 235" on KE bill, confirm and extract
- [ ] Add `consumer_name` extraction for KE (if available on bill/PDF)
- [ ] Add `arrears` extraction for KE (check if KE bill shows this field)
- [ ] Add `current_expense` calculation for KE once gst_amount + income_tax_amount are extracted

### PITC new fields rollout
- [ ] New fields (`consumer_name`, `gst_amount`, `income_tax_amount`, `arrears`, `current_expense`) currently only verified on **IESCO** — roll out to the other 9 PITC DISCOs (LESCO, GEPCO, MEPCO, PESCO, FESCO, HESCO, SEPCO, QESCO, HEPCO)
- [ ] Re-test each DISCO after rollout to confirm fields extract correctly (layouts may differ slightly per DISCO, like the amount_payable same-line/next-line issue found earlier)

### Scheduling
- [ ] Activate Celery Beat monthly schedule (`create_monthly_jobs`, `retry_pending_jobs`) — currently only manual trigger is used for testing
- [ ] Implement/verify `mark_overdue_bills` nightly task (currently a placeholder)
- [ ] Implement/verify `run_alert_checks` nightly task (currently a placeholder)

### APIs not yet built
- [ ] `GET /dashboard/summary` — aggregated KPI numbers for dashboard
- [ ] `GET /dashboard/by-region` — region drill-down data
- [ ] `GET /dashboard/trends` — monthly trend data
- [ ] `GET /alerts` — list alerts
- [ ] `PUT /alerts/{id}/acknowledge` — acknowledge/resolve alert
- [ ] `GET /reports` — list past reports
- [ ] `POST /reports/generate` — generate report (PDF/Excel), with DISCO filter per bank's request
- [ ] `GET /reports/disco-summary` — bill count per DISCO, per bank's request
- [ ] `GET /monitoring/jobs` — scrape job monitor data
- [ ] `GET /monitoring/health` — system health check
- [ ] `GET /providers` — list utility providers (for filters/settings)
- [ ] User management endpoints — sign-up approval, password reset, suspend/activate (needed once roles are implemented)
- [ ] `DELETE /admin/reset-data` — guarded data wipe (bills, scrape_job, scrape_attempt, bill_status_history) with password re-authentication, Super Admin only

### Role & permissions (backend)
- [ ] Add `role` ENUM column to `admin_user` (`SUPER_ADMIN`, `ADMIN`, `REGIONAL_USER`)
- [ ] Add nullable `region_id` FK column to `admin_user` (NULL for Super Admin/Admin, set for Regional User)
- [ ] Build permission-checking FastAPI dependency enforcing the rights matrix (see User Rights Document)
- [ ] Enforce region-scoping at the query level for Regional User (not just hidden in UI) on bills, branches, accounts, alerts, reports
- [ ] Build forced password reset flow (temp password → force change on next login) — Admin/Super Admin never see actual password

---

## PART 2 — Super Admin frontend build order

Build in this order. Each step should be working end-to-end (real API, not dummy data) before moving to the next.

### Step 1 — Foundation
- [ ] Set up Vite + React + Tailwind project structure
- [ ] Build **Login screen** — calls real `POST /auth/login`, stores JWT, shows real errors
- [ ] Build **App shell** — sidebar + topbar (Askari theme, already designed), route protection (redirect to `/login` if no token)
- [ ] Wire up auth context — token storage, attach `Authorization: Bearer` header to all requests, auto-logout on 401

### Step 2 — Dashboard (real data)
- [ ] Wire the already-approved Dashboard UI to real endpoints (`GET /bills`, `GET /branches` initially; swap to `/dashboard/summary` once built)
- [ ] KPI cards pull real totals (total bill, current expense, GST, income tax, arrears, units consumed)
- [ ] Region/branch drill-down wired to real data

### Step 3 — Bills screen
- [ ] Bills table — calls `GET /bills`, all filters wired (DISCO, region, status, billing month, search)
- [ ] Mark-as-paid action — calls `POST /bills/{id}/status`
- [ ] Bill detail view — calls `GET /bills/{id}` + `GET /bills/{id}/history`

### Step 4 — Branches & Accounts
- [ ] Branches list — `GET /branches`, filter by region/area/active status
- [ ] Branch detail — `GET /branches/{id}`, edit form (`PUT /branches/{id}`) — Super Admin only
- [ ] Accounts list — `GET /accounts`, filter by branch/provider/status
- [ ] Account detail — `GET /accounts/{id}`, linked bills (`GET /accounts/{id}/bills`), edit form (`PUT /accounts/{id}`)

### Step 5 — Alerts
- [ ] Alerts list screen — once `GET /alerts` API exists
- [ ] Acknowledge/resolve actions wired

### Step 6 — Reports
- [ ] Report generation screen — DISCO filter, date range
- [ ] DISCO summary report (bill count per DISCO) per bank's request
- [ ] Download as PDF/Excel

### Step 7 — Super Admin only screens
- [ ] Scraping / Job Monitor screen
- [ ] User Management screen — approve sign-ups, force password reset, suspend accounts
- [ ] Audit Logs screen
- [ ] System Settings screen — provider/scraper config, system health
- [ ] **Data Reset** feature in Settings — guarded by password re-entry, wipes bill/scrape tables only

### Step 8 — Polish
- [ ] Admin Notes panel (icon already in topbar, panel not built)
- [ ] Loading states, empty states, error states across all screens
- [ ] Responsive check (if needed for tablet/mobile use)

---

## Notes
- Steps 5-7 of frontend depend on their matching backend APIs existing first (see Part 1) — don't start a frontend screen until its API is ready, or you'll build against guessed shapes that need rework later.
- Admin and Regional User UIs come **after** Super Admin is fully built — they reuse the same screens with nav items/buttons removed and region-scoping applied, not separate builds from scratch.
