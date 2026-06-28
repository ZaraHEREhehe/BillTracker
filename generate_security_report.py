r"""
Security audit report generator — BillTracker (Askari Bank)
Run from the project root:
    backend\.venv\Scripts\python.exe generate_security_report.py
Output: security_audit_report.pdf
"""

import os
import sys
from datetime import date
from playwright.sync_api import sync_playwright

TODAY = date.today().strftime("%d %B %Y")

HTML = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<style>
  @page {{ margin: 18mm 16mm 18mm 16mm; }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    font-family: 'Segoe UI', Arial, sans-serif;
    font-size: 9.5pt;
    color: #1a2332;
    line-height: 1.55;
    background: #fff;
  }}

  /* Cover */
  .cover {{
    page-break-after: always;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: linear-gradient(145deg, #0f1c2e 0%, #1a3050 55%, #1e4976 100%);
    color: #fff;
    padding: 60px 50px;
    text-align: center;
  }}
  .cover-logo {{
    font-size: 11pt;
    letter-spacing: 4px;
    text-transform: uppercase;
    color: #8fb8e8;
    margin-bottom: 40px;
    border: 1px solid #3a5a80;
    padding: 6px 22px;
    border-radius: 3px;
  }}
  .cover h1 {{ font-size: 28pt; font-weight: 700; line-height: 1.2; margin-bottom: 14px; color: #fff; }}
  .cover-sub {{ font-size: 13pt; color: #8fb8e8; margin-bottom: 50px; }}
  .cover-meta {{ border-top: 1px solid #3a5a80; padding-top: 30px; width: 100%; max-width: 520px; }}
  .cover-meta-row {{ display: flex; justify-content: space-between; padding: 6px 0; font-size: 9pt; color: #aac8e8; border-bottom: 1px solid #2a4060; }}
  .cover-meta-row span:last-child {{ color: #fff; font-weight: 600; }}
  .cover-badge {{ display: inline-block; background: #c0392b; color: #fff; font-size: 10pt; font-weight: 700; letter-spacing: 2px; padding: 7px 22px; border-radius: 3px; margin-top: 36px; }}

  /* Typography */
  h2 {{ font-size: 14pt; font-weight: 700; color: #0f3460; border-bottom: 2.5px solid #0f3460; padding-bottom: 5px; margin: 28px 0 14px 0; page-break-after: avoid; }}
  h3 {{ font-size: 10.5pt; font-weight: 700; margin: 18px 0 6px 0; page-break-after: avoid; }}

  /* Summary cards */
  .summary-grid {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 18px 0 24px 0; }}
  .summary-card {{ border-radius: 6px; padding: 14px 12px; text-align: center; }}
  .summary-card .num {{ font-size: 26pt; font-weight: 700; line-height: 1; }}
  .summary-card .lbl {{ font-size: 8pt; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 4px; }}
  .card-crit {{ background: #fdecea; color: #c0392b; border: 1px solid #e8b4b0; }}
  .card-high {{ background: #fef3e2; color: #d35400; border: 1px solid #f0c890; }}
  .card-med  {{ background: #fef9e2; color: #b7770d; border: 1px solid #e8d890; }}
  .card-low  {{ background: #e8f5e9; color: #2e7d32; border: 1px solid #a5d6a7; }}

  /* Badges */
  .badge {{ display: inline-block; font-size: 7.5pt; font-weight: 700; letter-spacing: 1px; padding: 2px 9px; border-radius: 3px; text-transform: uppercase; vertical-align: middle; margin-left: 6px; }}
  .b-critical {{ background:#c0392b; color:#fff; }}
  .b-high     {{ background:#d35400; color:#fff; }}
  .b-medium   {{ background:#b7770d; color:#fff; }}
  .b-low      {{ background:#2e7d32; color:#fff; }}

  /* Finding cards */
  .finding {{ border-left: 4px solid #ccc; border-radius: 0 5px 5px 0; background: #f9fafb; margin: 14px 0; padding: 13px 16px; page-break-inside: avoid; }}
  .finding.crit {{ border-left-color: #c0392b; background: #fffafa; }}
  .finding.high {{ border-left-color: #d35400; background: #fffcfa; }}
  .finding.med  {{ border-left-color: #b7770d; background: #fdfdf8; }}
  .finding.low  {{ border-left-color: #2e7d32; background: #f8fdf8; }}
  .finding-title {{ font-size: 10.5pt; font-weight: 700; display: flex; align-items: baseline; gap: 6px; margin-bottom: 7px; flex-wrap: wrap; }}
  .finding-id {{ font-size: 8pt; font-weight: 700; letter-spacing: 1px; color: #555; white-space: nowrap; }}
  .finding-meta {{ display: grid; grid-template-columns: auto 1fr; gap: 2px 14px; font-size: 8.5pt; color: #444; margin-bottom: 9px; }}
  .finding-meta .key {{ font-weight: 600; color: #333; white-space: nowrap; }}
  .finding p {{ margin-bottom: 7px; font-size: 9pt; }}

  /* Code */
  pre, code {{ font-family: 'Consolas', 'Courier New', monospace; font-size: 8pt; }}
  pre {{ background: #1e2a3a; color: #e0e8f0; border-radius: 4px; padding: 10px 14px; overflow: hidden; margin: 8px 0; line-height: 1.6; }}
  code {{ background: #eef0f3; color: #c0392b; padding: 1px 5px; border-radius: 3px; }}

  /* Impact / Recommendation */
  .impact-box, .rec-box {{ border-radius: 4px; padding: 8px 12px; margin: 7px 0; font-size: 8.5pt; }}
  .impact-box {{ background: #fdecea; border-left: 3px solid #c0392b; color: #7b1a14; }}
  .rec-box {{ background: #e8f5e9; border-left: 3px solid #2e7d32; color: #1b5e20; }}
  .impact-box strong, .rec-box strong {{ display: block; margin-bottom: 2px; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.8px; }}

  /* Tables */
  table {{ width: 100%; border-collapse: collapse; font-size: 8.5pt; margin: 14px 0; }}
  th {{ background: #0f3460; color: #fff; padding: 7px 10px; text-align: left; font-weight: 600; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.8px; }}
  td {{ padding: 6px 10px; border-bottom: 1px solid #e4e8ef; vertical-align: top; }}
  tr:nth-child(even) td {{ background: #f5f7fa; }}
  .sev-c {{ color: #c0392b; font-weight: 700; }}
  .sev-h {{ color: #d35400; font-weight: 700; }}
  .sev-m {{ color: #b7770d; font-weight: 700; }}
  .sev-l {{ color: #2e7d32; font-weight: 700; }}

  .pb {{ page-break-before: always; }}
  p {{ margin-bottom: 7px; }}

  .footer-note {{ margin-top: 30px; padding: 12px 16px; background: #f0f4f8; border: 1px solid #c8d4e0; border-radius: 5px; font-size: 8pt; color: #4a5568; }}
  ul {{ margin: 6px 0 6px 18px; }}
  ul li {{ margin-bottom: 3px; font-size: 9pt; }}
</style>
</head>
<body>

<!-- COVER -->
<div class="cover">
  <div class="cover-logo">Askari Bank · Internal Use Only</div>
  <h1>Pre-Deployment Security Audit</h1>
  <div class="cover-sub">Utility Bill Tracking System (BillTracker)</div>
  <div class="cover-meta">
    <div class="cover-meta-row"><span>Report Date</span><span>{TODAY}</span></div>
    <div class="cover-meta-row"><span>System</span><span>BillTracker v1.0 — FastAPI + React</span></div>
    <div class="cover-meta-row"><span>Scope</span><span>Full stack — API, frontend, configuration, infrastructure</span></div>
    <div class="cover-meta-row"><span>Audit Method</span><span>Manual source-code review (100% codebase coverage)</span></div>
    <div class="cover-meta-row"><span>Classification</span><span>CONFIDENTIAL — Internal Only</span></div>
  </div>
  <div class="cover-badge">⚠ NOT CLEARED FOR PRODUCTION</div>
</div>

<!-- EXECUTIVE SUMMARY -->
<h2>1. Executive Summary</h2>

<p>This report documents the findings of a comprehensive manual security audit of the BillTracker system — a utility bill tracking platform handling real branch financial data for Askari Bank — conducted immediately prior to planned production deployment. The audit covered the full technology stack: FastAPI backend, React frontend, Celery workers, scraping providers, configuration files, environment secrets, and role-based access control across every API endpoint.</p>

<p>The audit identified <strong>25 distinct vulnerabilities</strong> across four severity levels after two complete review passes of the entire codebase. Three are rated <strong>Critical</strong> and block any production deployment. Nine are rated <strong>High</strong>. Seven are rated <strong>Medium</strong>. Six are rated <strong>Low</strong>.</p>

<p>The most severe findings include: a default JWT secret that permits complete authentication bypass without a password; a real database root password committed into git-tracked script files; entire dashboard data exposed to Regional Users without regional scoping; and five API endpoints where Regional Users can access records from any region by guessing numeric IDs.</p>

<div class="summary-grid">
  <div class="summary-card card-crit"><div class="num">3</div><div class="lbl">Critical</div></div>
  <div class="summary-card card-high"><div class="num">9</div><div class="lbl">High</div></div>
  <div class="summary-card card-med"><div class="num">7</div><div class="lbl">Medium</div></div>
  <div class="summary-card card-low"><div class="num">6</div><div class="lbl">Low</div></div>
</div>

<div class="footer-note">
  <strong>Methodology:</strong> All findings were discovered through manual line-by-line review of every source file in the repository. Two full review passes were conducted — the second pass re-reading all files after the first to catch issues that only become visible once the full system is understood. No automated scanner was used. Every finding has been verified against the actual source code.
</div>

<!-- FINDINGS TABLE -->
<h2 class="pb">2. Complete Findings Index</h2>

<table>
  <thead>
    <tr><th>ID</th><th>Title</th><th>Severity</th><th>Category</th><th>Affected Component</th></tr>
  </thead>
  <tbody>
    <tr><td>C-01</td><td>Default JWT Secret — Full Authentication Bypass</td><td class="sev-c">CRITICAL</td><td>Authentication</td><td>backend/.env</td></tr>
    <tr><td>C-02</td><td>Real DB Password in Git-Tracked Files (3 files)</td><td class="sev-c">CRITICAL</td><td>Secrets Management</td><td>extras/*.py</td></tr>
    <tr><td>C-03</td><td>DEBUG=True Exposes Stack Traces and Public API Docs</td><td class="sev-c">CRITICAL</td><td>Configuration</td><td>backend/.env, app/main.py</td></tr>
    <tr><td>H-01</td><td>Audit Log API Has No Role Enforcement (Documented, Unfixed)</td><td class="sev-h">HIGH</td><td>Broken Access Control</td><td>routers/audit_logs.py</td></tr>
    <tr><td>H-02</td><td>JWT Stored in localStorage — Extractable by Any XSS</td><td class="sev-h">HIGH</td><td>Session / Token Storage</td><td>context/AuthContext.jsx</td></tr>
    <tr><td>H-03</td><td>No Rate Limiting on Login — Brute Force Trivially Possible</td><td class="sev-h">HIGH</td><td>Authentication</td><td>routers/auth.py</td></tr>
    <tr><td>H-04</td><td>File Uploads Have No Size Limit — Memory Exhaustion DoS</td><td class="sev-h">HIGH</td><td>Input Validation / DoS</td><td>routers/branches.py, accounts.py</td></tr>
    <tr><td>H-05</td><td>IDOR: Region Scope Missing on Seven Read Endpoints</td><td class="sev-h">HIGH</td><td>Broken Access Control</td><td>routers/accounts.py, bills.py, branches.py</td></tr>
    <tr><td>H-06</td><td>Dashboard Endpoints Have No Region Scope — Cross-Region Data Leak</td><td class="sev-h">HIGH</td><td>Broken Access Control</td><td>routers/dashboard.py (all 5 endpoints)</td></tr>
    <tr><td>H-07</td><td>Logout Is Stateless — Tokens Remain Valid 8h After Logout</td><td class="sev-h">HIGH</td><td>Session Management</td><td>routers/auth.py</td></tr>
    <tr><td>H-08</td><td>No Audit Trail for Login / Failed Login / Logout Events</td><td class="sev-h">HIGH</td><td>Audit &amp; Logging</td><td>routers/auth.py</td></tr>
    <tr><td>H-09</td><td>Alert Acknowledge/Resolve Has No Region Scope (State IDOR)</td><td class="sev-h">HIGH</td><td>Broken Access Control</td><td>routers/alerts.py</td></tr>
    <tr><td>M-01</td><td>Scraping Trigger and Retry Open to Regional Users</td><td class="sev-m">MEDIUM</td><td>Broken Access Control</td><td>routers/scraping.py</td></tr>
    <tr><td>M-02</td><td>Branch and Account Mutations Open to Regional Users</td><td class="sev-m">MEDIUM</td><td>Broken Access Control</td><td>routers/branches.py, accounts.py</td></tr>
    <tr><td>M-03</td><td>Public Access-Request Endpoint Has No Rate Limit</td><td class="sev-m">MEDIUM</td><td>Input Validation / DoS</td><td>routers/users.py</td></tr>
    <tr><td>M-04</td><td>No Security Response Headers (CSP, X-Frame, HSTS, etc.)</td><td class="sev-m">MEDIUM</td><td>Configuration</td><td>app/main.py</td></tr>
    <tr><td>M-05</td><td>IP Address Never Captured in Audit Log</td><td class="sev-m">MEDIUM</td><td>Audit &amp; Logging</td><td>core/audit.py, all routers</td></tr>
    <tr><td>M-06</td><td>KE Scraper Disables SSL Verification — MITM Risk</td><td class="sev-m">MEDIUM</td><td>Cryptography / Infrastructure</td><td>scraping/providers/ke.py</td></tr>
    <tr><td>M-07</td><td>Duplicate Scrape Jobs — No Active-Job Guard on Trigger</td><td class="sev-m">MEDIUM</td><td>Business Logic</td><td>routers/scraping.py</td></tr>
    <tr><td>L-01</td><td>Weak Password Policy — 8 Characters, No Complexity</td><td class="sev-l">LOW</td><td>Authentication</td><td>routers/auth.py</td></tr>
    <tr><td>L-02</td><td>Email Not Validated in Access Requests (str, not EmailStr)</td><td class="sev-l">LOW</td><td>Input Validation</td><td>routers/users.py</td></tr>
    <tr><td>L-03</td><td>Username Enumeration via Login Timing Side-Channel</td><td class="sev-l">LOW</td><td>Authentication</td><td>routers/auth.py</td></tr>
    <tr><td>L-04</td><td>File Upload MIME Type Not Validated (Extension Only)</td><td class="sev-l">LOW</td><td>Input Validation</td><td>routers/branches.py, accounts.py</td></tr>
    <tr><td>L-05</td><td>/db-check Endpoint Is Publicly Accessible (No Auth)</td><td class="sev-l">LOW</td><td>Information Disclosure</td><td>routers/health.py</td></tr>
    <tr><td>L-06</td><td>Internal Celery Worker ID Exposed in API Response</td><td class="sev-l">LOW</td><td>Information Disclosure</td><td>routers/scraping.py</td></tr>
  </tbody>
</table>

<!-- CRITICAL FINDINGS -->
<h2 class="pb">3. Critical Findings</h2>

<div class="finding crit">
  <div class="finding-title"><span class="finding-id">C-01</span> Default JWT Secret — Complete Authentication Bypass <span class="badge b-critical">Critical</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>backend/.env, line 6</span>
    <span class="key">OWASP</span><span>A02:2021 — Cryptographic Failures</span>
  </div>
  <p>The JWT signing secret has never been changed from the placeholder value shipped in <code>.env.example</code>:</p>
  <pre>JWT_SECRET=change_this_to_a_long_random_string</pre>
  <p>Because this value is publicly committed in <code>.env.example</code>, anyone who has ever read the repository can forge a cryptographically valid JWT for any username — including <code>admin</code> — without knowing a password. The server validates signature only; a correctly-signed forged token is indistinguishable from a real one. The 8-hour token lifetime means each forged token grants 8 hours of silent, undetected SUPER_ADMIN access.</p>
  <div class="impact-box"><strong>Impact</strong>Complete authentication bypass. An attacker with repo access has permanent SUPER_ADMIN control: reads all financial data, resets any user's password, wipes system data via <code>/admin/reset-data</code>, and leaves no forensic trace — because login audit logging is also absent (H-08).</div>
  <div class="rec-box"><strong>Recommendation</strong>Generate immediately: <code>python -c "import secrets; print(secrets.token_hex(64))"</code> and set the result as <code>JWT_SECRET</code> in <code>backend/.env</code>. All existing tokens are instantly invalidated — users must re-login, which is correct. Also ensure <code>.env.example</code> contains only a placeholder, never the real value.</div>
</div>

<div class="finding crit">
  <div class="finding-title"><span class="finding-id">C-02</span> Real Database Password Hardcoded in Three Git-Tracked Files <span class="badge b-critical">Critical</span></div>
  <div class="finding-meta">
    <span class="key">Files</span><span>extras/check_ptcl_branches.py:26 · extras/insert_ptcl_accounts.py:45 · extras/ptcl_full_audit_report.py:31</span>
    <span class="key">OWASP</span><span>A02:2021 — Cryptographic Failures</span>
  </div>
  <p>The production MySQL root password appears verbatim as a string literal in three committed script files:</p>
  <pre>"password": "zaranoor230681",   # ← change this</pre>
  <p>These files are git-tracked. Every person who has cloned or will clone this repository has the database root password. Git history is permanent — even after the files are edited, the password remains retrievable with <code>git log -p</code>. The password is identical to the one set in <code>backend/.env</code> (which is correctly gitignored), confirming it is the actual production credential.</p>
  <div class="impact-box"><strong>Impact</strong>Direct root-level database access, bypassing all application-layer authentication, rate limiting, and audit logging. An attacker can read all branch financial data, modify bill records, create admin accounts, and destroy the entire database with no application-side trace.</div>
  <div class="rec-box"><strong>Recommendation</strong>Immediately replace all three hardcoded values with <code>os.environ.get("DB_PASSWORD")</code>. After committing, rotate the database password so the exposed value is invalidated. Use BFG Repo Cleaner or <code>git filter-branch</code> to purge the password from git history before the repo is shared.</div>
</div>

<div class="finding crit">
  <div class="finding-title"><span class="finding-id">C-03</span> DEBUG=True Exposes Stack Traces and a Public API Explorer <span class="badge b-critical">Critical</span></div>
  <div class="finding-meta">
    <span class="key">Files</span><span>backend/.env:3 · app/main.py:17</span>
    <span class="key">OWASP</span><span>A05:2021 — Security Misconfiguration</span>
  </div>
  <p><code>DEBUG=true</code> is passed to FastAPI via <code>debug=settings.DEBUG</code>. In production this has two serious consequences:</p>
  <ul>
    <li>Every unhandled exception returns the full Python stack trace in the HTTP response body — file paths, function names, library versions, internal logic.</li>
    <li>FastAPI auto-enables <code>/docs</code> (Swagger UI) and <code>/redoc</code> — publicly accessible, no login required — showing every endpoint, every schema, and a "Try it out" interactive API console.</li>
  </ul>
  <div class="impact-box"><strong>Impact</strong>Stack traces allow an attacker to map internal code paths and identify exploitable error conditions. The public API explorer removes the reconnaissance burden entirely — a visitor can enumerate all endpoints and probe them without any source access.</div>
  <div class="rec-box"><strong>Recommendation</strong>Set <code>DEBUG=false</code> in <code>backend/.env</code>. Also explicitly disable docs in code for non-development environments: <code>FastAPI(docs_url=None if not settings.DEBUG else "/docs", redoc_url=None if not settings.DEBUG else "/redoc")</code>.</div>
</div>

<!-- HIGH FINDINGS -->
<h2 class="pb">4. High-Severity Findings</h2>

<div class="finding high">
  <div class="finding-title"><span class="finding-id">H-01</span> Audit Log API Has No Role Enforcement — Any User Can Read Full Audit Trail <span class="badge b-high">High</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>backend/app/api/routers/audit_logs.py (all 3 endpoints)</span>
    <span class="key">OWASP</span><span>A01:2021 — Broken Access Control</span>
  </div>
  <p>The source code itself documents this gap:</p>
  <pre># NOTE (SUPER ADMIN ONLY): RBAC is not yet enforced in the auth middleware —
# when RBAC is added, this router must be guarded by a require_super_admin
# dependency so that Admin and Regional User roles cannot read the audit trail.</pre>
  <p>All three endpoints use only <code>get_current_admin</code>. Any authenticated user — including REGIONAL_USER — can call <code>GET /audit-logs/</code> directly and read the full <code>before_json</code>/<code>after_json</code> history of every change in the system. The frontend hides this page from non-Super-Admins but this is a UI-only restriction.</p>
  <div class="impact-box"><strong>Impact</strong>Any Regional User can read the complete operational and administrative history of the entire banking system, including data change diffs and user management actions.</div>
  <div class="rec-box"><strong>Recommendation</strong>Add <code>Depends(require_super_admin)</code> to all three endpoint function signatures in <code>audit_logs.py</code>. This is a one-line change per endpoint using the existing dependency.</div>
</div>

<div class="finding high">
  <div class="finding-title"><span class="finding-id">H-02</span> JWT Token Stored in localStorage — Extractable by Any XSS <span class="badge b-high">High</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>frontend/src/context/AuthContext.jsx:19,30–31 · api/client.js:25</span>
    <span class="key">OWASP</span><span>A07:2021 — Identification and Authentication Failures</span>
  </div>
  <p>The JWT and the full user profile object (including role) are stored in <code>localStorage</code>, readable by any JavaScript on the page:</p>
  <pre>localStorage.setItem('auth_token', newToken);
localStorage.setItem('auth_user', JSON.stringify(newUser)); // includes role</pre>
  <p>If any XSS vulnerability exists anywhere in the application — in branch names, bill data, notes, or consumer numbers rendered from the database — an attacker steals the token in one line. For a banking system, the industry standard is <code>HttpOnly</code> cookies, which are invisible to JavaScript regardless of XSS.</p>
  <div class="impact-box"><strong>Impact</strong>One XSS vulnerability anywhere = complete session hijack. The attacker receives the token to use from any machine for up to 8 hours, including the full user role, enabling privilege escalation in the UI.</div>
  <div class="rec-box"><strong>Recommendation</strong>Architectural change: migrate to HttpOnly, Secure, SameSite=Strict cookies. Login endpoint sets the cookie; auth middleware reads it; frontend removes all localStorage token logic. Confirm approach before implementation — this affects the full auth flow.</div>
</div>

<div class="finding high">
  <div class="finding-title"><span class="finding-id">H-03</span> No Rate Limiting on Login — Brute Force Trivially Possible <span class="badge b-high">High</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>backend/app/api/routers/auth.py:57</span>
    <span class="key">OWASP</span><span>A07:2021 — Identification and Authentication Failures</span>
  </div>
  <p><code>POST /auth/login</code> accepts unlimited sequential requests with no delay, no lockout, and no CAPTCHA. During a QA session conducted as part of this project, the <code>admin</code> account credentials were found by trying common passwords programmatically — no obstacles were encountered. The currently active password <code>secret123</code> appears in the first 500 entries of any standard wordlist.</p>
  <div class="impact-box"><strong>Impact</strong>Any account with a guessable password is trivially compromised. Admin accounts are high-value targets. The absence of login audit logging (H-08) means an ongoing brute-force attack is also invisible in the audit trail.</div>
  <div class="rec-box"><strong>Recommendation</strong>Install <code>slowapi</code> and apply a rate limiter: 5 failed attempts per IP per minute on <code>POST /auth/login</code>, returning HTTP 429 with <code>Retry-After</code>. Account lockout after 10 consecutive failures (stored in Redis) provides a second layer.</div>
</div>

<div class="finding high">
  <div class="finding-title"><span class="finding-id">H-04</span> File Upload Endpoints Have No Size Limit — Memory Exhaustion DoS <span class="badge b-high">High</span></div>
  <div class="finding-meta">
    <span class="key">Files</span><span>routers/branches.py:579 · routers/accounts.py:795</span>
    <span class="key">OWASP</span><span>A05:2021 — Security Misconfiguration</span>
  </div>
  <p>Both bulk-upload preview endpoints load the entire file into RAM unconditionally:</p>
  <pre>content = await file.read()   # no size check before this line</pre>
  <p>A 2 GB upload causes the server to attempt to hold 2 GB in RAM. Multiple concurrent uploads stack. Any authenticated user — including a Regional User — can trigger this. The server process crashes or is killed by the OS, denying service to all concurrent users.</p>
  <div class="impact-box"><strong>Impact</strong>Any authenticated user can crash the API server with a single large upload request, taking down the system for all users including those processing urgent bill payments.</div>
  <div class="rec-box"><strong>Recommendation</strong>Check <code>file.size</code> before calling <code>file.read()</code>. Reject uploads above 10 MB with HTTP 413. Supplement with a server-level body-size limit in the uvicorn or nginx configuration.</div>
</div>

<div class="finding high">
  <div class="finding-title"><span class="finding-id">H-05</span> IDOR: Region Scope Missing on Seven Read Endpoints <span class="badge b-high">High</span></div>
  <div class="finding-meta">
    <span class="key">Files</span><span>routers/accounts.py:487,574,1184 · routers/bills.py:452 · routers/branches.py:381</span>
    <span class="key">OWASP</span><span>A01:2021 — Broken Access Control</span>
  </div>
  <p>List endpoints correctly enforce region scope via <code>Depends(get_region_scope)</code>. However, five detail-level read endpoints omit this dependency entirely:</p>
  <pre>GET /accounts/{{account_id}}              — no region scope
GET /accounts/{{account_id}}/bills        — no region scope
GET /accounts/{{account_id}}/scrape-history — no region scope
GET /branches/{{branch_id}}              — no region scope
GET /bills/{{bill_id}}/history           — no region scope</pre>
  <p>Since primary keys are sequential integers, a Regional User assigned to Region 1 can iterate IDs starting from 1 to read account details, bill history, and branch details for all other regions — completely defeating regional data isolation.</p>
  <div class="impact-box"><strong>Impact</strong>Regional data isolation is bypassed entirely via ID enumeration. A Regional User in Lahore can read all Karachi branch account details and bill histories by iterating integer IDs.</div>
  <div class="rec-box"><strong>Recommendation</strong>Add <code>_region_scope: int | None = Depends(get_region_scope)</code> to all five endpoints and enforce it. Join through Branch → Area → Region and apply <code>where(Region.region_id == _region_scope)</code>. This pattern is already correctly implemented in the list endpoints.</div>
</div>

<div class="finding high">
  <div class="finding-title"><span class="finding-id">H-06</span> All Dashboard Endpoints Lack Region Scope — Entire Bank Data Visible to Regional Users <span class="badge b-high">High</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>backend/app/api/routers/dashboard.py (all 5 endpoints)</span>
    <span class="key">OWASP</span><span>A01:2021 — Broken Access Control</span>
  </div>
  <p>Every dashboard endpoint uses only <code>Depends(get_current_admin)</code> with no <code>get_region_scope</code> dependency. All five endpoints accept an optional <code>area_id</code> parameter but enforce nothing mandatory for Regional Users:</p>
  <pre>GET /dashboard/summary        — total bills, overdue amounts, all-bank KPIs
GET /dashboard/expenditure    — monthly spending trends, all regions
GET /dashboard/branches       — per-branch bill counts and amounts, all regions
GET /dashboard/upcoming-dues  — most imminent unpaid bills, all regions
GET /dashboard/top-exposure   — highest-value unpaid exposure, all regions</pre>
  <p>The dashboard is the application's landing page. A Regional User assigned to Region 1 who calls <code>GET /dashboard/summary</code> with no <code>area_id</code> receives aggregate financial KPIs for the entire bank — all regions, all branches, all amounts.</p>
  <div class="impact-box"><strong>Impact</strong>Every Regional User has immediate, unrestricted visibility into all-bank financial summaries the moment they log in. Total overdue amounts, unpaid totals, highest-exposure branches in other regions — all disclosed on the first API call made after authentication.</div>
  <div class="rec-box"><strong>Recommendation</strong>Add <code>_region_scope: int | None = Depends(get_region_scope)</code> to all five dashboard endpoint signatures. When <code>_region_scope</code> is not None, add a mandatory <code>.where(Region.region_id == _region_scope)</code> to each query, joining Region through Branch → Area. The optional <code>area_id</code> parameter should also be validated to belong to the user's region.</div>
</div>

<div class="finding high">
  <div class="finding-title"><span class="finding-id">H-07</span> Logout Is Stateless — Tokens Remain Valid 8 Hours After Logout <span class="badge b-high">High</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>backend/app/api/routers/auth.py:83–85</span>
    <span class="key">OWASP</span><span>A07:2021 — Identification and Authentication Failures</span>
  </div>
  <p>The logout endpoint performs no server-side action:</p>
  <pre>@router.post("/logout")
def logout():
    return {{"detail": "Logged out"}}</pre>
  <p>The JWT remains valid for 8 hours after "logout". If a token is captured before logout — through network interception, a browser extension, shared device, or screen capture — it provides continued API access with no way to invalidate it. There is no mechanism for administrators to force-terminate a compromised session.</p>
  <div class="impact-box"><strong>Impact</strong>Token theft or exposure cannot be remediated. A stolen SUPER_ADMIN token grants 8 hours of ongoing access per theft event, regardless of any action taken by the account owner or administrators.</div>
  <div class="rec-box"><strong>Recommendation</strong>Implement a Redis-backed token deny-list. On logout, store the token's JTI claim (or SHA-256 hash of the token) with a TTL equal to the token's remaining lifetime. The <code>decode_access_token</code> function checks the deny-list on every request. Redis is already a project dependency (used by Celery).</div>
</div>

<div class="finding high">
  <div class="finding-title"><span class="finding-id">H-08</span> No Audit Trail for Login, Failed Login, or Logout Events <span class="badge b-high">High</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>backend/app/api/routers/auth.py</span>
    <span class="key">OWASP</span><span>A09:2021 — Security Logging and Monitoring Failures</span>
  </div>
  <p>The login endpoint updates <code>last_login_at</code> on the user row but writes nothing to <code>audit_log</code>. Successful logins, failed login attempts, and logout events are entirely absent from the audit trail. The only forensic evidence is the single <code>last_login_at</code> timestamp per user — overwritten on every login.</p>
  <p>Combined with C-01 (forged tokens) and H-07 (tokens valid after logout), the audit trail provides zero visibility into authentication events. An attacker using a forged token leaves no trace of any kind.</p>
  <div class="impact-box"><strong>Impact</strong>Account compromise investigations have no starting point. Failed login attempts — the primary signal of an in-progress brute-force attack — are invisible. This is a compliance failure for any banking system.</div>
  <div class="rec-box"><strong>Recommendation</strong>Call <code>write_audit()</code> in the login endpoint for both successful (<code>USER_LOGIN</code>) and failed (<code>USER_LOGIN_FAILED</code>) attempts, and in the logout endpoint (<code>USER_LOGOUT</code>). Pass the client IP from <code>Request.client.host</code> as <code>ip_address</code>.</div>
</div>

<div class="finding high">
  <div class="finding-title"><span class="finding-id">H-09</span> Alert State Mutations Have No Region Scope — Cross-Region State IDOR <span class="badge b-high">High</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>backend/app/api/routers/alerts.py:214,251</span>
    <span class="key">OWASP</span><span>A01:2021 — Broken Access Control</span>
  </div>
  <p>The alert list and unread-count endpoints correctly enforce region scope. However, the two state-mutation endpoints do not:</p>
  <pre>PUT /alerts/{{alert_id}}/acknowledge  — no region scope check
PUT /alerts/{{alert_id}}/resolve      — no region scope check</pre>
  <p>A Regional User can acknowledge or resolve any alert in the system — including critical overdue-bill alerts from other regions — simply by knowing the alert ID. Since alert IDs are sequential integers, they are trivially enumerable. An attacker could silently acknowledge all alerts system-wide, suppressing the notification queue and hiding active problems from administrators in other regions.</p>
  <div class="impact-box"><strong>Impact</strong>A malicious Regional User can suppress critical alerts for branches in other regions, including overdue bill notifications, hiding actionable financial issues from the teams responsible for those regions.</div>
  <div class="rec-box"><strong>Recommendation</strong>Add region scope enforcement to both mutation endpoints: after loading the alert, verify that <code>alert.branch_id</code> belongs to the user's region (join Branch → Area → Region, compare <code>region_id</code> against the user's <code>region_id</code>). Return HTTP 403 or 404 if the alert is outside scope.</div>
</div>

<!-- MEDIUM FINDINGS -->
<h2 class="pb">5. Medium-Severity Findings</h2>

<div class="finding med">
  <div class="finding-title"><span class="finding-id">M-01</span> Scraping Trigger and Retry Open to Regional Users <span class="badge b-medium">Medium</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>backend/app/api/routers/scraping.py:108</span>
    <span class="key">OWASP</span><span>A01:2021 — Broken Access Control</span>
  </div>
  <p><code>POST /scraping/trigger/{{account_id}}</code> and <code>POST /scraping/jobs/{{job_id}}/retry</code> use only <code>get_current_admin</code>. The permission matrix in <code>deps.py</code> explicitly states Regional Users have "no scraping controls." The frontend restricts the Scraping page to SUPER_ADMIN and ADMIN, but the API is directly callable. A Regional User can trigger scrape jobs for accounts in any region and can retry any failed job system-wide.</p>
  <div class="rec-box"><strong>Recommendation</strong>Apply <code>Depends(require_admin_or_above)</code> to both endpoints. This is the existing guard already used in other endpoints and requires a one-line change per endpoint.</div>
</div>

<div class="finding med">
  <div class="finding-title"><span class="finding-id">M-02</span> Branch and Account Mutations Open to Regional Users — RBAC Gap <span class="badge b-medium">Medium</span></div>
  <div class="finding-meta">
    <span class="key">Files</span><span>routers/branches.py (create, update, bulk_commit) · routers/accounts.py (create, update, bulk_commit)</span>
    <span class="key">OWASP</span><span>A01:2021 — Broken Access Control</span>
  </div>
  <p>Six data-mutation endpoints use only <code>get_current_admin</code>. Per the documented permission matrix, Regional Users should be read-only for master data. A Regional User can create new branches, modify any branch (with no region restriction on the update endpoint), create utility accounts, and modify any account. The bulk-commit endpoints compound this — a Regional User can submit a batch of CREATE/UPDATE actions affecting branches across all regions.</p>
  <div class="rec-box"><strong>Recommendation</strong>Apply <code>Depends(require_admin_or_above)</code> to all six mutation endpoints. Confirm with stakeholders that Regional Users should indeed be read-only for branch and account master data before applying.</div>
</div>

<div class="finding med">
  <div class="finding-title"><span class="finding-id">M-03</span> Public Access-Request Endpoint Has No Rate Limit <span class="badge b-medium">Medium</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>backend/app/api/routers/users.py:162</span>
  </div>
  <p><code>POST /users/access-requests</code> requires no authentication and accepts unlimited submissions. An attacker can flood the access-request queue with thousands of fake entries, overwhelming the admin review workflow and potentially hiding legitimate requests within the noise. The endpoint also accepts <code>email: str</code> (not <code>EmailStr</code>) so any string passes as a valid email address.</p>
  <div class="rec-box"><strong>Recommendation</strong>Apply a rate limit of 3 submissions per IP per hour using <code>slowapi</code>. Also change <code>email: str</code> to <code>email: EmailStr</code> in <code>AccessRequestCreate</code> — the import is already present in the file.</div>
</div>

<div class="finding med">
  <div class="finding-title"><span class="finding-id">M-04</span> No Security Response Headers <span class="badge b-medium">Medium</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>backend/app/main.py (middleware section)</span>
    <span class="key">OWASP</span><span>A05:2021 — Security Misconfiguration</span>
  </div>
  <p>The API and frontend return no security-relevant HTTP response headers. The following are all absent:</p>
  <pre>X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Content-Security-Policy: default-src 'self'
Strict-Transport-Security: max-age=31536000; includeSubDomains
Referrer-Policy: strict-origin-when-cross-origin</pre>
  <p>Without these, the application is vulnerable to MIME-type sniffing, clickjacking (the app can be embedded in an attacker's iframe to capture interactions), and lacks the HSTS directive that enforces HTTPS connections.</p>
  <div class="rec-box"><strong>Recommendation</strong>Add a SecurityHeadersMiddleware in <code>app/main.py</code> that injects these headers on every response. The <code>secure</code> library provides a one-import solution for FastAPI.</div>
</div>

<div class="finding med">
  <div class="finding-title"><span class="finding-id">M-05</span> IP Address Never Captured in Audit Log <span class="badge b-medium">Medium</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>backend/app/core/audit.py · all routers calling write_audit()</span>
  </div>
  <p>The <code>AuditLog</code> ORM model has an <code>ip_address</code> column. <code>write_audit()</code> accepts an <code>ip_address</code> keyword argument. However, not a single caller ever passes an IP — the column is always NULL in every audit row. For a banking system, the client IP is essential for post-incident analysis, anomaly detection, and regulatory compliance reporting.</p>
  <div class="rec-box"><strong>Recommendation</strong>Inject FastAPI's <code>Request</code> object into endpoints that call <code>write_audit()</code>. Pass <code>request.client.host</code> as <code>ip_address</code>. Prioritise the login endpoint first (combined with H-08 fix), then all data-mutation endpoints.</div>
</div>

<div class="finding med">
  <div class="finding-title"><span class="finding-id">M-06</span> KE Scraper Disables SSL Certificate Verification — MITM Risk <span class="badge b-medium">Medium</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>backend/app/scraping/providers/ke.py:147–149</span>
    <span class="key">OWASP</span><span>A02:2021 — Cryptographic Failures</span>
  </div>
  <p>The K-Electric bill scraper launches Chromium with SSL certificate verification disabled:</p>
  <pre>browser = pw.chromium.launch(
    headless=True,
    args=["--ignore-certificate-errors"],  # ← SSL bypass
)</pre>
  <p>The portal URL is also configured to a <strong>staging environment</strong>: <code>https://staging.ke.com.pk:24555/...</code>. The SSL flag was added because the staging server uses a self-signed or expired certificate. In production, this flag makes the scraper vulnerable to network-level Man-in-the-Middle attacks — an attacker positioned on the network path can inject fake bill data that will be stored in the database as real financial records. The staging URL also means the system may be retrieving test data, not real bills.</p>
  <div class="impact-box"><strong>Impact</strong>Fabricated bill records injected via MITM would be stored as authoritative data. Incorrect bill amounts or statuses flowing into the financial tracking system directly affect payment decisions. The staging URL issue means the system may currently track non-production data.</div>
  <div class="rec-box"><strong>Recommendation</strong>Update the KE portal URL to the production endpoint. Remove <code>--ignore-certificate-errors</code> — the production portal should have a valid certificate. If the production portal also uses a non-standard cert, pin the specific certificate rather than disabling verification globally.</div>
</div>

<div class="finding med">
  <div class="finding-title"><span class="finding-id">M-07</span> Scraping Trigger Creates Duplicate Jobs — No Active-Job Guard <span class="badge b-medium">Medium</span></div>
  <div class="finding-meta">
    <span class="key">File</span><span>backend/app/api/routers/scraping.py:119–136</span>
  </div>
  <p>The <code>POST /scraping/trigger/{{account_id}}</code> endpoint creates a new <code>ScrapeJob</code> row unconditionally without checking if a PENDING or RUNNING job already exists for the same account:</p>
  <pre>job = ScrapeJob(account_id=account_id, ...)
db.add(job)
db.commit()
task = scrape_account.delay(job.job_id)</pre>
  <p>Rapid clicks on the trigger button (or repeated API calls) create multiple parallel scrape jobs for the same account. Parallel jobs hitting the same utility portal with the same credentials simultaneously may trigger portal lockouts, produce duplicate bill records (before fingerprint deduplication catches them), and inflate scrape attempt counts unnecessarily.</p>
  <div class="rec-box"><strong>Recommendation</strong>Before creating a new job, check for an existing job in PENDING or RUNNING status for the same <code>account_id</code>. If one exists, return HTTP 409 with the existing <code>job_id</code> rather than creating a duplicate.</div>
</div>

<!-- LOW FINDINGS -->
<h2 class="pb">6. Low-Severity Findings</h2>

<div class="finding low">
  <div class="finding-title"><span class="finding-id">L-01</span> Weak Password Policy — 8 Characters, No Complexity Requirement <span class="badge b-low">Low</span></div>
  <div class="finding-meta"><span class="key">File</span><span>backend/app/api/routers/auth.py:109</span></div>
  <p>The only password rule is <code>if len(body.new_password) &lt; 8</code>. No uppercase, digit, or symbol requirement. The current admin password <code>secret123</code> satisfies this policy. For a banking system, a minimum of 10–12 characters with at least one digit and one uppercase letter is the expected baseline.</p>
  <div class="rec-box"><strong>Recommendation</strong>Add a <code>validate_password_strength()</code> helper enforcing: minimum 10 characters, at least one digit, at least one uppercase letter. Apply in <code>/auth/change-password</code> and the user approval flow.</div>
</div>

<div class="finding low">
  <div class="finding-title"><span class="finding-id">L-02</span> Email Not Validated in Access Requests <span class="badge b-low">Low</span></div>
  <div class="finding-meta"><span class="key">File</span><span>backend/app/api/routers/users.py:57</span></div>
  <p><code>AccessRequestCreate</code> declares <code>email: str</code> despite <code>EmailStr</code> being imported in the same file. Any string is accepted as an email address. Combined with M-03 (no rate limit), this means the access-request queue can be flooded with entries containing garbage email values that can never be used to contact the requester.</p>
  <div class="rec-box"><strong>Recommendation</strong>Change <code>email: str</code> to <code>email: EmailStr</code>. The import is already present — this is a one-word fix.</div>
</div>

<div class="finding low">
  <div class="finding-title"><span class="finding-id">L-03</span> Username Enumeration via Login Timing Side-Channel <span class="badge b-low">Low</span></div>
  <div class="finding-meta"><span class="key">File</span><span>backend/app/api/routers/auth.py:62</span></div>
  <p>Python short-circuit evaluation means <code>verify_password()</code> (Argon2, ~100–300ms) is skipped when the username does not exist:</p>
  <pre>if user is None or not verify_password(body.password, user.password_hash):</pre>
  <p>Requests for non-existent usernames return ~200ms faster than requests with correct usernames but wrong passwords. By timing many requests, an attacker can reliably enumerate valid usernames without triggering any functional error.</p>
  <div class="rec-box"><strong>Recommendation</strong>Call <code>verify_password(body.password, DUMMY_HASH)</code> even when <code>user is None</code>, where <code>DUMMY_HASH</code> is a pre-computed constant Argon2 hash. Always return the same error response. This equalises response times and closes the timing channel.</div>
</div>

<div class="finding low">
  <div class="finding-title"><span class="finding-id">L-04</span> File Upload MIME Type Not Validated — Extension Check Only <span class="badge b-low">Low</span></div>
  <div class="finding-meta"><span class="key">Files</span><span>routers/branches.py:572 · routers/accounts.py:789</span></div>
  <p>Both bulk-upload endpoints validate only the file extension (<code>.endswith(".xlsx")</code>) without checking actual file content. A user can rename any file to <code>.xlsx</code> and upload it. While <code>openpyxl</code> will reject non-Excel content, the error path reveals processing details. The combination of no size limit (H-04) and no MIME check means content handling is entirely client-controlled.</p>
  <div class="rec-box"><strong>Recommendation</strong>Read the first 4 bytes and verify the ZIP magic signature <code>PK\x03\x04</code> (all Office Open XML files are ZIP archives) before passing to openpyxl. Reject with 415 Unsupported Media Type if the signature does not match.</div>
</div>

<div class="finding low">
  <div class="finding-title"><span class="finding-id">L-05</span> /db-check Endpoint Is Publicly Accessible — No Authentication Required <span class="badge b-low">Low</span></div>
  <div class="finding-meta"><span class="key">File</span><span>backend/app/api/routers/health.py:28–39</span></div>
  <p>The <code>GET /db-check</code> endpoint requires no authentication and returns the row counts of five internal database tables:</p>
  <pre>return {{"status": "ok", "row_counts": {{
    "province": ..., "branch": ..., "utility_provider": ...,
    "utility_account": ..., "bill": ...
}}}}</pre>
  <p>Any anonymous user can determine the size of the branch network, how many utility accounts are tracked, and how many bills have been recorded — operational data that assists an attacker in estimating the scale of the target and timing attacks.</p>
  <div class="rec-box"><strong>Recommendation</strong>Add <code>Depends(get_current_admin)</code> to <code>db_check</code>, or remove the endpoint entirely. The <code>/health</code> endpoint (which only returns connection status) is sufficient for load balancer and monitoring probes and requires no authentication by convention.</div>
</div>

<div class="finding low">
  <div class="finding-title"><span class="finding-id">L-06</span> Internal Celery Worker ID Exposed in API Response <span class="badge b-low">Low</span></div>
  <div class="finding-meta"><span class="key">File</span><span>backend/app/api/routers/scraping.py:54</span></div>
  <p>The <code>ScrapeJobOut</code> response schema includes <code>worker_id</code>, which contains the internal Celery worker identifier in the form <code>celery@HOSTNAME.process_id</code>. This exposes hostnames and process IDs of backend worker machines to any authenticated user, assisting infrastructure reconnaissance.</p>
  <div class="rec-box"><strong>Recommendation</strong>Remove <code>worker_id</code> from <code>ScrapeJobOut</code>. Replace with <code>is_claimed: bool</code> (True when worker_id is not None) which is the only information the UI actually needs.</div>
</div>

<!-- REMEDIATION PLAN -->
<h2 class="pb">7. Remediation Priority Plan</h2>

<p><strong>Block Go-Live</strong> items must be resolved before the system handles real user data. <strong>Pre-UAT</strong> items should be resolved before user acceptance testing. <strong>Post-UAT</strong> items are important but are architectural changes suitable for the first post-launch sprint.</p>

<table>
  <thead><tr><th>ID</th><th>Action Required</th><th>Severity</th><th>Est. Effort</th><th>Phase</th></tr></thead>
  <tbody>
    <tr><td>C-01</td><td>Generate real JWT_SECRET; set in .env</td><td class="sev-c">CRITICAL</td><td>5 min</td><td><strong>Block Go-Live</strong></td></tr>
    <tr><td>C-02</td><td>Remove DB password from 3 extras scripts; rotate DB password</td><td class="sev-c">CRITICAL</td><td>15 min</td><td><strong>Block Go-Live</strong></td></tr>
    <tr><td>C-03</td><td>Set DEBUG=false; disable /docs and /redoc in production config</td><td class="sev-c">CRITICAL</td><td>10 min</td><td><strong>Block Go-Live</strong></td></tr>
    <tr><td>H-01</td><td>Add require_super_admin to 3 audit log endpoints</td><td class="sev-h">HIGH</td><td>10 min</td><td><strong>Block Go-Live</strong></td></tr>
    <tr><td>H-03</td><td>Add slowapi rate limiting to POST /auth/login</td><td class="sev-h">HIGH</td><td>30 min</td><td><strong>Block Go-Live</strong></td></tr>
    <tr><td>H-04</td><td>Add 10 MB file size check to both bulk upload preview endpoints</td><td class="sev-h">HIGH</td><td>15 min</td><td><strong>Block Go-Live</strong></td></tr>
    <tr><td>H-05</td><td>Add region scope to 5 detail read endpoints</td><td class="sev-h">HIGH</td><td>45 min</td><td><strong>Block Go-Live</strong></td></tr>
    <tr><td>H-06</td><td>Add region scope to all 5 dashboard endpoints</td><td class="sev-h">HIGH</td><td>45 min</td><td><strong>Block Go-Live</strong></td></tr>
    <tr><td>H-08</td><td>Write audit log entries for login, failed login, and logout</td><td class="sev-h">HIGH</td><td>20 min</td><td><strong>Block Go-Live</strong></td></tr>
    <tr><td>H-09</td><td>Add region scope to alert acknowledge and resolve endpoints</td><td class="sev-h">HIGH</td><td>20 min</td><td><strong>Block Go-Live</strong></td></tr>
    <tr><td>M-01</td><td>Add require_admin_or_above to scraping trigger + retry</td><td class="sev-m">MEDIUM</td><td>5 min</td><td>Pre-UAT</td></tr>
    <tr><td>M-02</td><td>Add require_admin_or_above to branch/account mutation endpoints</td><td class="sev-m">MEDIUM</td><td>10 min</td><td>Pre-UAT</td></tr>
    <tr><td>M-03</td><td>Rate limit public access-request endpoint (3/IP/hour)</td><td class="sev-m">MEDIUM</td><td>15 min</td><td>Pre-UAT</td></tr>
    <tr><td>M-04</td><td>Add security response headers middleware</td><td class="sev-m">MEDIUM</td><td>20 min</td><td>Pre-UAT</td></tr>
    <tr><td>M-05</td><td>Capture client IP in audit log (inject Request into endpoints)</td><td class="sev-m">MEDIUM</td><td>30 min</td><td>Pre-UAT</td></tr>
    <tr><td>M-06</td><td>Update KE portal to production URL; remove --ignore-certificate-errors</td><td class="sev-m">MEDIUM</td><td>10 min</td><td>Pre-UAT</td></tr>
    <tr><td>M-07</td><td>Guard scrape trigger: reject if PENDING/RUNNING job exists for account</td><td class="sev-m">MEDIUM</td><td>15 min</td><td>Pre-UAT</td></tr>
    <tr><td>H-07</td><td>Redis token deny-list for server-side logout invalidation</td><td class="sev-h">HIGH</td><td>2–3 hrs</td><td>Post-UAT</td></tr>
    <tr><td>H-02</td><td>Migrate token storage to HttpOnly cookies (architectural change)</td><td class="sev-h">HIGH</td><td>4–6 hrs</td><td>Post-UAT</td></tr>
    <tr><td>L-01</td><td>Strengthen password policy: 10 chars + digit + uppercase</td><td class="sev-l">LOW</td><td>15 min</td><td>Post-UAT</td></tr>
    <tr><td>L-02</td><td>Change email field to EmailStr in AccessRequestCreate</td><td class="sev-l">LOW</td><td>2 min</td><td>Post-UAT</td></tr>
    <tr><td>L-03</td><td>Call verify_password with dummy hash for unknown usernames</td><td class="sev-l">LOW</td><td>10 min</td><td>Post-UAT</td></tr>
    <tr><td>L-04</td><td>Add ZIP magic-byte check to file upload endpoints</td><td class="sev-l">LOW</td><td>10 min</td><td>Post-UAT</td></tr>
    <tr><td>L-05</td><td>Add auth requirement to /db-check endpoint</td><td class="sev-l">LOW</td><td>5 min</td><td>Post-UAT</td></tr>
    <tr><td>L-06</td><td>Remove worker_id from ScrapeJobOut response schema</td><td class="sev-l">LOW</td><td>5 min</td><td>Post-UAT</td></tr>
  </tbody>
</table>

<!-- CLOSING -->
<h2 class="pb">8. Closing Assessment</h2>

<p>The BillTracker codebase is well-structured, uses modern tooling appropriately, and has genuine security-conscious design in many areas: passwords are hashed with Argon2, all queries use parameterised SQLAlchemy statements (no raw SQL concatenation, no SQL injection risk), role guards are architecturally in place and working, and the audit trail infrastructure is correctly designed. The findings in this report are primarily gaps in <em>applying</em> existing security patterns to all applicable endpoints, not fundamental architectural failures.</p>

<p>The total estimated engineering time to clear all Block Go-Live items is approximately <strong>3–4 hours</strong>. The most critical three items (C-01, C-02, C-03) take a combined 30 minutes. Clearing all 10 Block Go-Live items takes roughly half a working day.</p>

<p>The two Post-UAT architectural items (H-02 and H-07 — cookie-based tokens and logout invalidation) are real risks for a banking system and should be treated as first-sprint items after launch, not long-term backlog. A system that processes real branch financial data should not run indefinitely with tokens that survive logout.</p>

<p>The KE scraper issue (M-06) requires clarification from the team on whether the staging URL is intentional or a deployment oversight before the fix is applied.</p>

<div class="footer-note">
  <strong>Confidentiality Notice:</strong> This document enumerates specific vulnerabilities in a live banking system with their exact file locations and exploit conditions. It must be treated as strictly confidential, distributed only to the engineering team responsible for remediation, and not archived in shared repositories, email systems, or external storage. Physical and digital copies should be destroyed after all findings are resolved and independently verified.
</div>

</body>
</html>"""


def generate_pdf():
    output_path = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "security_audit_report.pdf"
    )
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page()
        page.set_content(HTML, wait_until="domcontentloaded")
        page.wait_for_timeout(600)
        page.pdf(
            path=output_path,
            format="A4",
            print_background=True,
            margin={"top": "0mm", "bottom": "0mm", "left": "0mm", "right": "0mm"},
        )
        browser.close()

    size_kb = os.path.getsize(output_path) // 1024
    print(f"Report saved: {output_path}  ({size_kb} KB)")
    return output_path


if __name__ == "__main__":
    try:
        generate_pdf()
        sys.exit(0)
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)