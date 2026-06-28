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

**Status:** ✅ DONE

---

## 3. Branch Management — Excel Bulk Upload with Conflict Resolution

**Status:** ✅ DONE — Preview-before-commit bulk upload built for both branches and accounts. File size (10 MB) and magic-byte XLSX validation added.

---

## 4. Reports Screen

**Status:** ✅ DONE — `/reports/` router built. On-demand generation, Excel and PDF export, per-DISCO summary.

---

## 5. Role-Based Access — Admin and Regional User

**Status:** ✅ DONE

- `admin_user` table has `role` ENUM (SUPER_ADMIN, ADMIN, REGIONAL_USER) and nullable `region_id`
- `get_region_scope()` dependency enforces region filtering at query level for REGIONAL_USER
- `require_admin_or_above` and `get_current_admin` dependencies enforce mutation restrictions
- Region scope enforced on bills, accounts, branches, alerts — not just hidden in the UI
- Forced password reset flow: `must_change_password` flag set by Admin; user must change on first login

---

## 6. User Management Screens

**Status:** ✅ DONE — `/users/` router built. List users, approve/reject sign-up requests, deactivate accounts, force-reset passwords.

---

## 7. Scraping / Job Monitor Screen

**Status:** ✅ DONE — `/scraping/` router includes job list, per-provider stats, and manual retry trigger.

---

## 8. Settings Screen + Guarded Data Reset

**Status:** Built (guarded data reset behind `/admin/` router, password re-authentication required, SUPER_ADMIN only). Settings screen exists in frontend.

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
2. ~~Add Branch~~ ✅ Done
3. ~~Excel Bulk Upload~~ ✅ Done
4. ~~Role-Based Access~~ ✅ Done
5. ~~User Management~~ ✅ Done
6. ~~Reports~~ ✅ Done
7. ~~Job Monitor~~ ✅ Done
8. Settings + Data Reset (partially done — verify testing checklist above)
9. Beat scheduling activation
10. Remaining scrapers, whenever their accounts arrive