# PROJECT TODO — Build Reference for Claude Code
## Utility Bill Tracking System — Askari Bank

This file is the authoritative source of what's left to build, in order, with enough detail that each section can be handed to Claude Code directly as a build brief. Each major item ends with a **Testing** subsection — do not consider an item done until every check in its testing section passes.

---

## 1. PTCL Scraper — fix in progress

**Status:** Element-targeting bug identified and fix sent. Awaiting confirmation.

**What was wrong:** Scraper searched for text `"PTCL Landline/V-Fone Postpaid"` but the real element is `<li id="tabPTCL">PTCL Landline/VFone Postpaid</li>` — wrong text (extra hyphen/space) and wrong selector strategy (text match instead of ID).

**Fix applied:** Switch to `page.locator("#tabPTCL").click()`. Also check if the tab is already active by default (`class="current_li"` was present) — skip the click entirely if the form is already visible on page load.

### Testing
- [ ] Run `python -m app.scraping.providers.ptcl --live` — confirm no timeout, confirm it reaches the form
- [ ] Confirmed test case `021-32628711` returns: `amount_payable=0`, `due_date=2026-06-19`, `portal_status='PAID'`
- [ ] Deliberately use an invalid reference_no, confirm it falls back to consumer_no correctly (not just timing out)
- [ ] Trigger a real account through `POST /scraping/trigger/{account_id}` for a real PTCL account
- [ ] Verify in DB: `bill` row inserted, `bill_status_history` first entry matches portal status (PAID or UNPAID) with `is_manual = 0`
- [ ] Confirm `current_expense`, `gst_amount`, `income_tax_amount`, `arrears`, `units_consumed`, `consumer_name` are all `NULL` for PTCL bills (these fields don't exist on this provider's bill — must not be fabricated)

---

## 2. Branch Management — Add Branch (manual single-entry form)

**Location:** Branches page, "Add Branch" button (alongside existing Edit functionality). Super Admin only.

### Fields
- **Free text:** Branch Code, Branch Name, Address, Bank Group
- **Dropdown (populated from existing DB records only — no free text, no auto-create):** Area, Region (auto-filters based on selected Area, same cascading pattern already built on Dashboard/Bills), City
- **Toggle/select:** Banking Type — Conventional / Islamic (matches existing `banking_type` ENUM)
- **Toggle:** Active / Inactive (default Active)

### Backend
- Reuse existing `POST /branches` if it exists, or add it following the same pattern as `PUT /branches/{id}` (validation, transaction safety, `audit_log` write in the same transaction)
- Reject if `branch_code` already exists (clear error message, not a generic 500)
- Area/Region/City are foreign keys to existing rows only — validate the submitted IDs actually exist before insert

### Frontend
- Simple modal or inline form, consistent with existing modal styling (`MarkAsPaidModal` pattern: rounded, branded, traps focus, Escape closes)
- Client-side validation before submit: required fields, branch_code format
- Success toast on creation, error banner inline on failure (consistent with rest of app)

### Testing
- [ ] Submit a valid new branch — confirm it appears in the Branches list immediately without a full page reload
- [ ] Try submitting a duplicate branch_code — confirm a clear, specific error shows (not a generic failure)
- [ ] Try submitting with no Area selected — confirm it's blocked client-side with a clear message
- [ ] Confirm the new branch has a row in `audit_log` with the correct actor, action type, and `after_json` showing the new branch's data (`before_json` should be null since this is a CREATE)
- [ ] Refresh the page after creating — confirm the branch persisted (not just an optimistic UI update that didn't actually save)
- [ ] Confirm Admin and Regional User roles cannot see or trigger this button once role-based access exists (note: this check is deferred until roles are built — see Section 5 — but the component should already check role and hide itself, not just rely on hidden navigation)

---

## 3. Branch Management — Excel Bulk Upload with Conflict Resolution

**Location:** Same Branches page, "Upload Excel" button next to "Add Branch." Super Admin only. This is the most complex remaining frontend feature — build it carefully, in stages.

### Core principle — read this before building anything
**Nothing is written to the database until Super Admin explicitly clicks a final confirm action.** The upload step is read-only analysis; the database is only touched after human review. This mirrors the same caution already applied to the guarded Data Reset feature in Settings.

### Step A — File upload and parsing
- Accept `.xlsx` upload
- Backend validates the file has the minimum required columns present (Branch Code, Branch Name at minimum) — if not, fail immediately with a clear message naming which columns are missing, don't attempt row processing
- Parse all rows into a normalized in-memory structure (don't write anything yet)

### Step B — Comparison against the database (read-only)
For each parsed row, classify into exactly one of four states:

| State | Condition |
|---|---|
| **NEW** (green) | `branch_code` (trimmed, case-normalized) does not exist in `branch` table |
| **UPDATE** (yellow) | `branch_code` exists, and at least one field differs from the DB record |
| **NO CHANGE** (gray/white) | `branch_code` exists, all fields match exactly |
| **NEEDS ATTENTION** (red) | Any of: missing required field; Area/Region/City name doesn't match any existing record by name; duplicate `branch_code` within the uploaded file itself; sub-branch (branch_code has a letter suffix, e.g. `102A`) whose inferred parent branch_code doesn't exist in DB or elsewhere in this same file |

**Important constraint:** Area/Region/City matching must be **exact lookup against existing records only** — if "Wah" doesn't match "Area Wah" exactly, this is a NEEDS ATTENTION case requiring the user to manually pick the correct existing Area from a dropdown. **Do not auto-create new Area/Region/City records from free text under any circumstance** — this has caused real data duplication problems earlier in this project (e.g. "IB South" vs "South Region-II" naming drift) and must not be repeated here.

### Step C — Preview screen UI

**Summary line at top:** "{N} new branches · {N} updates · {N} need attention · {N} unchanged" — plain language, always visible.

**Green lane (NEW):**
- List view, no per-row decision required (there's nothing to conflict with)
- Single bulk action: "Add all {N} new branches" — one click commits all of them
- Still allow expanding any individual row to see its full data before bulk-confirming, but don't require it

**Yellow lane (UPDATE) — GitHub-merge-conflict-style side-by-side, simplified:**
- One card per conflicting branch
- **Only show fields that actually differ** — if 8 fields match and 2 differ, show only those 2, not all 10 (keeps each conflict short and focused)
- Two-column layout per differing field: "Current (Database)" vs "Incoming (Excel)" with a radio button or toggle to pick which value wins
- **Database value is the pre-selected default** for every field (matches the pattern established throughout this project: DB has consistently been the more reliable source when conflicts were found)
- Fields that match should NOT have a radio button — show as plain confirmed text, no decision needed for non-conflicting fields

**Red lane (NEEDS ATTENTION) — distinct from yellow, this is missing information, not a choice between two valid options:**
- Plain-language explanation per row of *why* it's flagged (e.g. "We couldn't match the Area 'Wah' to anything in our system — please select the correct one below" / "Parent branch 813 not found — this row cannot be added until its parent exists")
- Where resolvable (e.g. Area mismatch), show a dropdown of all real existing Areas for the user to pick the correct match
- Where not resolvable in-app (e.g. missing parent branch), show the explanation with no fake "pick one" UI — just a clear skip/exclude state
- Each red row, once resolved (a dropdown selection made), should move out of the red lane into yellow or green as appropriate — live re-classification, not a static one-time judgment

**No jargon anywhere:** "Branch Code" not `branch_code`, plain-English explanations not error codes, consistent with how every other screen in this app already labels things.

### Step D — Final confirmation (commit gate)
- "Confirm and Import" button is **disabled** with a clear reason shown ("Resolve the 3 highlighted rows first") until zero rows remain in the red lane
- Clicking it shows one last plain-language summary modal: "You're about to add {N} new branches and update {N} existing ones. This cannot be automatically undone." — require explicit confirmation, consistent with the guarded pattern used for Data Reset
- Only then does the backend actually write: each insert/update wrapped in the same transaction-safety pattern as `PUT /branches/{id}`, each writing a corresponding `audit_log` entry tagged as originating from a bulk import (so it's distinguishable from a manual single edit later)

### Step E — Import report
- After commit, show a clear final report: how many succeeded, how many were skipped and why (if anything failed partway through — handle this gracefully, don't leave the DB in a half-committed state for that row)
- This report should be viewable again later if needed — consider whether this warrants its own small record, or whether the `audit_log` entries are sufficient for this (your call on cleanest implementation, but the user should be able to answer "what did that last upload actually do" after the fact)

### Backend work needed
- `POST /branches/bulk-upload/preview` — accepts the file, returns the classified preview data (NEW/UPDATE/NO CHANGE/NEEDS ATTENTION), writes nothing
- `POST /branches/bulk-upload/commit` — accepts the resolved/confirmed row data from the frontend, performs the actual inserts/updates in a single transaction (or per-row transactions with clear partial-failure handling — pick one and document why), writes `audit_log` entries

### Testing
- [ ] Upload a file with only genuinely new branches — confirm all classify as green, bulk-add works, all appear in DB after confirm
- [ ] Upload a file where some existing branches have a changed Branch Name only — confirm only that field shows as a yellow conflict, all other matching fields show as plain text with no decision needed
- [ ] Upload a file with an Area name that doesn't match anything ("Wah" vs "Area Wah") — confirm it lands in red, confirm picking the correct Area from the dropdown moves it out of red
- [ ] Upload a file with a duplicate branch_code appearing twice in the same file — confirm both instances are flagged, not silently processed
- [ ] Upload a file with a sub-branch code (e.g. `999Z`) whose parent (`999`) doesn't exist anywhere — confirm it's flagged red with a clear explanation, confirm it cannot be force-added
- [ ] Confirm the "Confirm and Import" button is genuinely disabled while any red rows remain, and becomes enabled only once all are resolved
- [ ] Run a full import with a mix of green/yellow/red, resolve everything, commit — confirm only the resolved rows actually wrote to the DB, confirm `audit_log` has one entry per affected branch, confirm the import report accurately reflects what happened
- [ ] Refresh the Branches page after a bulk import — confirm all changes persisted correctly, not just reflected in a stale frontend state
- [ ] Confirm no new Area/Region/City records were created anywhere in the database as a side effect of this entire test — this is the single most important check given why this constraint exists

---

## 4. Reports Screen

**Status:** Not started. Backend endpoints (`POST /reports/generate`, DISCO summary) don't exist yet.

### Scope
- DISCO-filtered report download (per the bank's email request)
- DISCO summary report — total bill count per DISCO (e.g. "IESCO: 45 bills, LESCO: 38 bills")
- Export to PDF and/or Excel

### Testing
- [ ] Generate a report filtered to one DISCO — confirm only that DISCO's data appears
- [ ] Generate a DISCO summary report — confirm counts match a manual `SELECT COUNT(*) ... GROUP BY provider_id` query against the real DB
- [ ] Download both PDF and Excel formats — confirm both open correctly and contain accurate data
- [ ] Generate a report with no matching data (e.g. a DISCO filter with zero bills) — confirm a clean empty state, not a broken file

---

## 5. Role-Based Access — Admin and Regional User

**Status:** Not started. Currently only Super Admin exists. Reference: the User Rights Document already defines the full permission matrix — build against that, don't re-derive it from scratch.

### Backend
- Add `role` ENUM (`SUPER_ADMIN`, `ADMIN`, `REGIONAL_USER`) to `admin_user`
- Add nullable `region_id` FK to `admin_user` (NULL for Super Admin/Admin, required for Regional User)
- Build a permission-checking FastAPI dependency enforcing the full matrix from the Rights Document
- Enforce region-scoping at the **query level** for Regional User on bills, branches, accounts, alerts, reports — not just hidden in the UI (a Regional User must not be able to fetch another region's bill even by guessing an ID directly via the API)
- Build forced password reset flow: Admin can trigger a reset for a Regional User, which generates a temporary password and forces a change on next login — Admin must never see or set the actual ongoing password

### Frontend
- Login/session must carry the user's role and region
- Every existing screen needs to respect role restrictions: hide Audit Logs, Settings, branch/account edit, and the new Add Branch / Upload Excel features from anyone who isn't Super Admin (per the Rights Document matrix)
- Regional User's Dashboard/Bills/Branches/Accounts views must be pre-filtered to their `region_id` automatically, not require them to manually select their own region every time

### Testing
- [ ] Create one Admin and one Regional User account, confirm their `role` and `region_id` save correctly
- [ ] Log in as Regional User — confirm Dashboard/Bills/Branches/Accounts show ONLY their region's data automatically
- [ ] As Regional User, attempt to fetch a bill belonging to a different region by directly calling the API with that bill's ID — confirm this is rejected at the backend, not just hidden in the UI
- [ ] As Admin, confirm Audit Logs, Settings, and Add Branch/Upload Excel are not visible or reachable
- [ ] As Admin, confirm you CAN approve a new Regional User sign-up but CANNOT approve a new Admin sign-up
- [ ] Trigger a forced password reset for a Regional User as Admin — confirm Admin never sees the actual new password the user sets, only that a reset was issued
- [ ] Confirm every action taken by Admin/Regional User still writes to `audit_log` correctly with the right actor and role context

---

## 6. User Management Screens

**Status:** Not started. Depends on Section 5 being built first.

### Scope
- Approve/reject pending sign-up requests (tied to the "Request Access" flow already built on the Login page's sliding panel — that currently just shows a static success message; this is where those requests actually need to land)
- Force password reset action (UI for the backend capability built in Section 5)
- Suspend/deactivate a user account

### Testing
- [ ] Submit a "Request Access" form from the Login page — confirm it actually creates a reviewable request, not just a UI success message with nothing behind it
- [ ] As Super Admin, approve a pending Admin request — confirm the account becomes usable and has the correct role
- [ ] As Admin, approve a pending Regional User request — confirm correct role and region assignment
- [ ] Suspend a user — confirm they can no longer log in, and confirm this is reflected in `audit_log`

---

## 7. Scraping / Job Monitor Screen

**Status:** Not started.

### Scope
- View `scrape_job` / `scrape_attempt` status across all accounts
- Success/failure rates per provider
- Manual retry trigger for a failed job

### Testing
- [ ] Confirm the screen shows real, current scrape_job data matching what's actually in the DB
- [ ] Trigger a manual retry for a failed job — confirm it actually re-queues through Celery and updates status correctly
- [ ] Confirm failure rates shown match a manual count query against real data

---

## 8. Settings Screen + Guarded Data Reset

**Status:** Not started. Data Reset specifically must follow the re-authentication pattern already agreed earlier in this project — password re-entry required immediately before the action, Super Admin only, scoped to wiping `bill`, `bill_status_history`, `scrape_job`, `scrape_attempt` only (never `branch`, `utility_account`, `utility_provider`, `admin_user`, or `audit_log`).

### Testing
- [ ] Attempt Data Reset without re-entering password — confirm it's blocked
- [ ] Complete a Data Reset with correct password — confirm only the intended tables were cleared, confirm branch/account/provider/admin/audit data is untouched
- [ ] Confirm the reset action itself writes one `audit_log` entry before the relevant tables are cleared

---

## 9. Celery Beat — Activate Monthly Auto-Scheduling

**Status:** Designed, not activated. Currently manual-trigger only.

### Testing
- [ ] Confirm `create_monthly_jobs` and `retry_pending_jobs` are correctly registered in the Beat schedule
- [ ] Simulate or wait for the 1st-of-month trigger (or manually invoke the task once) — confirm it creates jobs for all active accounts, not a subset
- [ ] Confirm `mark_overdue_bills` and `run_alert_checks` nightly tasks are both running and producing correct results when checked the next day

---

## 10. Remaining Scrapers (no accounts yet — lowest priority)

**Status:** Deferred until real accounts exist for these providers: SNGPL, SSGC, NTC, Nayatel, WAPDA, AJKESCO, GBESCO.

### Testing (when accounts eventually exist)
- [ ] Re-run the same verification pattern used for every other provider: confirmed test case → live parser test → full `scrape_account` pipeline test → DB verification

---

## Build order recommendation

1. PTCL fix (finish what's in progress)
2. Add Branch (simple, small, unblocks nothing else but is quick)
3. Excel Bulk Upload (complex — do this carefully, it's the riskiest write-path feature in the app)
4. Role-Based Access (unlocks User Management and proper multi-user testing)
5. User Management
6. Reports
7. Job Monitor
8. Settings + Data Reset
9. Beat scheduling activation
10. Remaining scrapers, whenever their accounts arrive
