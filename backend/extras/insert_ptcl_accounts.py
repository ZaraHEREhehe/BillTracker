"""
insert_ptcl_accounts.py
=========================
Creates utility_account rows for PTCL, using:
    - Branch Manager Contact #            (Excel col)  -> consumer_no
    - Branch Operation Manager Contact #   (Excel col)  -> reference_no

Scraper note: try reference_no (Ops Manager's number) FIRST since that's the
one confirmed working on the PTCL portal — fall back to consumer_no
(Manager's number) if that fails. This script only sets the data; the
scraper itself implements the try-order.

Rules applied (per review with supervisor):
    - branch_code is the join key between Excel and DB
    - For any DIFFERING field (name, area, region, banking_type, address),
      the DATABASE value is treated as authoritative — Excel is only used
      for the new PTCL contact numbers, nothing else
    - Branch 293 is EXCLUDED — its name/address in Excel refers to a
      genuinely different physical branch than what the DB has under that
      branch_code (data mismatch, not a cosmetic difference) — flagged for
      manual review, not auto-inserted
    - Skips branches with no usable number in EITHER contact column
    - Skips (provider_id, consumer_no) pairs that already exist — no dupes

READ-ONLY CHECK FIRST, then INSERTS. Prints before/after utility_account
count for PTCL.

USAGE
-----
  pip install openpyxl mysql-connector-python
  python insert_ptcl_accounts.py
"""

import os
import re
import openpyxl
import mysql.connector

# ── CONFIGURE THESE ───────────────────────────────────────────────────────────
EXCEL_FILE = "ptcl_branches.xlsx"
SHEET_NAME = "Sheet1"
DATA_FROM  = 2
DB_CONFIG = {
    "host":     os.environ.get("DB_HOST", "localhost"),
    "user":     os.environ.get("DB_USER", "root"),
    "password": os.environ.get("DB_PASSWORD", ""),
    "database": os.environ.get("DB_NAME", "billtracker"),
}
PTCL_NTN = "0801599-6"   # confirm this matches your utility_provider.ntn for PTCL

# Branch codes to exclude due to confirmed name/address mismatch with DB
EXCLUDED_BRANCH_CODES = {"293"}
# ─────────────────────────────────────────────────────────────────────────────

BRANCH_CODE_COL    = 1
MANAGER_CONTACT_COL     = 17   # -> consumer_no
OPS_MANAGER_CONTACT_COL = 18   # -> reference_no

KNOWN_AREA_CODES = {
    '021', '042', '051', '091', '081', '061', '071', '022', '041', '052', '055',
    '062', '068', '048', '049', '047', '044', '045', '046', '053', '054', '056',
    '057', '058', '063', '064', '065', '066', '067', '069', '072', '073', '074',
    '075', '076', '077', '078', '082', '083', '085', '092', '093',
    '0992', '0937', '0826', '05827', '0314',
}


def split_area_and_number(raw):
    """Same tested parser used in extract_ptcl_numbers.py."""
    if not raw:
        return None, None
    raw = str(raw).strip()
    if not raw:
        return None, None

    first_chunk = re.split(r'[,/]|\s{1,}(?=\(?\d{2,5}\)?\s*-)', raw)[0].strip()
    first_chunk = first_chunk.replace('(', '').replace(')', '')
    first_chunk = re.sub(r'\s*-\s*', '-', first_chunk)
    first_chunk = re.sub(r'^(\d{2,5})\s+(\d{5,9})$', r'\1-\2', first_chunk)

    if '-' in first_chunk:
        parts = first_chunk.split('-')
        parts = [p.strip() for p in parts if p.strip()]
        if len(parts) >= 2 and parts[0].isdigit() and parts[1].isdigit():
            return parts[0], parts[1]
        return None, None

    if first_chunk.isdigit():
        for area_len in (5, 4, 3, 2):
            area = first_chunk[:area_len]
            tel = first_chunk[area_len:]
            if area in KNOWN_AREA_CODES and len(tel) in (6, 7, 8):
                return area, tel

    return None, None


def full_number(area_code, telephone_no):
    """Combine into one string for storage, e.g. '051-9273177'."""
    if not area_code or not telephone_no:
        return None
    return f"{area_code}-{telephone_no}"


def main():
    print(f"Opening {EXCEL_FILE} ...")
    wb = openpyxl.load_workbook(EXCEL_FILE, read_only=True, data_only=True)
    ws = wb[SHEET_NAME]

    rows = []
    for row in ws.iter_rows(min_row=DATA_FROM, values_only=True):
        if row[0] is None:
            continue
        bc = row[BRANCH_CODE_COL]
        if bc is None:
            continue
        bc_str = str(bc).strip()
        if not bc_str:
            continue

        if bc_str in EXCLUDED_BRANCH_CODES:
            continue  # excluded due to confirmed branch mismatch

        manager_raw     = row[MANAGER_CONTACT_COL]
        ops_manager_raw  = row[OPS_MANAGER_CONTACT_COL]

        manager_area, manager_tel = split_area_and_number(manager_raw)
        ops_area, ops_tel         = split_area_and_number(ops_manager_raw)

        consumer_no  = full_number(manager_area, manager_tel)      # Manager -> consumer_no
        reference_no = full_number(ops_area, ops_tel)               # Ops Manager -> reference_no

        if not consumer_no and not reference_no:
            continue  # no usable number in either column — skip

        rows.append({
            "branch_code": bc_str,
            "consumer_no": consumer_no,
            "reference_no": reference_no,
        })

    wb.close()
    print(f"Parsed {len(rows)} branches with at least one usable PTCL contact number\n")

    # ── Connect to DB ─────────────────────────────────────────────────────────
    print("Connecting to database ...")
    conn = mysql.connector.connect(**DB_CONFIG)
    cur = conn.cursor()

    # Get PTCL provider_id
    cur.execute("SELECT provider_id FROM utility_provider WHERE ntn = %s", (PTCL_NTN,))
    row = cur.fetchone()
    if not row:
        print(f"ERROR: No utility_provider found with ntn='{PTCL_NTN}'. Update PTCL_NTN and retry.")
        cur.close()
        conn.close()
        return
    ptcl_provider_id = row[0]
    print(f"PTCL provider_id: {ptcl_provider_id}")

    # BEFORE count
    cur.execute("SELECT COUNT(*) FROM utility_account WHERE provider_id = %s", (ptcl_provider_id,))
    before_count = cur.fetchone()[0]
    print(f"PTCL utility_account rows BEFORE: {before_count}\n")

    # Branch code -> branch_id map
    cur.execute("SELECT branch_id, branch_code FROM branch")
    branch_map = {str(r[1]).strip(): r[0] for r in cur.fetchall()}

    # Existing PTCL (provider_id, consumer_no) pairs — avoid duplicates
    cur.execute(
        "SELECT consumer_no FROM utility_account WHERE provider_id = %s",
        (ptcl_provider_id,)
    )
    existing_consumer_nos = {r[0] for r in cur.fetchall()}

    inserted = 0
    skipped_no_branch = 0
    skipped_duplicate = 0
    skipped_no_consumer_no = 0

    for r in rows:
        branch_id = branch_map.get(r["branch_code"])
        if not branch_id:
            skipped_no_branch += 1
            continue

        # consumer_no is required (NOT NULL in schema) — if Manager contact
        # was missing but Ops Manager wasn't, fall back to using the Ops
        # Manager number as consumer_no too, so the row is still insertable.
        consumer_no = r["consumer_no"] or r["reference_no"]
        reference_no = r["reference_no"]

        if not consumer_no:
            skipped_no_consumer_no += 1
            continue

        if consumer_no in existing_consumer_nos:
            skipped_duplicate += 1
            continue

        cur.execute("""
            INSERT INTO utility_account
                (branch_id, provider_id, consumer_no, reference_no, billing_cycle)
            VALUES (%s, %s, %s, %s, 'MONTHLY')
        """, (branch_id, ptcl_provider_id, consumer_no, reference_no))

        existing_consumer_nos.add(consumer_no)
        inserted += 1

    conn.commit()

    # AFTER count
    cur.execute("SELECT COUNT(*) FROM utility_account WHERE provider_id = %s", (ptcl_provider_id,))
    after_count = cur.fetchone()[0]

    cur.close()
    conn.close()

    print(f"""
════════════════════════════════════════
SUMMARY
════════════════════════════════════════
PTCL accounts BEFORE   : {before_count}
PTCL accounts AFTER    : {after_count}
Newly inserted          : {inserted}
Skipped (no branch)     : {skipped_no_branch}
Skipped (duplicate)     : {skipped_duplicate}
Skipped (no usable no.) : {skipped_no_consumer_no}
Excluded (branch 293)   : 1 (flagged for manual review — name/address mismatch)
════════════════════════════════════════
""")


if __name__ == "__main__":
    main()