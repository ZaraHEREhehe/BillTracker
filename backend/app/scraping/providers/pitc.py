"""
Scraper for the PITC (Power Information Technology Company) electricity bill portal.

IESCO, GEPCO, PESCO, and MEPCO all share the same portal layout — only the URL
differs. A single class handles all four.

Portal URLs:
    IESCO  https://bill.pitc.com.pk/iescobill
    GEPCO  https://bill.pitc.com.pk/gepcobill
    PESCO  https://bill.pitc.com.pk/pescobill
    MEPCO  https://bill.pitc.com.pk/mepcobill

Bill text is rendered as HTML (not an image), so page.inner_text() gives us the
full content directly — no OCR required.
"""
import re
from datetime import date
from decimal import Decimal, InvalidOperation

from app.scraping.base_scraper import BaseScraper


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

# Short month name → integer
_MONTH_MAP: dict[str, int] = {
    "JAN": 1, "FEB": 2, "MAR": 3, "APR": 4, "MAY": 5, "JUN": 6,
    "JUL": 7, "AUG": 8, "SEP": 9, "OCT": 10, "NOV": 11, "DEC": 12,
}

# Reusable month-name alternation used in all date regexes below
_M = r"(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)"


# ---------------------------------------------------------------------------
# Compiled regexes for parse_bill_text
# ---------------------------------------------------------------------------

# The PITC date header spans two lines:
#
#   ... BILL MONTH  READING DATE  ISSUE DATE  DUE DATE
#   ... NA%         MAY 26        25 MAY 26   26 MAY 26   05 JUN 26
#
# The data row always has a "connected load" token ending in '%' (e.g. "NA%",
# "10%") just before the billing month.  We use that '%' as an anchor to
# locate the four date values that follow on the same line.
#
# Captured groups:
#   1 → billing month  "MMM YY"   (no day, e.g. "MAY 26")
#   2 → issue date     "DD MMM YY"
#   3 → due date       "DD MMM YY"
# Reading date (between billing month and issue date) is consumed but not kept.
_DATE_LINE_RE = re.compile(
    r"\S*%\s+"                                        # connected-load token ending in %
    r"(" + _M + r"\s+\d{2})\s+"                      # group 1: billing month (MMM YY)
    r"\d{1,2}\s+" + _M + r"\s+\d{2}\s+"              # reading date — skip
    r"(\d{1,2}\s+" + _M + r"\s+\d{2})\s+"            # group 2: issue date (DD MMM YY)
    r"(\d{1,2}\s+" + _M + r"\s+\d{2})"               # group 3: due date (DD MMM YY)
)

# Amount payable within the due date.
#
# PITC DISCOs render this value in two different positions:
#
# Layout A — GEPCO: label and amount are adjacent cells in the same table row.
# Playwright emits each row as one line with tab-separated cells, so the amount
# lands on the SAME LINE as the label, separated only by a tab (or spaces).
#
#   BILL MONTH  DUE DATE   REFERENCE NO          PAYABLE WITHIN DUE DATE  141673
#   MAY 26      22 JUN 26  30 12142 0003700 U    PAYABLE AFTER DUE DATE
#   PAYABLE WITHIN DUE DATE  141673    ← also in the charge-breakdown section
#   L.P.SURCHARGE
#   5312                               ← LP surcharge is NOT the payable amount
#   Till 25-JUN-26
#   146985
#
# Layout B — IESCO, PESCO, MEPCO: amount is on its own line right after the label.
#
#   BILL MONTH  DUE DATE   REFERENCE NO  PAYABLE WITHIN DUE DATE
#   71394
#   MAY 26      10 JUN 26  14 14124 ...
#
# Key distinction: layout A uses [\t ]+ which matches tabs and spaces but NOT
# newlines, keeping the match on the current line.  Layout B's [^\n]*\n crosses
# exactly one newline.  Python's re engine tries left-to-right, so A fires first
# when the amount is on the same line (GEPCO), preventing the LP-surcharge false
# match that would occur if we relied on a "last number before TILL" strategy.
#
# Captured groups:
#   group 1 — layout A (same-line, tab/space separated)
#   group 2 — layout B (next-line)
_AMOUNT_PAYABLE_RE = re.compile(
    # Layout A: amount on the same line, separated by tab(s) or space(s) — no newline
    r"PAYABLE\s+WITHIN\s+DUE\s+DATE[\t ]+([\d,]+(?:\.\d{1,2})?)"
    r"|"
    # Layout B: amount on the next line after the label
    r"PAYABLE\s+WITHIN\s+DUE\s+DATE[^\n]*\n\s*([\d,]+(?:\.\d{1,2})?)",
    re.IGNORECASE,
)

# Amount payable after the due date (includes surcharge).
#
# The amount (74113) immediately follows the "Till <date>" token.
#
# Playwright can flatten HTML table rows, so "PAYABLE AFTER DUE DATE",
# "Till 15-JUN-26", and "74113" may all appear on the same line:
#
#   PAYABLE WITHIN DUE DATE    PAYABLE AFTER DUE DATE
#   71394    Till 15-JUN-26    74113    After 15-JUN-26    76831
#
# Or they may be on separate lines (simpler bills / different DISCOs):
#
#   PAYABLE AFTER DUE DATE
#   Till 15-JUN-26
#   74113
#
# Strategy: anchor on "PAYABLE AFTER DUE DATE", then non-greedily skip
# (with DOTALL so . crosses newlines) until "TILL <date-token>", then
# capture the first number that follows.
_AMOUNT_AFTER_DUE_RE = re.compile(
    r"PAYABLE\s+AFTER\s+DUE\s+DATE"
    r".*?TILL\s+\S+"                    # non-greedy skip to "Till <date>"
    r"\D*([\d,]+(?:\.\d{1,2})?)",      # skip separators, capture the amount
    re.IGNORECASE | re.DOTALL,
)

# Units consumed — label varies slightly across DISCOs.
#
# The value is on the SAME LINE, separated by whitespace:
#   UNITS CONSUMED    1301
#
# Bug fix: the old pattern had `[^\n]*` before the capture group, which greedily
# consumed the digits before the group could match them.  Using `\s+` here means
# "match the whitespace between the label and the number, then capture the number".
_UNITS_RE = re.compile(
    r"(?:NET\s+UNITS|UNITS\s+CONSUMED|TOTAL\s+UNITS)\s+([\d,]+(?:\.\d{1,2})?)",
    re.IGNORECASE,
)


# ---------------------------------------------------------------------------
# Parsing helpers
# ---------------------------------------------------------------------------

def _parse_dmy(s: str) -> date | None:
    """
    Parse a "DD MMM YY" string into a date.
    Example: '05 JUN 26' → date(2026, 6, 5).  Returns None on any mismatch.
    """
    m = re.match(r"^(\d{1,2})\s+([A-Z]+)\s+(\d{2})$", s.strip())
    if not m:
        return None
    day, mon, yr = m.groups()
    month = _MONTH_MAP.get(mon)
    if month is None:
        return None
    return date(2000 + int(yr), month, int(day))


def _parse_my(s: str) -> tuple[int, int] | None:
    """
    Parse a "MMM YY" string into (month_int, year_int).
    Example: 'MAY 26' → (5, 2026).  Returns None on any mismatch.
    """
    m = re.match(r"^([A-Z]+)\s+(\d{2})$", s.strip())
    if not m:
        return None
    mon, yr = m.groups()
    month = _MONTH_MAP.get(mon)
    if month is None:
        return None
    return month, 2000 + int(yr)


def _parse_decimal(s: str) -> Decimal | None:
    """
    Convert a number string (may contain commas) to Decimal.
    Example: '12,345.67' → Decimal('12345.67').  Returns None on failure.
    """
    try:
        return Decimal(s.replace(",", ""))
    except InvalidOperation:
        return None


# ---------------------------------------------------------------------------
# Public parser
# ---------------------------------------------------------------------------

def parse_bill_text(text: str) -> dict:
    """
    Extract structured fields from the raw body text of a PITC bill page.

    Expects the string returned by Playwright's page.inner_text('body'), which
    preserves newlines and collapses extra spaces within lines.

    Returns a dict with these keys (any field the parser cannot find is None):
        billing_month   int   1–12
        billing_year    int   e.g. 2026
        issue_date      date  or None
        due_date        date  or None
        amount_payable  Decimal  or None   (payable within due date)
        amount_after_due Decimal or None   (payable after due date)
        units_consumed  Decimal  or None
    """
    result: dict = {
        "billing_month":    None,
        "billing_year":     None,
        "issue_date":       None,
        "due_date":         None,
        "amount_payable":   None,
        "amount_after_due": None,
        "units_consumed":   None,
    }

    # Uppercase and normalise runs of spaces (not newlines) to a single space
    # so all string literals in the regexes match without worrying about case
    # or extra whitespace.
    normalised = re.sub(r" +", " ", text.upper())

    # ---- Dates ----
    m = _DATE_LINE_RE.search(normalised)
    if m:
        billing_month_str, issue_str, due_str = m.groups()
        my = _parse_my(billing_month_str)
        if my:
            result["billing_month"], result["billing_year"] = my
        result["issue_date"] = _parse_dmy(issue_str)
        result["due_date"]   = _parse_dmy(due_str)

    # ---- Amounts ----
    m = _AMOUNT_PAYABLE_RE.search(normalised)
    if m:
        # One of the two layout groups will be None; pick whichever matched.
        result["amount_payable"] = _parse_decimal(m.group(1) or m.group(2))

    m = _AMOUNT_AFTER_DUE_RE.search(normalised)
    if m:
        result["amount_after_due"] = _parse_decimal(m.group(1))

    # ---- Units ----
    m = _UNITS_RE.search(normalised)
    if m:
        result["units_consumed"] = _parse_decimal(m.group(1))

    return result


# ---------------------------------------------------------------------------
# Scraper class
# ---------------------------------------------------------------------------

class PitcScraper(BaseScraper):
    """
    Scraper for the PITC electricity bill portal.

    Instantiate once per DISCO, passing the correct portal URL.
    The same instance is reused across all calls for that DISCO.
    """

    def __init__(self, portal_url: str) -> None:
        self.portal_url = portal_url

    def fetch_bill(self, consumer_no: str, reference_no: str | None) -> dict:
        """
        Open the portal, submit the reference number, wait for the bill to
        load, then return the parsed bill fields as a dict.

        Prefers reference_no as the search key; falls back to consumer_no if
        reference_no is None.

        Raises RuntimeError on any scraping failure (network timeout, element
        not found, empty page, etc.) so the caller can treat all failures
        uniformly without catching Playwright-specific exceptions.
        """
        from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
        from playwright.sync_api import sync_playwright

        lookup_no = reference_no or consumer_no

        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            try:
                page = browser.new_page()

                # Load the DISCO's bill portal homepage.
                page.goto(self.portal_url, timeout=30_000)

                # Fill the reference number into the portal's search input.
                # The PITC portal has a single visible text field on the page.
                # If the portal ever changes its markup, update this selector —
                # e.g. '#refno', '#txtRefNo', or 'input[name="ref"]'.
                page.fill("input[type='text']", lookup_no)

                # Submit the search form.  PITC portals use either
                # <input type="submit"> or <button type="submit">.
                page.click("input[type='submit'], button[type='submit']")

                # Wait until the page is fully loaded (no pending network requests
                # for 500 ms).  The bill renders as HTML, so networkidle is reliable.
                page.wait_for_load_state("networkidle", timeout=20_000)

                # Extract all visible text from the page.  Because the bill is
                # rendered as selectable HTML text (not an image), inner_text()
                # gives us the complete bill content — no OCR needed.
                raw_text = page.inner_text("body")

                if not raw_text.strip():
                    raise RuntimeError("Portal returned an empty page")

                return parse_bill_text(raw_text)

            except PlaywrightTimeoutError as exc:
                raise RuntimeError(
                    f"Timed out loading {self.portal_url}"
                ) from exc
            finally:
                browser.close()


# ---------------------------------------------------------------------------
# Quick smoke-test — run with:  python -m app.scraping.providers.pitc
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    # Layout A: each value on its own line (simpler portal rendering)
    sample_multiline = """UNITS CONSUMED    1301
BILL MONTH    DUE DATE    REFERENCE NO    PAYABLE WITHIN DUE DATE
71394
MAY 26    10 JUN 26    14 14124 2017500 U
PAYABLE AFTER DUE DATE
Till 15-JUN-26
74113
After 15-JUN-26
76831"""

    # Layout B: GEPCO — label and amount are tab-separated cells on the same row.
    # L.P. surcharge (5312) appears between the payable amount and "Till" and must
    # NOT be captured as amount_payable.
    sample_gepco = (
        "BILL MONTH\tDUE DATE\tREFERENCE NO\tPAYABLE WITHIN DUE DATE\t141673\n"
        "MAY 26\t22 JUN 26\t30 12142 0003700 U\tPAYABLE AFTER DUE DATE\t\n"
        "PAYABLE WITHIN DUE DATE\t141673\n"
        "L.P.SURCHARGE\t\n"
        "5312\n"
        "Till 25-JUN-26\n"
        "146985\n"
        "After 25-JUN-26\n"
        "152297"
    )

    for label, sample in [("IESCO multi-line", sample_multiline), ("GEPCO tab-separated", sample_gepco)]:
        print(f"\n--- {label} ---")
        result = parse_bill_text(sample)
        for k, v in result.items():
            print(f"  {k}: {v}")
