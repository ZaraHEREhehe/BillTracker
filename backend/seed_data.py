"""
seed_data.py
============
Seeds the billtracker database from two Excel sheets:
  Sheet 1 (branch list)  : geography + bank org + branches
  Sheet 2 (disco list)   : utility accounts (consumer no / reference no / disco)

USAGE
-----
  pip install openpyxl mysql-connector-python
  python seed_data.py

CONFIGURE the four variables at the top of main() before running.
"""

import sys
import openpyxl
import mysql.connector

# ── Disco short-name → provider NTN (matches your utility_provider seed) ──────
DISCO_NTN_MAP = {
    "MEPCO":      "3011207-9",
    "LESCO":      "3041094-7",
    "IESCO":      "2748840-3",
    "FESCO":      "3048930-0",
    "GEPCO":      "2972920-3",
    "PESCO":      "2228080-4",
    "HESCO":      "3016682-9",
    "QESCO":      "3044052-1",
    "SEPCO":      "3801689-3",
    "HEPCO":      "B577072-1",
    "KE":         "1543137-1",
    "K-ELECTRIC": "1543137-1",   # alternate spelling found in your data
    "WAPDA":      "9014201-2",
    "SNGPL":      "0801137-7",
    "SSGC":       "0712242-0",
    "PTCL":       "0801599-6",
    "NTC":        "1218153-6",
    "NAYATEL":    "2161818-6",
    "AJK":        "UNKNOWN-AJKESCO",   # placeholder NTN
    "GILGIT":     "UNKNOWN-GBESCO",    # placeholder NTN
}

# Rows where Disco = one of these are skipped (not real utility accounts)
SKIP_DISCO_VALUES = {"INTERNAL MEMO", ""}


def get_or_create(cursor, table, unique_col, value, extra_cols=None):
    """
    Fetch the PK of a row matching unique_col=value, inserting it first
    if it does not exist.  extra_cols is a dict of additional columns
    needed only on INSERT (e.g. foreign keys).
    Returns the integer PK.
    """
    pk_col = {
        "province":         "province_id",
        "division":         "division_id",
        "district":         "district_id",
        "tehsil":           "tehsil_id",
        "city":             "city_id",
        "region":           "region_id",
        "area":             "area_id",
    }[table]

    # Try to find existing row using ALL unique columns
    where_cols = {unique_col: value}
    if extra_cols:
        where_cols.update(extra_cols)

    where_clause = " AND ".join(f"{k} = %s" for k in where_cols)
    cursor.execute(
        f"SELECT {pk_col} FROM {table} WHERE {where_clause}",
        list(where_cols.values())
    )
    row = cursor.fetchone()
    if row:
        return row[0]

    # Insert
    all_cols = {unique_col: value}
    if extra_cols:
        all_cols.update(extra_cols)
    cols_str = ", ".join(all_cols.keys())
    vals_str = ", ".join(["%s"] * len(all_cols))
    cursor.execute(
        f"INSERT INTO {table} ({cols_str}) VALUES ({vals_str})",
        list(all_cols.values())
    )
    return cursor.lastrowid


def seed_branch_sheet(cursor, ws):
    """
    Reads the branch-list sheet and seeds:
      province, division, district, tehsil, city,
      region, area, branch
    Expected columns (order does not matter — matched by header name):
      BRANCH_CODE, Group, Conv/Isl, BRANCH_NAME, AREA_NAME, REGION_DESC,
      Branch Address, City, Tehsil, District, Division, Province
    """
    headers = [str(c.value).strip() if c.value else "" for c in next(ws.iter_rows(min_row=1, max_row=1))]
    idx = {h: i for i, h in enumerate(headers)}

    required = ["BRANCH_CODE", "BRANCH_NAME", "AREA_NAME", "REGION_DESC",
                "Province", "Division", "District", "Tehsil", "City"]
    missing = [c for c in required if c not in idx]
    if missing:
        print(f"[branch sheet] Missing columns: {missing}")
        sys.exit(1)

    inserted = skipped = 0

    for row in ws.iter_rows(min_row=2, values_only=True):
        branch_code = str(row[idx["BRANCH_CODE"]]).strip() if row[idx["BRANCH_CODE"]] else None
        if not branch_code or branch_code.lower() == "none":
            skipped += 1
            continue

        province_name = str(row[idx["Province"]]).strip()
        division_name = str(row[idx["Division"]]).strip()
        district_name = str(row[idx["District"]]).strip()
        tehsil_name   = str(row[idx["Tehsil"]]).strip()
        city_name     = str(row[idx["City"]]).strip()
        region_desc   = str(row[idx["REGION_DESC"]]).strip()
        area_name     = str(row[idx["AREA_NAME"]]).strip()
        branch_name   = str(row[idx["BRANCH_NAME"]]).strip()
        address       = str(row[idx["Branch Address"]]).strip() if row[idx["Branch Address"]] else None
        bank_group    = str(row[idx["Group"]]).strip() if row[idx["Group"]] else None
        conv_isl_raw  = str(row[idx["Conv/Isl"]]).strip().upper() if row[idx["Conv/Isl"]] else ""
        banking_type  = "ISLAMIC" if "ISL" in conv_isl_raw else "CONVENTIONAL"

        # ── Geography chain ───────────────────────────────────────────
        province_id = get_or_create(cursor, "province", "province_name", province_name)
        division_id = get_or_create(cursor, "division", "division_name", division_name,
                                    {"province_id": province_id})
        district_id = get_or_create(cursor, "district", "district_name", district_name,
                                    {"division_id": division_id})
        tehsil_id   = get_or_create(cursor, "tehsil",   "tehsil_name",   tehsil_name,
                                    {"district_id": district_id})
        city_id     = get_or_create(cursor, "city",     "city_name",     city_name,
                                    {"tehsil_id": tehsil_id})

        # ── Bank org chain ────────────────────────────────────────────
        region_id = get_or_create(cursor, "region", "region_desc", region_desc)
        area_id   = get_or_create(cursor, "area",   "area_name",   area_name,
                                  {"region_id": region_id})

        # ── Branch ───────────────────────────────────────────────────
        cursor.execute("SELECT branch_id FROM branch WHERE branch_code = %s", (branch_code,))
        if cursor.fetchone():
            skipped += 1
            continue

        cursor.execute("""
            INSERT INTO branch
              (branch_code, branch_name, area_id, city_id, address, bank_group, banking_type)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (branch_code, branch_name, area_id, city_id, address, bank_group, banking_type))
        inserted += 1

    print(f"[branch sheet] Inserted: {inserted}  Skipped/duplicate: {skipped}")


def seed_disco_sheet(cursor, ws):
    """
    Reads the disco-list sheet and seeds utility_account.
    Expected columns:
      BRANCH_CODE, Consumer No., Reference No., Disco
    (Other columns already handled by branch sheet — ignored here.)
    """
    headers = [str(c.value).strip() if c.value else "" for c in next(ws.iter_rows(min_row=1, max_row=1))]
    idx = {h: i for i, h in enumerate(headers)}

    required = ["BRANCH_CODE", "Consumer No.", "Reference No.", "Disco"]
    missing = [c for c in required if c not in idx]
    if missing:
        print(f"[disco sheet] Missing columns: {missing}")
        sys.exit(1)

    # Build provider NTN → provider_id lookup
    cursor.execute("SELECT provider_id, ntn FROM utility_provider")
    ntn_to_id = {row[1]: row[0] for row in cursor.fetchall()}

    inserted = skipped = unknown_disco = 0

    for row in ws.iter_rows(min_row=2, values_only=True):
        branch_code  = str(row[idx["BRANCH_CODE"]]).strip() if row[idx["BRANCH_CODE"]] else None
        consumer_no  = str(row[idx["Consumer No."]]).strip() if row[idx["Consumer No."]] else None
        reference_no = str(row[idx["Reference No."]]).strip() if row[idx["Reference No."]] else None
        disco_raw    = str(row[idx["Disco"]]).strip() if row[idx["Disco"]] else ""
        disco_key    = disco_raw.upper()

        # Skip rows with no branch or no consumer number
        if not branch_code or not consumer_no:
            skipped += 1
            continue

        # Skip internal memos and blanks
        if disco_key in SKIP_DISCO_VALUES:
            skipped += 1
            continue

        # Resolve disco → NTN → provider_id
        ntn = DISCO_NTN_MAP.get(disco_key)
        if not ntn:
            print(f"  [WARN] Unknown disco '{disco_raw}' for branch {branch_code} — skipping row")
            unknown_disco += 1
            continue

        provider_id = ntn_to_id.get(ntn)
        if not provider_id:
            print(f"  [WARN] NTN '{ntn}' not in utility_provider (disco: {disco_raw}) — skipping")
            unknown_disco += 1
            continue

        # Resolve branch_code → branch_id
        cursor.execute("SELECT branch_id FROM branch WHERE branch_code = %s", (branch_code,))
        branch_row = cursor.fetchone()
        if not branch_row:
            print(f"  [WARN] Branch code '{branch_code}' not found — skipping utility account")
            skipped += 1
            continue
        branch_id = branch_row[0]

        # Skip duplicate (provider_id + consumer_no must be unique)
        cursor.execute(
            "SELECT account_id FROM utility_account WHERE provider_id = %s AND consumer_no = %s",
            (provider_id, consumer_no)
        )
        if cursor.fetchone():
            skipped += 1
            continue

        cursor.execute("""
            INSERT INTO utility_account
              (branch_id, provider_id, consumer_no, reference_no, billing_cycle)
            VALUES (%s, %s, %s, %s, 'MONTHLY')
        """, (branch_id, provider_id, consumer_no, reference_no))
        inserted += 1

    print(f"[disco sheet]  Inserted: {inserted}  Skipped/duplicate: {skipped}  Unknown disco: {unknown_disco}")


def main():
    # ── CONFIGURE THESE ───────────────────────────────────────────────
    BRANCH_FILE = "branch_list.xlsx"   # path to branch list file
    DISCO_FILE  = "disco_list.xlsx"    # path to disco list file
    DB_CONFIG = {
        "host":     "localhost",
        "user":     "your_db_user",
        "password": "your_db_password",
        "database": "billtracker",
    }
    # ─────────────────────────────────────────────────────────────────

    print("Connecting to database ...")
    conn = mysql.connector.connect(**DB_CONFIG)
    cursor = conn.cursor()
    cursor.execute("SET FOREIGN_KEY_CHECKS = 1")

    try:
        # ── 1. Branch list file → geography + branches ───────────────
        print(f"\nOpening {BRANCH_FILE} ...")
        wb_branch = openpyxl.load_workbook(BRANCH_FILE, read_only=True, data_only=True)
        ws_branch = wb_branch[wb_branch.sheetnames[0]]   # first sheet
        print("── Seeding branches ──")
        seed_branch_sheet(cursor, ws_branch)
        conn.commit()
        wb_branch.close()

        # ── 2. Disco list file → utility accounts ────────────────────
        # NOTE: the disco file also carries full geography/branch columns.
        # We seed those branches too (in case a branch appears only here),
        # then seed the utility accounts.
        print(f"\nOpening {DISCO_FILE} ...")
        wb_disco = openpyxl.load_workbook(DISCO_FILE, read_only=True, data_only=True)
        ws_disco = wb_disco[wb_disco.sheetnames[0]]      # first sheet

        print("── Seeding branches found in disco file ──")
        seed_branch_sheet(cursor, ws_disco)
        conn.commit()

        print("\n── Seeding utility accounts ──")
        seed_disco_sheet(cursor, ws_disco)
        conn.commit()
        wb_disco.close()

        print("\nDone. ✓")

    except Exception as e:
        conn.rollback()
        print(f"\nERROR — rolled back: {e}")
        raise

    finally:
        cursor.close()
        conn.close()


if __name__ == "__main__":
    main()
