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
#   ... (ED@)       MAY 26        19 MAY 26   20 MAY 26   25 MAY 26
#
# Anchor: either a token ending in % (when ED@ has a value e.g. "1.50 %")
# OR a bare tab (when ED@ is empty).  Using a tab instead of % prevents a
# false match on CONN.DATE (e.g. "15 APR 14") which is separated from the
# preceding cell by a space, not a tab — so \t never fires there.
#
# Captured groups:
#   1 → billing month  "MMM YY"
#   2 → issue date     "DD MMM YY"
#   3 → due date       "DD MMM YY"
# Reading date (between billing month and issue date) is consumed but not kept.
_DATE_LINE_RE = re.compile(
    r"(?:\S*%[\t ]+|\t)"                              # anchor: %+whitespace OR bare tab
    r"(" + _M + r"[\t ]+\d{2})[\t ]+"                # group 1: billing month (MMM YY)
    r"\d{1,2}[\t ]+" + _M + r"[\t ]+\d{2}[\t ]+"    # reading date — skip
    r"(\d{1,2}[\t ]+" + _M + r"[\t ]+\d{2})[\t ]+"  # group 2: issue date (DD MMM YY)
    r"(\d{1,2}[\t ]+" + _M + r"[\t ]+\d{2})",        # group 3: due date (DD MMM YY)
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

# Anchor that locates the end of the "NAME & ADDRESS" label row (including
# any blank lines Playwright inserts between table rows).  Name lines are
# collected in parse_bill_text via a Python loop rather than a single regex,
# because the number of name lines varies (1–2 in practice).
_CONSUMER_NAME_RE = re.compile(
    r"NAME\s*&\s*ADDRESS[^\n]*\n(?:[ \t\r]*\n)*",
    re.IGNORECASE,
)

# GST amount from the GOVT CHARGES table column (e.g. "GST\t65814").
# Negative lookahead (?!\s*#) excludes "IESCO GST # ..." and "GST # ..." lines
# which contain a registration number, not an amount.
# [\t ]+ restricts to the same line — avoids crossing newlines.
_GST_AMOUNT_RE = re.compile(
    r"\bGST\b(?!\s*#)[\t ]+([\d,]+(?:\.\d{1,2})?)",
    re.IGNORECASE,
)

# Income tax — always on the same line as the label.
_INCOME_TAX_RE = re.compile(
    r"INCOME\s+TAX[\t ]+([\d,]+(?:\.\d{1,2})?)",
    re.IGNORECASE,
)

# Arrears — value is on the SAME LINE (tab/space separated).
# [\t ]* (no newlines) ensures a blank ARREAR line returns None instead of
# accidentally capturing the CURRENT BILL amount from the following line.
_ARREARS_RE = re.compile(
    r"ARREAR[\t ]*([\d,]+(?:\.\d{1,2})?)",
    re.IGNORECASE,
)

# Provider's own GST registration number — appears near the top of the bill as
# "<DISCO> GST # 26-00-2716-001-91". A second "GST # <number>" later in the
# document is the consumer's own registration, not the DISCO's, so .search()
# (which stops at the first match) is what we want here.
_PROVIDER_GST_NO_RE = re.compile(
    r"GST\s*#\s*([\d\-]+)",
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
        billing_month      int      1–12
        billing_year       int      e.g. 2026
        issue_date         date     or None
        due_date           date     or None
        amount_payable     Decimal  or None   (payable within due date)
        amount_after_due   Decimal  or None   (payable after due date)
        units_consumed     Decimal  or None
        consumer_name      str      or None
        gst_amount         Decimal  or None
        income_tax_amount  Decimal  or None
        arrears            Decimal  or None
        current_expense    Decimal  or None   (amount_payable - gst_amount - income_tax_amount)
        gst_no             str      or None   (the DISCO's own GST registration number)
    """
    result: dict = {
        "billing_month":     None,
        "billing_year":      None,
        "issue_date":        None,
        "due_date":          None,
        "amount_payable":    None,
        "amount_after_due":  None,
        "units_consumed":    None,
        "consumer_name":     None,
        "gst_amount":        None,
        "income_tax_amount": None,
        "arrears":           None,
        "current_expense":   None,
        "gst_no":            None,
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

    # ---- Consumer name ----
    # Collect consecutive lines after "NAME & ADDRESS" that contain no digits.
    # The first digit-containing line marks the start of the address, so we stop
    # there.  This captures 1–N name lines (e.g. company name + account holder).
    m = _CONSUMER_NAME_RE.search(normalised)
    if m:
        name_lines = []
        for line in normalised[m.end():].splitlines():
            stripped = line.strip()
            if not stripped or re.search(r"\d", stripped):
                break
            name_lines.append(stripped)
        if name_lines:
            result["consumer_name"] = " ".join(name_lines)

    # ---- GST amount ----
    m = _GST_AMOUNT_RE.search(normalised)
    if m:
        result["gst_amount"] = _parse_decimal(m.group(1))

    # ---- Income tax ----
    m = _INCOME_TAX_RE.search(normalised)
    if m:
        result["income_tax_amount"] = _parse_decimal(m.group(1))

    # ---- Arrears (blank line → None; no cross-newline matching) ----
    m = _ARREARS_RE.search(normalised)
    if m:
        result["arrears"] = _parse_decimal(m.group(1))

    # ---- Provider GST registration number ----
    m = _PROVIDER_GST_NO_RE.search(normalised)
    if m:
        result["gst_no"] = m.group(1).strip()

    # ---- Current expense (derived) ----
    if (
        result["amount_payable"] is not None
        and result["gst_amount"] is not None
        and result["income_tax_amount"] is not None
    ):
        result["current_expense"] = (
            result["amount_payable"] - result["gst_amount"] - result["income_tax_amount"]
        )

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
    sample_iesco = (
        "ISLAMABAD ELECTRIC SUPPLY COMPANY ELECTRICITY CONSUMER BILL - (MDI)\n"
        "IESCO GST # 26-00-2716-001-91\n"
        "CONN.DATE\tMNFG. CD\tNO OF AC\tED@\tBILL MONTH\tREADING DATE\tISSUE DATE\tDUE DATE\n"
        "30 AUG 00\t56\t\t1.50 %\tMAY 26\t19 MAY 26\t20 MAY 26\t25 MAY 26\n"
        "CONSUMER ID / UNIQUE KEY\tTARRIF\tSANC.LOAD\tOLD A/C NUMBER\n"
        "2140036095 / 14012613399\tA-2c(06)T\t134\t27143531540800\n"
        "REFERENCE NO\tDIVISION\tWESTRIDGE\n"
        "27 14353 6484500 U\tSUB DIVISION\tWESTRIDGE\n"
        "NAME & ADDRESS\n"
        "MST SHAHMIM ZAHOOR\n"
        "MR IQBAL HASSAN\n"
        "PLAZA AT 301 PESHAWAR ROAD\n"
        "RAWALPINDI\n"
        "GST # 700981300191\n"
        "IESCO CHARGES\tGOVT CHARGES\n"
        "UNITS CONSUMED\t8059\tE.D.\t4427.63\n"
        "ENERGY CHARGES\t292351.34\tTV FEE\t\n"
        "FIX CHARGES\t40000\tGST\t65814\n"
        "LPF PENALTY\t\tINCOME TAX\t51324\n"
        "ARREAR\t\n"
        "CURRENT BILL\t482770.04\n"
        "PAYABLE WITHIN DUE DATE\n"
        "482714\n"
        "L.P.SURCHARGE\n"
        "18061\n"
        "Till 29-MAY-26\n"
        "500775\n"
        "After 29-MAY-26\n"
        "518835\n"
        "PAYABLE AFTER DUE DATE\n"
    )

    # Layout B: each value on its own line (IESCO/MEPCO/PESCO rendering)
    sample_multiline = (
        "UNITS CONSUMED    1301\n"
        "BILL MONTH    DUE DATE    REFERENCE NO    PAYABLE WITHIN DUE DATE\n"
        "71394\n"
        "MAY 26    10 JUN 26    14 14124 2017500 U\n"
        "PAYABLE AFTER DUE DATE\n"
        "Till 15-JUN-26\n"
        "74113\n"
        "After 15-JUN-26\n"
        "76831"
    )

    # Layout A: GEPCO — label and amount are tab-separated cells on the same row.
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

    for label, sample in [
        ("IESCO real bill", sample_iesco),
        ("IESCO multi-line", sample_multiline),
        ("GEPCO tab-separated", sample_gepco),
    ]:
        print(f"\n--- {label} ---")
        result = parse_bill_text(sample)
        for k, v in result.items():
            print(f"  {k}: {v}")
