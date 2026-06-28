"""
check_ptcl_branches.py
=======================
Reads ptcl_branches.xlsx (Sheet1, headers on row 1, data from row 2)
and reports which branch codes are NOT in the billtracker database.

READ-ONLY — does NOT insert or modify anything in the database.

USAGE
-----
  pip install openpyxl mysql-connector-python
  python check_ptcl_branches.py
"""

import os
import openpyxl
import mysql.connector

# ── CONFIGURE THESE ───────────────────────────────────────────────────────────
EXCEL_FILE  = "ptcl_branches.xlsx"
SHEET_NAME  = "Sheet1"
HEADER_ROW  = 1    # headers are on row 1
DATA_FROM   = 2    # data starts from row 2
DB_CONFIG = {
    "host":     os.environ.get("DB_HOST", "localhost"),
    "user":     os.environ.get("DB_USER", "root"),
    "password": os.environ.get("DB_PASSWORD", ""),
    "database": os.environ.get("DB_NAME", "billtracker"),
}
# ─────────────────────────────────────────────────────────────────────────────

# Column indices (same layout confirmed as the earlier Branches_Mapping file)
# [0]=S.No, [1]=Branch Code, [3]=Branch Name, [4]=Area, [5]=Region,
# [9]=Islamic/Conventional, [10]=City
BRANCH_CODE_COL = 1
BRANCH_NAME_COL = 3
AREA_COL        = 4
REGION_COL      = 5
CONV_ISL_COL    = 9
CITY_COL        = 10


def main():
    print(f"Opening {EXCEL_FILE} ...")
    wb = openpyxl.load_workbook(EXCEL_FILE, read_only=True, data_only=True)
    ws = wb[SHEET_NAME]

    # Read all branch codes from Excel
    excel_branches = []
    for row in ws.iter_rows(min_row=DATA_FROM, values_only=True):
        if row[0] is None:
            continue

        bc = row[BRANCH_CODE_COL]
        if bc is None:
            continue

        bc_str = str(bc).strip()
        if not bc_str or bc_str.lower() == 'none':
            continue

        excel_branches.append({
            "branch_code": bc_str,
            "branch_name": str(row[BRANCH_NAME_COL]).strip() if row[BRANCH_NAME_COL] else "",
            "area":        str(row[AREA_COL]).strip() if row[AREA_COL] else "",
            "region":      str(row[REGION_COL]).strip() if row[REGION_COL] else "",
            "city":        str(row[CITY_COL]).strip() if row[CITY_COL] else "",
            "type":        str(row[CONV_ISL_COL]).strip() if row[CONV_ISL_COL] else "",
        })

    wb.close()
    print(f"Found {len(excel_branches)} branches in Excel\n")

    # Connect to DB and load existing branch codes
    print("Connecting to database ...")
    conn = mysql.connector.connect(**DB_CONFIG)
    cur = conn.cursor()
    cur.execute("SELECT branch_code FROM branch")
    db_branch_codes = {str(row[0]).strip() for row in cur.fetchall()}
    cur.close()
    conn.close()
    print(f"Found {len(db_branch_codes)} branches in database\n")

    # Find missing vs already-existing branches
    missing = [b for b in excel_branches if b["branch_code"] not in db_branch_codes]
    found   = [b for b in excel_branches if b["branch_code"] in db_branch_codes]

    # ── REPORT ────────────────────────────────────────────────────────────────
    print("=" * 70)
    print(f"BRANCHES IN EXCEL BUT NOT IN DATABASE ({len(missing)} missing)")
    print("=" * 70)

    if missing:
        print(f"{'Code':<10} {'Branch Name':<40} {'City':<20} {'Type'}")
        print("-" * 85)
        for b in missing:
            print(f"{b['branch_code']:<10} {b['branch_name'][:39]:<40} "
                  f"{b['city'][:19]:<20} {b['type']}")
    else:
        print("None — all branches in Excel are already in the database.")

    print()
    print("=" * 70)
    print("SUMMARY")
    print("=" * 70)
    print(f"Total in Excel        : {len(excel_branches)}")
    print(f"Already in DB         : {len(found)}")
    print(f"Missing from DB       : {len(missing)}")

    if missing:
        print("\nMissing branch codes:")
        print(", ".join(b['branch_code'] for b in missing))


if __name__ == "__main__":
    main()
