"""
insert_ke_sub_branches.py
=========================
1. Inserts missing K-Electric sub-branches into branch table
2. Inserts missing utility accounts for those sub-branches

Based on the check_ke_sub_branches.py report:
- 813-B, 788-A, 807-A: branch missing + account missing → insert both
- 813-A, 32A:          branch may exist, account exists → skip
- 775-1:               parent missing → skip

READ: run check_ke_sub_branches.py first to verify before running this.

USAGE: python insert_ke_sub_branches.py
"""

import mysql.connector

DB_CONFIG = {
    "host":     "localhost",
    "user":     "your_db_user",       # ← change this
    "password": "your_db_password",   # ← change this
    "database": "billtracker",
}

# Sub-branches to insert — from the report output
# Format: sub_code, parent_branch_id, address_from_excel, consumer_no, reference_no
SUB_BRANCHES_TO_ADD = [
    {
        "sub_code":    "813-B",
        "parent_id":   579,      # IBB Gulistan-e-Johar Karachi
        "address":     "MASHALLAH ENTERPRISES, Shop # 05 Yousuf Heights, Block-19, Gulistan-e-Johar Karachi",
        "consumer_no": "LB111948",
        "reference_no": "0400003583579",
    },
    {
        "sub_code":    "788-A",
        "parent_id":   554,      # Sharfabad, Karachi
        "address":     "MUHAMMAD ALTAF, SHOP NO 07 PLOT NO 3/3 SUMYA TOWER BMCHS SHARFABAD KARACHI",
        "consumer_no": "LB051588",
        "reference_no": "0400005663577",
    },
    {
        "sub_code":    "807-A",
        "parent_id":   573,      # IBB - Nazimabad, Karachi
        "address":     "Muhammad Sohail Zamiruddin Chamma, III-B-1/3 Nazimabad",
        "consumer_no": "LB476584",
        "reference_no": "0400037120500",
    },
]

# K-Electric provider NTN
KE_NTN = "1543137-1"


def main():
    print("Connecting to database ...")
    conn = mysql.connector.connect(**DB_CONFIG)
    cur = conn.cursor(dictionary=True)

    # Get K-Electric provider_id
    cur.execute("SELECT provider_id FROM utility_provider WHERE ntn = %s", (KE_NTN,))
    row = cur.fetchone()
    if not row:
        print("ERROR: K-Electric provider not found in DB")
        return
    ke_provider_id = row['provider_id']
    print(f"K-Electric provider_id: {ke_provider_id}")

    # Load existing branch codes
    cur.execute("SELECT branch_code FROM branch")
    existing_branches = {str(r['branch_code']).strip() for r in cur.fetchall()}

    # Load existing accounts
    cur.execute("SELECT consumer_no FROM utility_account WHERE provider_id = %s", (ke_provider_id,))
    existing_accounts = {r['consumer_no'] for r in cur.fetchall()}

    branch_inserted = 0
    account_inserted = 0
    skipped = 0

    for sb in SUB_BRANCHES_TO_ADD:
        print(f"\n── Processing {sb['sub_code']} ──")

        # Step 1: Insert branch if not exists
        if sb['sub_code'] in existing_branches:
            print(f"  Branch {sb['sub_code']} already in DB — skipping branch insert")
        else:
            # Get parent branch details to copy area_id, city_id, bank_group, banking_type
            cur.execute("""
                SELECT area_id, city_id, bank_group, banking_type
                FROM branch WHERE branch_id = %s
            """, (sb['parent_id'],))
            parent = cur.fetchone()
            if not parent:
                print(f"  ERROR: Parent branch_id {sb['parent_id']} not found — skipping")
                skipped += 1
                continue

            cur.execute("""
                INSERT INTO branch
                    (branch_code, branch_name, area_id, city_id,
                     address, bank_group, banking_type, is_active)
                SELECT
                    %s,
                    CONCAT(branch_name, ' - Sub Branch'),
                    area_id, city_id,
                    %s, bank_group, banking_type, TRUE
                FROM branch WHERE branch_id = %s
            """, (sb['sub_code'], sb['address'], sb['parent_id']))

            new_branch_id = cur.lastrowid
            existing_branches.add(sb['sub_code'])
            print(f"  ✅ Branch inserted: {sb['sub_code']} (branch_id={new_branch_id})")
            branch_inserted += 1

        # Step 2: Insert utility account if not exists
        if sb['consumer_no'] in existing_accounts:
            print(f"  Account {sb['consumer_no']} already in DB — skipping")
            skipped += 1
            continue

        # Get branch_id for this sub-branch
        cur.execute("SELECT branch_id FROM branch WHERE branch_code = %s", (sb['sub_code'],))
        branch_row = cur.fetchone()
        if not branch_row:
            print(f"  ERROR: Branch {sb['sub_code']} still not found after insert — skipping account")
            skipped += 1
            continue

        cur.execute("""
            INSERT INTO utility_account
                (branch_id, provider_id, consumer_no, reference_no, billing_cycle)
            VALUES (%s, %s, %s, %s, 'MONTHLY')
        """, (branch_row['branch_id'], ke_provider_id, sb['consumer_no'], sb['reference_no']))

        existing_accounts.add(sb['consumer_no'])
        print(f"  ✅ Account inserted: {sb['consumer_no']} / {sb['reference_no']}")
        account_inserted += 1

    conn.commit()
    cur.close()
    conn.close()

    print(f"""
════════════════════════════════════════
SUMMARY
════════════════════════════════════════
Branches inserted   : {branch_inserted}
Accounts inserted   : {account_inserted}
Skipped             : {skipped}
Skipped (775-1)     : 1  (parent branch 775 not in DB)
════════════════════════════════════════
""")


if __name__ == "__main__":
    main()
