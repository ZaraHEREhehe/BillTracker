# BillTracker — Deployment Checklist

## ✅ Code is Production-Ready

### Frontend
- ✅ Accounts page fully redesigned with branch columns (code, area, region, type)
- ✅ Utility type badge merged with provider display
- ✅ Bills filter removed; only valuable filters remain (Provider, Cycle, Scrape Health, Active)
- ✅ Building icon (fa-building) used for Accounts navigation
- ✅ Network tab removed (Branches merged into Accounts)
- ✅ Retry button added to Accounts table for failed scrapes
- ✅ "Add Data" merged modal for adding accounts or branches (with tab switcher)
- ✅ Search capability added to:
  - Provider selector in Add Account modal
  - Region & Area selectors in Add Branch modal
- ✅ Scraping Monitor cards unified with Dashboard KpiCard component
- ✅ All "DISCO" references renamed to "Utility Provider"
- ✅ CSS cursor fixes applied (normal cursor on inputs, not oversized I-beam)
- ✅ Frontend builds successfully with zero errors

### Backend
- ✅ Migration 012 applied: added `parent_branch_id` column, removed `city_id` column
- ✅ Branch network data fully migrated:
  - 16 new regions created
  - 56 new areas created
  - 751 branches updated
  - 40 new branches inserted
  - 1 branch recoded (8D → 8B)
  - 1 branch renamed (Ghanche → Ghanche Khaplu)
  - 66 sub-branches linked to parent branches
  - 1 orphan branch removed
- ✅ Scrape job max_attempts bug fixed (default now 25, not 3)
- ✅ All city removal from branch APIs completed
- ✅ Backend imports cleanly, no schema errors

### Database
- ✅ Migration backup available: `backend/backup_before_branch_migration_20260717_162950.sql`
- ✅ City concept fully removed from branch tables
- ✅ Region scoping correctly enforces access control (REGIONAL_USER with region_id=NULL will get 403)
- ✅ All historical data preserved; no bill data lost

### Documentation
- ✅ README updated with complete Docker setup instructions
- ✅ Scheduler and bill processing flow documented
- ✅ Scrape job retry logic documented
- ✅ Bill status transitions documented
- ✅ Production deployment considerations outlined

### Cleanup
- ✅ Deleted: `frontend/src/pages/Branches/` folder (merged into Accounts)
- ✅ Deleted: Migration artifacts (CSVs, old backups)
- ✅ Deleted: One-time migration script (`apply_branch_network.py`)
- ✅ Deleted: Migration 011 (max_attempts fix—already applied to DB)
- ✅ Kept: Migration 012 schema archive
- ✅ Repository is clean; no test/debug files

---

## 🚀 Ready to Deploy

### First-Time Setup (via Docker Compose)

1. **Copy environment template:**
   ```bash
   cp .env.docker.example .env.docker
   ```

2. **Edit .env.docker with your credentials:**
   - DB_PASSWORD (change from default)
   - JWT_SECRET (32+ character random string)
   - SMTP credentials (for alerts)

3. **Build and start containers:**
   ```bash
   docker-compose up -d
   ```

4. **Initialize database:**
   ```bash
   docker-compose exec backend alembic upgrade head
   ```

5. **Create super admin user:**
   ```bash
   docker-compose exec backend python -c "
   from app.db.session import SessionLocal
   from app.db.models.system import AdminUser
   from app.utils.security import hash_password
   
   db = SessionLocal()
   admin = AdminUser(
       username='admin',
       email='admin@example.com',
       password_hash=hash_password('TempPassword123!'),
       role='SUPER_ADMIN',
       force_password_reset=True
   )
   db.add(admin)
   db.commit()
   print('Admin created. Will force password reset on first login.')
   "
   ```

6. **Access the app:**
   - Frontend: `http://localhost:3000`
   - API: `http://localhost:8000`
   - Admin login: username `admin`, password from step 5

---

## ⚠️ Known State After Migration

### Affected Users
5 regional users have `region_id = NULL` and will receive HTTP 403 "No region assigned" until reassigned by admin:
- ZaraNoor
- noor
- zaraWIWi
- faf
- zainab

**Action:** Admin must reassign these users to one of the 16 new regions before they can access the app.

### No Data Loss
- All 407 bills are intact
- All 791 branches preserved
- All 1092 utility accounts linked correctly
- No bill history lost

---

## 📋 Sanity Checks Before Going Live

- [ ] Database restore from backup: confirm migration 012 (parent_branch_id, drop city_id) was applied
- [ ] Scrape job with max_attempts=25: confirm fix was applied
- [ ] Regional users: all 5 have region_id assigned to one of 16 new regions
- [ ] Frontend: "Add Data" button opens modal with Account/Branch tabs
- [ ] Provider search works in Add Account modal
- [ ] Region/Area search works in Add Branch modal
- [ ] Accounts table shows: Branch, Consumer No., Location & Code, Type, Bills, Scrape Health, Actions
- [ ] Retry button visible for FAILED/RETRYING scrapes
- [ ] Navigation shows only Dashboard and Accounts (no Branches or Network tabs)
- [ ] Building icon (fa-building) shown for Accounts nav item
- [ ] All references to "DISCO" renamed to "Utility Provider" (search entire UI)
- [ ] Sidebar collapses/expands without errors
- [ ] Cursor appears normal on search inputs (no oversized I-beam)

---

## 📞 Support

For any deployment issues:
1. Check Docker logs: `docker-compose logs -f backend`
2. Check frontend console for errors (browser DevTools)
3. Verify .env.docker is sourced correctly
4. Confirm MySQL is running and accessible
5. Check Redis is available for rate limiting

