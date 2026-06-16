"""
find_missing_accounts.py
========================
Reads the new Pending_Branches Excel file and:
1. Finds utility accounts NOT in the database (missing)
2. Finds accounts where reference_no has changed
3. Inserts missing accounts
4. Updates changed reference numbers

Rules:
- SKIP branch codes with letters (sub-branches like 29A, 813-A, 813-B etc.)
- Consumer No. in DB is stored as full string including " / " (slash format)
- Match by: provider_id + consumer_no
- Also check if reference_no changed

USAGE
-----
  pip install openpyxl mysql-connector-python
  python find_missing_accounts.py
"""

import openpyxl
import mysql.connector
import re

# ── CONFIGURE THESE ───────────────────────────────────────────────────────────
EXCEL_FILE = "Pending_Branches_-_Askari_Bank_Limited.xlsx"
DB_CONFIG = {
    "host":     "localhost",
    "user":     "your_db_user",       # ← change this
    "password": "your_db_password",   # ← change this
    "database": "billtracker",
}
# ─────────────────────────────────────────────────────────────────────────────

# Sheet name → provider NTN mapping
SHEET_NTN_MAP = {
    "IESCO":     "2748840-3",
    "HAZECO":    "B577072-1",
    "PESCO":     "2228080-4",
    "FESCO":     "3048930-0",
    "MEPCO":     "3011207-9",
    "GEPCO":     "2972920-3",
    "LESCO":     "3041094-7",
    "HESCO":     "3016682-9",
    "QESCO":     "3044052-1",
    "SEPCO":     "3801689-3",
    "K-Electric": "1543137-1",
}

# Sheets to skip
SKIP_SHEETS = {"NA ", "GVMetadata"}


def is_sub_branch(branch_code):
    """
    Returns True if the branch code contains any letter — these are
    sub-branches (e.g. 29A, 813-A, 813-B) and should be skipped.
    Pure numbers like 29, 813 are fine.
    """
    code = str(branch_code).strip()
    # If any character is a letter, it's a sub-branch
    return bool(re.search(r'[a-zA-Z]', code))


def clean_str(value):
    """Convert any value to a clean stripped string, or None if empty/null."""
    if value is None:
        return None
    s = str(value).strip()
    return s if s and s.lower() not in ('none', '-', '') else None


def get_column_indices(headers, sheet_name):
    """
    Get the column indices for BRANCH_CODE, Consumer No., Reference No.
    Handles slight differences between sheets.
    """
    # Normalize headers
    normalized = [str(h).strip() if h else "" for h in headers]

    # Find branch code column
    branch_col = None
    for i, h in enumerate(normalized):
        if h in ('BRANCH_CODE', 'Branch Code'):
            branch_col = i
            break

    # Find consumer no column
    consumer_col = None
    for i, h in enumerate(normalized):
        if 'Consumer No' in h or 'Consumer No.' in h:
            consumer_col = i
            break

    # Find reference no column
    ref_col = None
    for i, h in enumerate(normalized):
        if 'Reference No' in h or 'Reference No.' in h:
            ref_col = i
            break

    return branch_col, consumer_col, ref_col


def main():
    print(f"Opening {EXCEL_FILE} ...")
    wb = openpyxl.load_workbook(EXCEL_FILE, read_only=True, data_only=True)

    print("Connecting to database ...")
    conn = mysql.connector.connect(**DB_CONFIG)
    cur = conn.cursor()

    # Load provider NTN → provider_id mapping
    cur.execute("SELECT provider_id, ntn FROM utility_provider")
    ntn_to_id = {row[1]: row[0] for row in cur.fetchall()}
    print(f"Loaded {len(ntn_to_id)} providers from DB")

    # Load all existing utility accounts: (provider_id, consumer_no) → (account_id, reference_no)
    cur.execute("SELECT account_id, provider_id, consumer_no, reference_no FROM utility_account")
    existing_accounts = {}
    for row in cur.fetchall():
        account_id, provider_id, consumer_no, reference_no = row
        key = (provider_id, consumer_no)
        existing_accounts[key] = (account_id, reference_no)
    print(f"Loaded {len(existing_accounts)} existing accounts from DB")

    # Load all existing branch codes → branch_id
    cur.execute("SELECT branch_id, branch_code FROM branch")
    branch_code_to_id = {str(row[1]).strip(): row[0] for row in cur.fetchall()}
    print(f"Loaded {len(branch_code_to_id)} branches from DB\n")

    # Counters
    inserted = 0
    updated = 0
    skipped_sub_branch = 0
    skipped_no_branch = 0
    skipped_no_provider = 0
    skipped_duplicate = 0
    already_correct = 0

    data_sheets = [s for s in wb.sheetnames if s not in SKIP_SHEETS]

    for sheet_name in data_sheets:
        ntn = SHEET_NTN_MAP.get(sheet_name)
        if not ntn:
            print(f"[WARN] No NTN mapping for sheet '{sheet_name}' — skipping")
            continue

        provider_id = ntn_to_id.get(ntn)
        if not provider_id:
            print(f"[WARN] NTN '{ntn}' not in utility_provider — skipping sheet '{sheet_name}'")
            skipped_no_provider += 1
            continue

        ws = wb[sheet_name]
        rows = list(ws.iter_rows(min_row=1, values_only=True))
        if not rows:
            continue

        headers = rows[0]
        branch_col, consumer_col, ref_col = get_column_indices(headers, sheet_name)

        if branch_col is None or consumer_col is None or ref_col is None:
            print(f"[WARN] Could not find required columns in sheet '{sheet_name}' — skipping")
            print(f"       Headers: {headers}")
            continue

        sheet_inserted = 0
        sheet_updated = 0

        for row in rows[1:]:
            # Skip completely empty rows
            if not any(v for v in row):
                continue

            branch_code_raw = row[branch_col]
            consumer_no_raw = row[consumer_col]
            reference_no_raw = row[ref_col]

            # Skip sub-branches (branch codes with letters)
            if branch_code_raw is None:
                continue
            if is_sub_branch(branch_code_raw):
                skipped_sub_branch += 1
                continue

            branch_code = str(branch_code_raw).strip()
            consumer_no = clean_str(consumer_no_raw)
            reference_no = clean_str(reference_no_raw)

            if not consumer_no:
                continue

            # Find branch_id
            branch_id = branch_code_to_id.get(branch_code)
            if not branch_id:
                print(f"  [WARN] Branch code '{branch_code}' not in DB (sheet: {sheet_name}) — skipping")
                skipped_no_branch += 1
                continue

            # Check if account already exists
            key = (provider_id, consumer_no)
            existing = existing_accounts.get(key)

            if existing:
                account_id, existing_ref = existing

                # Check if reference_no changed
                existing_ref_clean = existing_ref.strip() if existing_ref else None
                new_ref_clean = reference_no.strip() if reference_no else None

                if existing_ref_clean != new_ref_clean:
                    # Update reference_no
                    cur.execute(
                        "UPDATE utility_account SET reference_no = %s WHERE account_id = %s",
                        (reference_no, account_id)
                    )
                    print(f"  [UPDATE] Account {account_id} (branch {branch_code}, {sheet_name}): "
                          f"ref '{existing_ref_clean}' → '{new_ref_clean}'")
                    updated += 1
                    sheet_updated += 1
                else:
                    already_correct += 1
            else:
                # Insert new account
                cur.execute("""
                    INSERT INTO utility_account
                        (branch_id, provider_id, consumer_no, reference_no, billing_cycle)
                    VALUES (%s, %s, %s, %s, 'MONTHLY')
                """, (branch_id, provider_id, consumer_no, reference_no))

                new_id = cur.lastrowid
                # Add to local cache so duplicates within the file are caught
                existing_accounts[key] = (new_id, reference_no)

                inserted += 1
                sheet_inserted += 1

        conn.commit()
        print(f"[{sheet_name}] Inserted: {sheet_inserted}  Updated ref: {sheet_updated}")

    print(f"""
════════════════════════════════════════
SUMMARY
════════════════════════════════════════
New accounts inserted  : {inserted}
Reference nos updated  : {updated}
Already correct        : {already_correct}
Skipped (sub-branch)   : {skipped_sub_branch}
Skipped (branch not in DB): {skipped_no_branch}
Skipped (no provider)  : {skipped_no_provider}
════════════════════════════════════════
""")

    cur.close()
    conn.close()
    wb.close()


if __name__ == "__main__":
    main()
