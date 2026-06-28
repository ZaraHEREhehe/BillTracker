"""
Generate security_fixes_justification.pdf

Explains each security fix in plain English for a CS student
who has not worked in cybersecurity, and cross-references the
fix to the SRS requirements (NFR-x, FR-x) and backend architecture.

Run:  python generate_security_justification.py
"""

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    HRFlowable, KeepTogether, PageBreak,
)
from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_JUSTIFY

OUTPUT = "security_fixes_justification.pdf"

# ---------------------------------------------------------------------------
# Page layout
# ---------------------------------------------------------------------------
doc = SimpleDocTemplate(
    OUTPUT,
    pagesize=A4,
    leftMargin=2.5 * cm,
    rightMargin=2.5 * cm,
    topMargin=2.5 * cm,
    bottomMargin=2.5 * cm,
    title="Security Fixes — Design Justification",
    author="BillTracker Security Review",
)

# ---------------------------------------------------------------------------
# Styles
# ---------------------------------------------------------------------------
base = getSampleStyleSheet()

heading1 = ParagraphStyle(
    "H1", parent=base["Heading1"],
    fontSize=18, spaceAfter=6, textColor=colors.HexColor("#1a237e"),
)
heading2 = ParagraphStyle(
    "H2", parent=base["Heading2"],
    fontSize=13, spaceBefore=12, spaceAfter=4,
    textColor=colors.HexColor("#283593"),
)
heading3 = ParagraphStyle(
    "H3", parent=base["Heading3"],
    fontSize=11, spaceBefore=8, spaceAfter=3,
    textColor=colors.HexColor("#37474f"),
)
body = ParagraphStyle(
    "Body", parent=base["BodyText"],
    fontSize=10, leading=14, spaceAfter=6,
    alignment=TA_JUSTIFY,
)
bullet = ParagraphStyle(
    "Bullet", parent=body,
    leftIndent=18, bulletIndent=6, spaceAfter=3,
)
note = ParagraphStyle(
    "Note", parent=body,
    fontSize=9, textColor=colors.HexColor("#37474f"),
    backColor=colors.HexColor("#f5f5f5"), borderPadding=6,
    leftIndent=12, rightIndent=12,
)
label_style = ParagraphStyle(
    "Label", parent=body,
    fontSize=9, textColor=colors.HexColor("#b71c1c"),
    spaceAfter=2,
)
srs_style = ParagraphStyle(
    "SRS", parent=body,
    fontSize=9, textColor=colors.HexColor("#1b5e20"),
    spaceAfter=2,
)
code_style = ParagraphStyle(
    "Code", parent=base["Code"],
    fontSize=8, leading=11, leftIndent=18,
)


def section_divider():
    return HRFlowable(width="100%", thickness=0.5,
                      color=colors.HexColor("#bdbdbd"), spaceAfter=6)


def fix_table(rows):
    """Two-column table: left = label, right = content."""
    data = [[Paragraph(k, label_style), Paragraph(v, body)] for k, v in rows]
    t = Table(data, colWidths=[3.8 * cm, 12.2 * cm])
    t.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("LEFTPADDING", (0, 0), (0, -1), 0),
        ("LINEBELOW", (0, 0), (-1, -2), 0.2, colors.HexColor("#eeeeee")),
    ]))
    return t


def srs_box(text):
    return Paragraph(f"<b>SRS / Architecture link:</b>  {text}", srs_style)


# ---------------------------------------------------------------------------
# Content
# ---------------------------------------------------------------------------
story = []

# ── Cover ──────────────────────────────────────────────────────────────────
story.append(Spacer(1, 2 * cm))
story.append(Paragraph("BillTracker Security Fixes", heading1))
story.append(Paragraph("Plain-Language Design Justification", heading2))
story.append(section_divider())
story.append(Paragraph(
    "This document explains why each security change was made, "
    "what it protects against, and how it connects to the original "
    "system requirements. It is written for a CS student who has not "
    "studied cybersecurity — technical terms are explained on first use.",
    body,
))
story.append(Spacer(1, 0.5 * cm))

story.append(Paragraph(
    "<b>Core promise throughout:</b> no existing working feature was "
    "removed or changed in a way the user would notice. Every fix was "
    "applied so the system still works exactly as designed — it just "
    "becomes harder for an attacker to abuse it.",
    note,
))
story.append(Spacer(1, 0.8 * cm))

# ── Background ─────────────────────────────────────────────────────────────
story.append(Paragraph("1  Background & Architecture Overview", heading2))
story.append(Paragraph(
    "BillTracker is a web application that tracks utility bills (electricity, gas, "
    "telephone) for bank branches across Pakistan. It has a React frontend, a "
    "FastAPI backend (Python), a MySQL database, and a Redis-backed Celery worker "
    "system that automatically scrapes bill portals.",
    body,
))
story.append(Paragraph(
    "The backend architecture document lists seven design principles. "
    "The two most relevant to security are:",
    body,
))
story.append(Paragraph(
    "• <b>Everything is traceable</b> (NFR-7, EPIC 8) — every admin action must "
    "leave a record in the audit log.",
    bullet,
))
story.append(Paragraph(
    "• <b>Configuration & secrets from the environment</b> (Architecture §14) — "
    "database passwords, JWT secrets, and portal credentials must never be "
    "hard-coded in source files.",
    bullet,
))
story.append(Paragraph(
    "The system has three user roles: SUPER_ADMIN (full access), ADMIN "
    "(branch + account management), and REGIONAL_USER (read-only, restricted "
    "to one geographic region). Role enforcement is called RBAC "
    "(Role-Based Access Control).",
    body,
))
story.append(Spacer(1, 0.5 * cm))

# ── Quick summary table ─────────────────────────────────────────────────────
story.append(Paragraph("2  Summary of All Fixes", heading2))
story.append(Paragraph(
    "The table below lists every change made, grouped by category. "
    "Full explanations follow in Section 3.",
    body,
))

summary_data = [
    [Paragraph("<b>#</b>", body), Paragraph("<b>What was fixed</b>", body),
     Paragraph("<b>File(s) changed</b>", body),
     Paragraph("<b>SRS ref.</b>", body)],

    [Paragraph("L-01", body),
     Paragraph("Weak password policy (min 10 chars + digit + uppercase)", body),
     Paragraph("auth.py", body), Paragraph("NFR-1", body)],

    [Paragraph("L-02", body),
     Paragraph("JWT secret too weak / default value allowed", body),
     Paragraph("config.py, .env", body), Paragraph("NFR-1", body)],

    [Paragraph("L-03", body),
     Paragraph("Username enumeration via timing difference on failed login", body),
     Paragraph("security.py, auth.py", body), Paragraph("NFR-1", body)],

    [Paragraph("L-04", body),
     Paragraph("Regional User could call admin-only mutation endpoints", body),
     Paragraph("branches.py, accounts.py, scraping.py", body),
     Paragraph("NFR-1, FR-5", body)],

    [Paragraph("M-01", body),
     Paragraph("Debug mode and /docs exposed in production", body),
     Paragraph("config.py, main.py", body), Paragraph("NFR-1", body)],

    [Paragraph("M-02", body),
     Paragraph("Security headers missing from all API responses", body),
     Paragraph("main.py", body), Paragraph("NFR-1", body)],

    [Paragraph("M-03", body),
     Paragraph("No rate limit on login or access-request endpoints", body),
     Paragraph("auth.py, users.py", body), Paragraph("NFR-1", body)],

    [Paragraph("M-04", body),
     Paragraph("Logout did not invalidate the JWT on the server", body),
     Paragraph("security.py, auth.py, deps.py", body), Paragraph("NFR-1, FR-8", body)],

    [Paragraph("M-05", body),
     Paragraph("Audit log readable by ADMIN (should be SUPER_ADMIN only)", body),
     Paragraph("audit_logs.py", body), Paragraph("NFR-7, FR-8", body)],

    [Paragraph("M-06", body),
     Paragraph("KE portal TLS bypassed by --ignore-certificate-errors flag", body),
     Paragraph("ke.py", body), Paragraph("NFR-1", body)],

    [Paragraph("M-07", body),
     Paragraph("Duplicate scrape jobs could be triggered for the same account", body),
     Paragraph("scraping.py", body), Paragraph("NFR-4, FR-3.4", body)],

    [Paragraph("H-01", body),
     Paragraph("Hardcoded database password in extras scripts", body),
     Paragraph("check_ptcl_branches.py, insert_ptcl_accounts.py, ptcl_full_audit_report.py", body),
     Paragraph("Arch §14", body)],

    [Paragraph("H-03", body),
     Paragraph("Failed login attempts not logged with IP address", body),
     Paragraph("auth.py, audit.py", body), Paragraph("NFR-7, FR-8", body)],

    [Paragraph("H-04", body),
     Paragraph("Dashboard endpoints ignored region scope for Regional User", body),
     Paragraph("dashboard.py", body), Paragraph("NFR-1, FR-5", body)],

    [Paragraph("H-05", body),
     Paragraph("GET /branches/{id} exposed to Regional User outside their region", body),
     Paragraph("branches.py", body), Paragraph("NFR-1, FR-5", body)],

    [Paragraph("H-06", body),
     Paragraph("GET /accounts/* endpoints exposed to Regional User outside region", body),
     Paragraph("accounts.py", body), Paragraph("NFR-1, FR-5", body)],

    [Paragraph("H-07", body),
     Paragraph("GET /bills/{id}/history ignored region scope", body),
     Paragraph("bills.py", body), Paragraph("NFR-1, FR-5", body)],

    [Paragraph("H-08", body),
     Paragraph("GET /health/db-check was unauthenticated (exposed DB statistics)", body),
     Paragraph("health.py", body), Paragraph("NFR-1", body)],

    [Paragraph("H-09", body),
     Paragraph("Alert acknowledge/resolve ignored region scope", body),
     Paragraph("alerts.py", body), Paragraph("NFR-1, FR-5", body)],

    [Paragraph("H-10", body),
     Paragraph("Bulk upload accepted any file type and any size without validation", body),
     Paragraph("branches.py, accounts.py", body), Paragraph("NFR-1", body)],
]

col_widths = [1.5 * cm, 7.5 * cm, 4.5 * cm, 2.5 * cm]
t = Table(summary_data, colWidths=col_widths, repeatRows=1)
t.setStyle(TableStyle([
    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1a237e")),
    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
    ("FONTSIZE", (0, 0), (-1, -1), 9),
    ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ("TOPPADDING", (0, 0), (-1, -1), 4),
    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ("ROWBACKGROUNDS", (0, 1), (-1, -1),
     [colors.HexColor("#f8f9fa"), colors.white]),
    ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#bdbdbd")),
]))
story.append(t)
story.append(Spacer(1, 0.8 * cm))

# ── Detailed Explanations ──────────────────────────────────────────────────
story.append(PageBreak())
story.append(Paragraph("3  Detailed Fix Explanations", heading2))
story.append(Paragraph(
    "Each entry below follows the same structure: "
    "<b>What the problem was → What an attacker could do → What we changed → "
    "Why this is safe for existing users → SRS link</b>.",
    body,
))
story.append(Spacer(1, 0.3 * cm))

# ─ helper: single fix block ─────────────────────────────────────────────────
def fix_block(ref, title, severity, what_was_wrong, attacker_could,
              what_changed, safe_for_users, srs_link):
    colour_map = {"LOW": "#2e7d32", "MEDIUM": "#e65100", "HIGH": "#b71c1c"}
    c = colour_map.get(severity, "#000000")
    badge = (
        f'<font color="{c}"><b>[{severity}]</b></font>'
    )
    elements = [
        Paragraph(f"{ref} — {title}  {badge}", heading3),
        fix_table([
            ("Problem", what_was_wrong),
            ("Attacker risk", attacker_could),
            ("Fix applied", what_changed),
            ("User impact", safe_for_users),
        ]),
        srs_box(srs_link),
        Spacer(1, 0.3 * cm),
    ]
    return KeepTogether(elements)


story.append(fix_block(
    "L-01", "Weak Password Policy", "LOW",
    "Passwords only needed to be 8 characters long, with no requirement "
    "for uppercase letters or numbers. Short, all-lowercase passwords are "
    "cracked very quickly by automated tools.",
    "An attacker who obtains a stolen password hash (e.g. from a database "
    "backup) could crack it in seconds using a dictionary attack on a laptop.",
    "The minimum length is now 10 characters, and the password must contain "
    "at least one uppercase letter and one digit. This is enforced both when "
    "a user first sets a password and when they change it via /auth/change-password.",
    "Existing user accounts are not affected immediately — only new passwords "
    "set after this change must meet the stronger rules. Current sessions continue "
    "to work without interruption.",
    "NFR-1 (Security) — the system must protect stored credentials against "
    "brute-force attacks. Longer, more complex passwords directly reduce "
    "the number of guesses an attacker needs.",
))

story.append(fix_block(
    "L-02", "Weak or Default JWT Secret", "LOW",
    "The JSON Web Token (JWT) secret key was either a known placeholder "
    "('changeme') or too short. A JWT is like a signed stamp on every login "
    "session. If the signing key is weak, an attacker can forge valid session "
    "tokens without knowing any password.",
    "A forged JWT lets an attacker log in as any user — including SUPER_ADMIN — "
    "without entering a password at all.",
    "The application now validates at startup that the JWT_SECRET environment "
    "variable is at least 32 characters long and is not the default placeholder. "
    "The .env file was updated with a real 128-character random hex key.",
    "No change to login behaviour — users log in and receive tokens exactly as "
    "before. The secret only needs to be set once by the system administrator.",
    "NFR-1 (Security), Architecture §14 (secrets from environment). The "
    "architecture document explicitly states secrets must come from the "
    "environment, not the source code.",
))

story.append(fix_block(
    "L-03", "Username Enumeration via Timing", "LOW",
    "When someone tried to log in with a username that does not exist in the "
    "database, the server replied almost instantly (no password hash to check). "
    "When a real username was entered, the server took slightly longer "
    "(Argon2 password hashing takes ~0.1 s). "
    "An attacker can measure these timing differences to find valid usernames.",
    "An attacker can silently build a list of valid usernames by trying many "
    "names and measuring response times. This is the first step toward a "
    "targeted brute-force or credential-stuffing attack.",
    "When a username is not found, the server now performs a fake (dummy) "
    "Argon2 hash anyway before replying. This makes every login attempt take "
    "the same amount of time regardless of whether the username exists. "
    "The server still returns an identical error message in both cases.",
    "No visible change to the user. Invalid login attempts still return the "
    "same generic 'incorrect credentials' message.",
    "NFR-1 (Security). Timing equalisation is a standard defensive technique "
    "recommended for any authentication endpoint.",
))

story.append(fix_block(
    "L-04", "Regional User Could Call Admin-Only Mutations", "LOW",
    "Several endpoints that create, update, or delete data were protected by "
    "get_current_admin, which accepts any logged-in user including Regional Users "
    "(the lowest privilege role). Regional Users are supposed to be read-only.",
    "A Regional User could directly call the API (bypassing the frontend UI) "
    "to create or modify branches, utility accounts, or trigger scraping jobs — "
    "actions they are not authorised to perform.",
    "All mutation endpoints (create, update, bulk upload commit, trigger scrape, "
    "retry scrape) now use require_admin_or_above, which explicitly rejects "
    "Regional Users with a 403 Forbidden error.",
    "No change for Admin or Super Admin users — they work exactly as before. "
    "Regional Users still have full read access. Their inability to mutate "
    "data matches the role design described in the SRS.",
    "NFR-1 (Security), FR-5 (RBAC — role-based access control). The SRS "
    "defines three roles with different permissions; this fix makes the code "
    "match that specification.",
))

story.append(fix_block(
    "M-01", "Debug Mode and API Docs Exposed in Production", "MEDIUM",
    "The DEBUG flag was True by default. In debug mode, FastAPI serves "
    "interactive API documentation (/docs and /redoc) that lists every "
    "endpoint, its parameters, and lets anyone try them — including unauthenticated ones. "
    "Debug mode also enables detailed error tracebacks sent back to callers.",
    "An attacker can read the full API surface without logging in, making "
    "reconnaissance trivially easy. Detailed error tracebacks can reveal "
    "internal file paths and library versions useful for crafting more "
    "targeted attacks.",
    "DEBUG now defaults to False. The /docs and /redoc pages are only served "
    "when DEBUG=True. The startup validator rejects a weak JWT secret "
    "regardless of debug mode, so mis-configuration is caught at launch.",
    "No change for end users — they use the frontend, not the API docs. "
    "Developers can still enable DEBUG=True in their local .env file.",
    "NFR-1 (Security). Hiding implementation details from unauthenticated "
    "parties is a basic principle of defence in depth.",
))

story.append(fix_block(
    "M-02", "Security Headers Missing from API Responses", "MEDIUM",
    "HTTP responses from the backend contained no security-related headers. "
    "Modern browsers rely on these headers as a second line of defence against "
    "several common web attacks.",
    "Without these headers, attacks such as clickjacking (embedding the app "
    "inside a hidden iframe), MIME-type confusion, and information leakage "
    "through the Referer header are easier to carry out.",
    "A middleware layer was added to every API response that sets: "
    "X-Content-Type-Options: nosniff (stops MIME confusion), "
    "X-Frame-Options: DENY (blocks iframe embedding), "
    "Referrer-Policy: strict-origin (limits URL leakage), "
    "Permissions-Policy (disables unused browser features), and "
    "Strict-Transport-Security (enforces HTTPS in production).",
    "Invisible to end users — these headers are processed by the browser "
    "automatically. All existing features continue to work.",
    "NFR-1 (Security). These are OWASP-recommended baseline HTTP security "
    "headers for any web API.",
))

story.append(fix_block(
    "M-03", "No Rate Limiting on Login or Access Requests", "MEDIUM",
    "The login endpoint accepted unlimited attempts. An attacker could try "
    "thousands of password guesses per minute. Similarly, the public "
    "access-request form had no throttle, allowing spam flooding.",
    "Automated password guessing (brute force) could compromise accounts with "
    "weak passwords. The access-request queue could be filled with fake "
    "requests, burying real ones.",
    "A Redis-based rate limiter was added: login is capped at 10 attempts "
    "per IP address per 5 minutes; access requests are capped at 3 per IP "
    "per hour. Exceeding the limit returns HTTP 429 (Too Many Requests). "
    "The limiter is fail-open — if Redis is unavailable, requests are "
    "allowed through to avoid blocking legitimate users.",
    "Legitimate users almost never hit these limits during normal use. "
    "If they do (e.g. mistyping a password many times), they receive a "
    "clear 'Too many attempts, please wait' message.",
    "NFR-1 (Security). Rate limiting is a standard defence against "
    "brute-force and denial-of-service attacks on authentication endpoints.",
))

story.append(PageBreak())
story.append(fix_block(
    "M-04", "Logout Did Not Invalidate the JWT Server-Side", "MEDIUM",
    "A JWT (JSON Web Token) is a self-contained session ticket with an "
    "expiry time. Once issued, a JWT is valid until it expires — there is "
    "no built-in way for the server to revoke it. When the logout endpoint "
    "was called, it returned success, but the old token remained usable "
    "until its 8-hour expiry.",
    "If an attacker obtained a user's token (e.g. from browser memory), "
    "they could keep using it for up to 8 hours after the user had logged out.",
    "Each JWT now contains a unique ID (called JTI — JWT ID). When a user "
    "logs out, that JTI is stored in Redis under a deny-list key that expires "
    "after 8 hours (matching the token lifetime). Every subsequent request "
    "checks this list and rejects deny-listed tokens immediately.",
    "Logout now truly ends the session — exactly what users expect. "
    "The frontend behaviour is unchanged; it already calls /auth/logout. "
    "If the user loses connectivity and cannot reach logout, the token "
    "still expires naturally after 8 hours.",
    "NFR-1 (Security), FR-8.1 (audit of logout events). "
    "Server-side session revocation is required for any system where "
    "session hijacking is a concern.",
))

story.append(fix_block(
    "M-05", "Audit Log Readable by Admin Role", "MEDIUM",
    "The audit log endpoints (/audit-logs) were accessible to the ADMIN "
    "role. The audit log records every admin action — including failed login "
    "attempts and who approved or rejected access requests. This is sensitive "
    "operational data.",
    "An Admin could read their own audit trail and potentially detect that "
    "their account is under investigation, or read other Admins' activity "
    "to gain information about colleague actions.",
    "All three audit log endpoints now require the SUPER_ADMIN role. "
    "Admin and Regional User accounts receive a 403 Forbidden error.",
    "Admin users have not previously had a use case requiring access to the "
    "raw audit log — the frontend does not expose audit log navigation to "
    "Admins. This change matches the intended access model.",
    "NFR-7 (Auditability), FR-8.1–FR-8.5 (audit log requirements). "
    "The SRS specifies that audit records must be trustworthy and tamper-evident. "
    "Restricting who can read them limits the risk of an insider covering tracks.",
))

story.append(fix_block(
    "M-06", "KE Portal TLS Certificate Bypassed", "MEDIUM",
    "The Playwright browser used to scrape the KE (K-Electric) utility "
    "portal was launched with the flag --ignore-certificate-errors. This "
    "tells the browser to accept invalid or untrusted HTTPS certificates.",
    "With certificate errors suppressed, a network-level attacker (on the "
    "same path between the server and the KE portal) could intercept and "
    "modify the scraped data without being detected. This is called a "
    "man-in-the-middle (MITM) attack.",
    "The --ignore-certificate-errors flag was removed. The browser now "
    "validates the KE portal's TLS certificate before accepting data from it.",
    "If the KE portal has a valid certificate (as it should in production), "
    "scraping works exactly as before. If the portal's certificate is invalid, "
    "the scraper will fail and raise an alert — which is the correct behaviour "
    "rather than silently accepting a potentially forged response.",
    "NFR-1 (Security). TLS certificate validation is a fundamental requirement "
    "for any system that exchanges data over HTTPS.",
))

story.append(fix_block(
    "M-07", "Duplicate Scrape Jobs Could Be Triggered", "MEDIUM",
    "The /scraping/trigger/{account_id} endpoint did not check whether a "
    "scrape job was already running for that account. Clicking trigger twice "
    "or rapidly would create two jobs, wasting resources and potentially "
    "causing duplicate bill entries.",
    "A user (or an automated script) could flood the system with redundant "
    "jobs for the same account, overwhelming the worker queue.",
    "Before creating a new job, the endpoint now checks for any existing "
    "PENDING or RUNNING job for that account. If one exists, it returns "
    "HTTP 409 Conflict with the ID of the existing job, and no new job "
    "is created.",
    "Users see a clear message telling them a job is already active and "
    "which job ID to monitor. The trigger button behaviour is unchanged "
    "for the first click.",
    "NFR-4 (Reliability), FR-3.4 (idempotent bill retrieval). "
    "The architecture document notes that the system must handle retries safely. "
    "Deduplication at the trigger level is the first line of that defence.",
))

story.append(fix_block(
    "H-01", "Hardcoded Database Password in Utility Scripts", "HIGH",
    "Three one-off Python scripts in the extras/ folder contained a real "
    "database password hard-coded as a string literal: "
    "'password': 'zaranoor230681'. These scripts live in the Git repository.",
    "Anyone who can read the Git history — including collaborators, auditors, "
    "or an attacker who obtains a copy of the repository — can see the "
    "real database password. Once in Git history, it is extremely difficult "
    "to fully remove.",
    "The hard-coded password was replaced with os.environ.get('DB_PASSWORD', ''). "
    "The same pattern was applied to the host, user, and database name. "
    "The scripts now read credentials from environment variables at runtime, "
    "matching the approach used everywhere else in the project.",
    "The scripts work exactly as before — the person running them just "
    "needs to export DB_PASSWORD=... in their shell first, or use a .env file. "
    "This is standard practice for any database-connected script.",
    "Architecture §14 (Configuration & secrets — environment-driven). "
    "The backend architecture document explicitly requires that 'DB credentials, "
    "JWT secret, and portal credentials come from the environment, never the codebase.'",
))

story.append(PageBreak())
story.append(fix_block(
    "H-03", "Failed Login Attempts Not Logged with IP Address", "HIGH",
    "When a login attempt failed (wrong password or unknown username), "
    "the audit log wrote the event but did not record the IP address of "
    "the caller. Without IP addresses, it is impossible to detect a "
    "brute-force attack from a single source.",
    "An attacker can make thousands of login attempts from one IP address. "
    "Without IP logging, the system has no evidence to identify or block "
    "the source after the fact.",
    "Two changes were made: (1) the write_audit() function now accepts an "
    "optional ip_address parameter and stores it in the audit_log row; "
    "(2) both successful and failed login events now pass the caller's IP "
    "address from the HTTP request into the audit record.",
    "The audit log data becomes richer — more information is stored, "
    "nothing is removed. Existing audit queries continue to work. "
    "The IP field is nullable, so older records without an IP are unaffected.",
    "NFR-7 (Auditability), FR-8.1 (log user login events). "
    "The architecture document states 'everything is traceable'. "
    "Tracing a login attempt requires knowing where it came from.",
))

story.append(fix_block(
    "H-04", "Dashboard Endpoints Ignored Region Scope", "HIGH",
    "The dashboard summary, expenditure, branches, upcoming-dues, recent-jobs, "
    "and top-exposure endpoints returned data for all regions when called by "
    "a Regional User. The get_region_scope() dependency existed but was not "
    "connected to the internal _area_filter() helper function.",
    "A Regional User in Region A could see financial data and branch details "
    "for Region B, C, and every other region — violating data confidentiality "
    "between regions.",
    "The _area_filter() helper was extended with an optional region_id parameter. "
    "All six dashboard endpoints now call get_region_scope() and pass its result "
    "to _area_filter(). Regional Users automatically see only their region's data. "
    "Admins and Super Admins see everything as before.",
    "Regional Users now see a correctly filtered dashboard — which is what "
    "they should have always seen. Admin and Super Admin dashboards are "
    "completely unchanged.",
    "NFR-1 (Security), FR-5 (RBAC and region scope). "
    "The SRS defines Regional User as restricted to their assigned region. "
    "This fix makes the dashboard match that specification.",
))

story.append(fix_block(
    "H-05", "GET /branches/{id} Exposed Across Regions", "HIGH",
    "A Regional User could call GET /branches/123 for any branch ID, "
    "even one in a different region. The endpoint had authentication "
    "but no region check.",
    "A Regional User could enumerate all branch details across every "
    "region, exposing confidential organisational structure.",
    "The endpoint now calls get_region_scope() and compares the branch's "
    "region_id with the user's assigned region. If they do not match, "
    "the server returns 404 Not Found (not 403 Forbidden — returning 404 "
    "avoids confirming that the branch exists at all).",
    "Regional Users only see branches in their own region, which is the "
    "intended behaviour. Admin and Super Admin see all branches as before.",
    "NFR-1 (Security), FR-5 (RBAC). The 404-not-403 pattern is the "
    "standard way to enforce object-level access control — it is "
    "recommended by OWASP as defence against IDOR (Insecure Direct "
    "Object Reference) attacks.",
))

story.append(fix_block(
    "H-06", "GET /accounts/* Exposed Across Regions", "HIGH",
    "GET /accounts/{id}, GET /accounts/{id}/bills, and "
    "GET /accounts/{id}/scrape-history had no region scope check. "
    "A Regional User could fetch account details, bill history, and "
    "scrape logs for accounts outside their region.",
    "Same as H-05 but for utility accounts and their financial data — "
    "more sensitive because it includes bill amounts and payment status.",
    "All three read endpoints now accept _region_scope from get_region_scope(). "
    "If the account's branch → area → region chain does not match the user's "
    "region, the endpoint returns 404. "
    "Mutation endpoints (create, update, bulk commit) were already restricted "
    "to ADMIN by this session; that restriction was confirmed and reinforced.",
    "Regional Users see only accounts in their own region. No change for "
    "Admin or Super Admin. All account detail, bill list, and scrape history "
    "features work exactly as before within the allowed scope.",
    "NFR-1 (Security), FR-5 (RBAC). Consistent with the pattern "
    "applied to branches (H-05) — OWASP IDOR defence.",
))

story.append(fix_block(
    "H-07", "GET /bills/{id}/history Ignored Region Scope", "HIGH",
    "The bill status history endpoint had region scope applied in "
    "GET /bills/{id} and POST /bills/{id}/status, but not in "
    "GET /bills/{id}/history. A Regional User could read the full "
    "status history of any bill by ID.",
    "A Regional User could see payment history and manual-pay notes "
    "for bills in other regions.",
    "The same region scope check used in mark_bill_paid was added to "
    "get_bill_history. If the bill's account → branch → area → region "
    "does not match the user's region, the endpoint returns 404.",
    "Consistent region enforcement across all three bill endpoints. "
    "No visible change for any user within their own region.",
    "NFR-1 (Security), FR-5 (RBAC). Completing the region scope "
    "enforcement that was already in place for the other bill endpoints.",
))

story.append(fix_block(
    "H-08", "Health Check DB Endpoint Was Unauthenticated", "HIGH",
    "GET /health/db-check returned row counts from every major database "
    "table (branches, accounts, bills, etc.). This endpoint had no "
    "authentication check.",
    "Any person on the internet could call /health/db-check and learn "
    "how many branches, accounts, and bills are in the system — "
    "organisational intelligence that should be internal.",
    "The endpoint now requires a valid JWT (uses get_current_admin). "
    "Unauthenticated callers receive 401 Unauthorised. "
    "The basic /health endpoint (which only checks if the server is "
    "running) remains public, as required for load-balancer health checks.",
    "Admins and Super Admins can still check database statistics — they "
    "just need to be logged in first. This matches how every other "
    "data endpoint works.",
    "NFR-1 (Security). The basic health check remains public because "
    "that is required for infrastructure monitoring (load balancer "
    "health probes do not carry auth tokens).",
))

story.append(fix_block(
    "H-09", "Alert Acknowledge/Resolve Ignored Region Scope", "HIGH",
    "A Regional User could acknowledge or resolve alerts for branches "
    "in other regions. These are state-changing operations (alert status "
    "goes from OPEN → ACKNOWLEDGED → RESOLVED).",
    "A Regional User in Region A could mark Region B's critical alerts "
    "as resolved, hiding active problems from Region B's monitoring view.",
    "Both acknowledge_alert and resolve_alert now call get_region_scope() "
    "and check the alert's branch → area → region against the user's region. "
    "If they do not match, the server returns 404 (not 403, for the same "
    "IDOR reason as H-05).",
    "Regional Users can only manage alerts in their own region. "
    "Admins and Super Admins manage all alerts as before. "
    "The alert list and unread-count endpoints already had region scope "
    "applied — this fix completes the set.",
    "NFR-1 (Security), FR-5 (RBAC), FR-7 (alert lifecycle). "
    "The SRS requires that Regional Users operate within their assigned region.",
))

story.append(fix_block(
    "H-10", "Bulk Upload Accepted Any File Type and Size", "HIGH",
    "The bulk upload preview endpoints for branches and accounts checked "
    "only the file extension (.xlsx). A malicious file with a .xlsx "
    "extension but containing harmful content could be submitted. "
    "There was also no file size limit, so very large files could "
    "exhaust server memory.",
    "A user could upload a multi-gigabyte file, crashing the server "
    "(denial of service). A crafted file could potentially exploit "
    "vulnerabilities in the Excel parsing library.",
    "Two guards were added immediately after the file content is read: "
    "(1) a size check — files over 10 MB are rejected with 413 Too Large; "
    "(2) a magic-byte check — the first 4 bytes must be PK\\x03\\x04 (the "
    "ZIP header that all .xlsx files start with). "
    "A file with a .xlsx extension but wrong content fails at this check "
    "before the Excel parser ever sees it.",
    "Legitimate .xlsx files are always under 10 MB for any reasonable "
    "branch or account list. The check is invisible to normal users. "
    "Invalid files receive a clear error message.",
    "NFR-1 (Security). File upload validation is listed as a "
    "critical control in OWASP's guidelines for file upload functionality. "
    "The magic-byte check is more reliable than extension checking alone "
    "because the extension can be changed but the file content cannot.",
))

# ── Flagged Questions ───────────────────────────────────────────────────────
story.append(Paragraph("4  Items Flagged for User Decision", heading2))
story.append(Paragraph(
    "Two findings were not fixed automatically because they require a "
    "decision that changes expected user behaviour or depends on "
    "information only the system owner can provide.",
    body,
))
story.append(Spacer(1, 0.2 * cm))

story.append(Paragraph("H-02  JWT Tokens Stored in localStorage", heading3))
story.append(Paragraph(
    "The frontend stores the JWT in localStorage (browser storage). "
    "This makes tokens readable by any JavaScript running on the page "
    "(including injected scripts if there were ever an XSS vulnerability). "
    "The secure alternative is to store the token in an HttpOnly cookie, "
    "which JavaScript cannot read.",
    body,
))
story.append(Paragraph(
    "<b>Why not fixed automatically:</b> Moving from localStorage to "
    "HttpOnly cookies requires changes to the React frontend and changes "
    "to how the backend sets and reads the token. This is a significant "
    "frontend refactor that could introduce regressions if done quickly.",
    note,
))
story.append(Spacer(1, 0.3 * cm))

story.append(Paragraph("M-06 (part)  KE Portal Production URL", heading3))
story.append(Paragraph(
    "The KE scraper's portal URL is configured in ke.py. "
    "To verify the TLS certificate fix works correctly in production, "
    "the production portal URL needs to be confirmed. "
    "If the portal uses a certificate issued by an internal CA, "
    "that CA certificate may need to be installed on the server.",
    body,
))
story.append(Paragraph(
    "<b>Why not fixed automatically:</b> The production URL and "
    "certificate chain are operational details only the system owner knows.",
    note,
))

# ── Closing ─────────────────────────────────────────────────────────────────
story.append(Spacer(1, 0.8 * cm))
story.append(section_divider())
story.append(Paragraph("5  How the Fixes Map to the Architecture Principles", heading2))

mapping_data = [
    [Paragraph("<b>Architecture principle</b>", body),
     Paragraph("<b>Fixes that implement it</b>", body)],
    [Paragraph("NFR-1 Security — protect data and access paths", body),
     Paragraph("L-01, L-02, L-03, M-01, M-02, M-03, M-06, H-08, H-10", body)],
    [Paragraph("NFR-7 Auditability — everything is traceable", body),
     Paragraph("M-04 (logout logged + token revoked), H-03 (IP in login audit), M-05 (audit restricted to Super Admin)", body)],
    [Paragraph("NFR-4 Reliability — fail safely", body),
     Paragraph("M-07 (dedup guard prevents duplicate jobs)", body)],
    [Paragraph("FR-5 RBAC — enforce role and region boundaries", body),
     Paragraph("L-04, H-04, H-05, H-06, H-07, H-09", body)],
    [Paragraph("Architecture §14 — secrets from environment only", body),
     Paragraph("L-02 (JWT secret validation), H-01 (extras scripts)", body)],
]
mt = Table(mapping_data, colWidths=[8 * cm, 8 * cm], repeatRows=1)
mt.setStyle(TableStyle([
    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#37474f")),
    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
    ("FONTSIZE", (0, 0), (-1, -1), 9),
    ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ("TOPPADDING", (0, 0), (-1, -1), 5),
    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ("ROWBACKGROUNDS", (0, 1), (-1, -1),
     [colors.HexColor("#f8f9fa"), colors.white]),
    ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#bdbdbd")),
]))
story.append(mt)

story.append(Spacer(1, 0.5 * cm))
story.append(Paragraph(
    "Every fix in this document falls under at least one of the above "
    "architecture principles. No fix contradicts any principle — the changes "
    "make the implementation closer to what the design documents already required.",
    body,
))
story.append(Spacer(1, 0.5 * cm))
story.append(section_divider())
story.append(Paragraph(
    "Document generated automatically from the BillTracker security review session. "
    "Date: 2026-06-28.",
    ParagraphStyle("Footer", parent=body, fontSize=8,
                   textColor=colors.HexColor("#9e9e9e")),
))

# ---------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------
doc.build(story)
print(f"PDF written to {OUTPUT}")