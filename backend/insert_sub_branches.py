"""
insert_sub_branches.py
======================
Inserts sub-branches (e.g. 102A, 28B) from Excel into the branch table.

Rules:
- Skips if branch_code already exists (no duplicates)
- Copies area_id, city_id, region, bank_group, banking_type from parent branch
- Uses branch_name and address from Excel (these differ from parent)
- banking_type taken from Excel (Conventional/Islamic)

USAGE
-----
  python insert_sub_branches.py
"""

import re
import openpyxl
import mysql.connector

# ── CONFIGURE THESE ───────────────────────────────────────────────────────────
EXCEL_FILE  = "pending_acccounts.xlsx"
SHEET_NAME  = "AKBL Branch Network-2025"
DATA_FROM   = 4
DB_CONFIG = {
    "host":     "localhost",
    "user":     "your_db_user",       # ← change this
    "password": "your_db_password",   # ← change this
    "database": "billtracker",
}
# ─────────────────────────────────────────────────────────────────────────────

BRANCH_CODE_COL = 1
BRANCH_NAME_COL = 3
AREA_COL        = 4
REGION_COL      = 5
CONV_ISL_COL    = 9
CITY_COL        = 10
ADDRESS_COL     = 19


def extract_parent_code(code):
    parent = re.sub(r'[a-zA-Z]', '', str(code)).strip('-').strip()
    return parent if parent else None


def main():
    print(f"Opening {EXCEL_FILE} ...")
    wb = openpyxl.load_workbook(EXCEL_FILE, read_only=True, data_only=True)
    ws = wb[SHEET_NAME]

    # Read all sub-branches from Excel
    sub_branches = []
    for row in ws.iter_rows(min_row=DATA_FROM, values_only=True):
        if not row[0]:
            continue
        bc = row[BRANCH_CODE_COL]
        if bc is None:
            continue
        bc_str = str(bc).strip()
        if not bc_str or bc_str.lower() == 'none':
            continue

        # Only sub-branches (codes with letters)
        if not re.search(r'[a-zA-Z]', bc_str):
            continue

        parent_code = extract_parent_code(bc_str)
        if not parent_code:
            continue

        # banking_type from Excel
        type_raw = str(row[CONV_ISL_COL]).strip().upper() if row[CONV_ISL_COL] else "CONVENTIONAL"
        banking_type = "ISLAMIC" if "ISL" in type_raw else "CONVENTIONAL"

        sub_branches.append({
            "sub_code":    bc_str,
            "parent_code": parent_code,
            "branch_name": str(row[BRANCH_NAME_COL]).strip() if row[BRANCH_NAME_COL] else "",
            "address":     str(row[ADDRESS_COL]).strip() if row[ADDRESS_COL] else None,
            "banking_type": banking_type,
        })

    wb.close()
    print(f"Found {len(sub_branches)} sub-branches in Excel\n")

    # Connect to DB
    print("Connecting to database ...")
    conn = mysql.connector.connect(**DB_CONFIG)
    cur = conn.cursor(dictionary=True)

    # Load all existing branch codes (for duplicate check)
    cur.execute("SELECT branch_code FROM branch")
    existing_codes = {str(row['branch_code']).strip() for row in cur.fetchall()}

    # Load all parent branches with area_id, city_id, bank_group
    cur.execute("""
        SELECT branch_code, branch_id, area_id, city_id, bank_group
        FROM branch
    """)
    parent_map = {str(row['branch_code']).strip(): row for row in cur.fetchall()}

    inserted = 0
    skipped_duplicate = 0
    skipped_no_parent = 0

    for sb in sub_branches:
        # Skip if already in DB
        if sb['sub_code'] in existing_codes:
            skipped_duplicate += 1
            continue

        # Find parent branch
        parent = parent_map.get(sb['parent_code'])
        if not parent:
            print(f"  [WARN] Parent '{sb['parent_code']}' not found for sub-branch '{sb['sub_code']}' — skipping")
            skipped_no_parent += 1
            continue

        # Insert sub-branch — copy area_id, city_id, bank_group from parent
        # Use name, address, banking_type from Excel
        cur.execute("""
            INSERT INTO branch
                (branch_code, branch_name, area_id, city_id,
                 address, bank_group, banking_type, is_active)
            VALUES (%s, %s, %s, %s, %s, %s, %s, TRUE)
        """, (
            sb['sub_code'],
            sb['branch_name'],
            parent['area_id'],
            parent['city_id'],
            sb['address'] if sb['address'] else None,
            parent['bank_group'],
            sb['banking_type'],
        ))

        # Add to local cache so in-file duplicates are caught
        existing_codes.add(sb['sub_code'])
        inserted += 1
        print(f"  [INSERT] {sb['sub_code']} — {sb['branch_name']}")

    conn.commit()
    cur.close()
    conn.close()

    print(f"""
════════════════════════════════════════
SUMMARY
════════════════════════════════════════
Sub-branches inserted  : {inserted}
Skipped (duplicate)    : {skipped_duplicate}
Skipped (no parent)    : {skipped_no_parent}
════════════════════════════════════════
""")


if __name__ == "__main__":
    main()
