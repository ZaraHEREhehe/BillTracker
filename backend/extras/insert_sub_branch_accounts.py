"""
insert_sub_branch_accounts.py
==============================
Inserts utility accounts for sub-branches (branch codes with letters)
from the Pending_Branches Excel file into the utility_account table.

Rules:
- Sub-branch must exist in branch table (run insert_sub_branches.py first)
- Skips if (provider_id + consumer_no) already exists (no duplicates)
- Updates reference_no if account exists but ref changed

USAGE
-----
  python insert_sub_branch_accounts.py
"""

import re
import openpyxl
import mysql.connector

# ── CONFIGURE THESE ───────────────────────────────────────────────────────────
EXCEL_FILE = "Pending_Branches_-_Askari_Bank_Limited.xlsx"
DB_CONFIG = {
    "host":     "localhost",
    "user":     "your_db_user",       # ← change this
    "password": "your_db_password",   # ← change this
    "database": "billtracker",
}
# ─────────────────────────────────────────────────────────────────────────────

SKIP_SHEETS = {"NA ", "GVMetadata"}

# Sheet → provider NTN
SHEET_NTN_MAP = {
    "IESCO":      "2748840-3",
    "HAZECO":     "B577072-1",
    "PESCO":      "2228080-4",
    "FESCO":      "3048930-0",
    "MEPCO":      "3011207-9",
    "GEPCO":      "2972920-3",
    "LESCO":      "3041094-7",
    "HESCO":      "3016682-9",
    "QESCO":      "3044052-1",
    "SEPCO":      "3801689-3",
    "K-Electric": "1543137-1",
}


def clean_str(value):
    if value is None:
        return None
    s = str(value).strip()
    return s if s and s.lower() not in ('none', '-', '') else None


def get_cols(headers):
    """Find branch_code, consumer_no, reference_no column indices."""
    bc_col = cn_col = rn_col = None
    for i, h in enumerate(headers):
        h = str(h).strip() if h else ''
        if ('BRANCH' in h.upper() and 'CODE' in h.upper()) or h == 'Branch Code':
            bc_col = i
        elif 'Consumer No' in h:
            cn_col = i
        elif 'Reference No' in h:
            rn_col = i
    return bc_col, cn_col, rn_col


def main():
    print(f"Opening {EXCEL_FILE} ...")
    wb = openpyxl.load_workbook(EXCEL_FILE, read_only=True, data_only=True)

    print("Connecting to database ...")
    conn = mysql.connector.connect(**DB_CONFIG)
    cur = conn.cursor()

    # Load provider NTN → provider_id
    cur.execute("SELECT provider_id, ntn FROM utility_provider")
    ntn_to_id = {row[1]: row[0] for row in cur.fetchall()}

    # Load all branch codes → branch_id
    cur.execute("SELECT branch_id, branch_code FROM branch")
    branch_map = {str(row[1]).strip(): row[0] for row in cur.fetchall()}

    # Load existing utility accounts: (provider_id, consumer_no) → (account_id, reference_no)
    cur.execute("SELECT account_id, provider_id, consumer_no, reference_no FROM utility_account")
    existing = {}
    for row in cur.fetchall():
        existing[(row[1], row[2])] = (row[0], row[3])

    inserted = updated = skipped_dup = skipped_no_branch = skipped_no_provider = 0

    for sheet_name in wb.sheetnames:
        if sheet_name in SKIP_SHEETS:
            continue

        ntn = SHEET_NTN_MAP.get(sheet_name)
        if not ntn:
            continue
        provider_id = ntn_to_id.get(ntn)
        if not provider_id:
            continue

        ws = wb[sheet_name]
        rows = list(ws.iter_rows(min_row=1, values_only=True))
        if not rows:
            continue

        headers = rows[0]
        bc_col, cn_col, rn_col = get_cols(headers)
        if bc_col is None or cn_col is None:
            continue

        for row in rows[1:]:
            if not any(v for v in row):
                continue

            bc_raw = row[bc_col]
            if bc_raw is None:
                continue
            bc_str = str(bc_raw).strip()

            # Only process sub-branches (codes with letters)
            if not re.search(r'[a-zA-Z]', bc_str):
                continue

            consumer_no  = clean_str(row[cn_col])
            reference_no = clean_str(row[rn_col]) if rn_col else None

            if not consumer_no:
                continue

            # Find branch_id for this sub-branch
            branch_id = branch_map.get(bc_str)
            if not branch_id:
                print(f"  [WARN] Sub-branch '{bc_str}' not in DB — run insert_sub_branches.py first")
                skipped_no_branch += 1
                continue

            key = (provider_id, consumer_no)

            if key in existing:
                # Check if reference_no changed
                account_id, existing_ref = existing[key]
                existing_ref_clean = existing_ref.strip() if existing_ref else None
                new_ref_clean = reference_no.strip() if reference_no else None
                if existing_ref_clean != new_ref_clean:
                    cur.execute(
                        "UPDATE utility_account SET reference_no = %s WHERE account_id = %s",
                        (reference_no, account_id)
                    )
                    print(f"  [UPDATE] {bc_str} ({sheet_name}): ref updated")
                    updated += 1
                else:
                    skipped_dup += 1
            else:
                # Insert new account
                cur.execute("""
                    INSERT INTO utility_account
                        (branch_id, provider_id, consumer_no, reference_no, billing_cycle)
                    VALUES (%s, %s, %s, %s, 'MONTHLY')
                """, (branch_id, provider_id, consumer_no, reference_no))
                existing[key] = (cur.lastrowid, reference_no)
                print(f"  [INSERT] {bc_str} ({sheet_name}) — {consumer_no}")
                inserted += 1

    conn.commit()
    cur.close()
    conn.close()
    wb.close()

    print(f"""
════════════════════════════════════════
SUMMARY
════════════════════════════════════════
Accounts inserted      : {inserted}
Reference nos updated  : {updated}
Skipped (duplicate)    : {skipped_dup}
Skipped (no branch)    : {skipped_no_branch}
════════════════════════════════════════
""")


if __name__ == "__main__":
    main()
