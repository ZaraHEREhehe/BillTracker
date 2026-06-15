"""
Scraper for the K-Electric (KE) duplicate bill portal.

URL: https://staging.ke.com.pk:24555/ReBrand/DuplicateBill.aspx

The CAPTCHA is rendered as plain DOM text — no OCR or external service needed.
Units are extracted from the downloaded PDF bill (text is selectable/copyable).
"""
import logging
import os
import re
import tempfile
from datetime import date
from decimal import Decimal, InvalidOperation

from app.scraping.base_scraper import BaseScraper

logger = logging.getLogger(__name__)


_PORTAL_URL = "https://staging.ke.com.pk:24555/ReBrand/DuplicateBill.aspx"
_MAX_CAPTCHA_RETRIES = 5

_MONTH_MAP: dict[str, int] = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}

# "Units (KWh) 3090.606" — most precise form in the PDF
_UNITS_KWH_RE = re.compile(r"Units\s*\(KWh\)\s*([\d,]+(?:\.\d+)?)", re.IGNORECASE)
# "3,091 units" — fallback summary line
_UNITS_SUMMARY_RE = re.compile(r"([\d,]+(?:\.\d+)?)\s+units", re.IGNORECASE)
# Matches ": Jun-26 : 10-Jun-2026" — pdfplumber strips label names, leaving just colons + values
_ISSUE_DATE_RE = re.compile(
    r"[A-Za-z]{3}-\d{2}\s*:\s*(\d{1,2}-[A-Za-z]{3}-\d{4})",
    re.IGNORECASE,
)


# ---------------------------------------------------------------------------
# Parsing helpers
# ---------------------------------------------------------------------------

def _parse_month(s: str) -> tuple[int, int] | None:
    m = re.match(r"^([A-Za-z]{3})-(\d{2})$", s.strip())
    if not m:
        return None
    mon, yr = m.groups()
    month = _MONTH_MAP.get(mon.lower())
    return (month, 2000 + int(yr)) if month else None


def _parse_date(s: str) -> date | None:
    m = re.match(r"^(\d{1,2})-([A-Za-z]{3})-(\d{4})$", s.strip())
    if not m:
        return None
    day, mon, yr = m.groups()
    month = _MONTH_MAP.get(mon.lower())
    if not month:
        return None
    try:
        return date(int(yr), month, int(day))
    except ValueError:
        return None


def _parse_amount(s: str) -> Decimal | None:
    try:
        return Decimal(s.strip().replace(",", ""))
    except InvalidOperation:
        return None


def parse_ke_row(cells: list[str]) -> dict:
    """Parse a bill table row. Column order: Month | Bill Type | Payable Before Due | Due Date | Payable After Due."""
    result: dict = {
        "billing_month":    None,
        "billing_year":     None,
        "issue_date":       None,
        "due_date":         None,
        "amount_payable":   None,
        "amount_after_due": None,
        "units_consumed":   None,
    }
    if len(cells) < 5:
        return result
    month_year = _parse_month(cells[0])
    if month_year:
        result["billing_month"], result["billing_year"] = month_year
    result["due_date"]         = _parse_date(cells[3])
    result["amount_payable"]   = _parse_amount(cells[2])
    result["amount_after_due"] = _parse_amount(cells[4])
    return result


# ---------------------------------------------------------------------------
# PDF units extraction
# ---------------------------------------------------------------------------

def _extract_from_pdf(pdf_path: str) -> tuple[Decimal | None, date | None]:
    """Extract units_consumed and issue_date from a KE bill PDF, then delete the file."""
    try:
        import pdfplumber
        with pdfplumber.open(pdf_path) as pdf:
            text = "\n".join(p.extract_text() or "" for p in pdf.pages)

        units: Decimal | None = None
        for pattern in (_UNITS_KWH_RE, _UNITS_SUMMARY_RE):
            m = pattern.search(text)
            if m:
                try:
                    units = Decimal(m.group(1).replace(",", ""))
                    break
                except InvalidOperation:
                    continue

        issue_date: date | None = None
        m = _ISSUE_DATE_RE.search(text)
        if m:
            issue_date = _parse_date(m.group(1).replace("/", "-").replace(" ", "-"))

        return units, issue_date
    except Exception:
        return None, None
    finally:
        try:
            os.remove(pdf_path)
        except OSError:
            pass


# ---------------------------------------------------------------------------
# Scraper
# ---------------------------------------------------------------------------

class KeScraper(BaseScraper):
    """Scraper for K-Electric's duplicate bill portal using Playwright headless Chrome."""

    def fetch_bill(self, consumer_no: str, reference_no: str | None) -> dict:
        from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
        from playwright.sync_api import sync_playwright

        account_no = reference_no or ""

        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                headless=True,
                args=["--ignore-certificate-errors"],
            )
            try:
                page = browser.new_page()
                page.goto(_PORTAL_URL, timeout=30_000, wait_until="networkidle")

                page.get_by_placeholder("Account Number").fill(account_no)
                page.get_by_placeholder("Consumer Number").fill(consumer_no)

                for attempt in range(1, _MAX_CAPTCHA_RETRIES + 1):
                    captcha_text = page.locator("#lblCaptcha").inner_text().strip()
                    if not captcha_text:
                        raise RuntimeError("Could not read CAPTCHA text from #lblCaptcha")

                    logger.info("KE attempt %d: CAPTCHA = '%s'", attempt, captcha_text)
                    page.get_by_placeholder("Enter (Letters are case sensitive)").fill(captcha_text)
                    page.locator("#btnViewBill").click()

                    # Wait for table rows to appear instead of sleeping
                    try:
                        page.wait_for_selector("table tr:has(td)", timeout=8_000)
                    except PlaywrightTimeoutError:
                        pass

                    rows = page.locator("table tr").all()
                    for row in rows:
                        tds = row.locator("td").all()
                        if len(tds) < 5:
                            continue
                        cells = [td.inner_text().strip() for td in tds[:5]]
                        bill = parse_ke_row(cells)
                        if not bill["billing_month"]:
                            continue

                        # Download PDF and extract units, then discard the file
                        try:
                            download_btn = row.locator(
                                "input[value*='Download' i], button:has-text('Download'), "
                                "input[type='button'][value*='Download' i]"
                            ).first
                            with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
                                tmp_path = tmp.name
                            with page.expect_download(timeout=30_000) as dl_info:
                                download_btn.click()
                            dl_info.value.save_as(tmp_path)
                            bill["units_consumed"], bill["issue_date"] = _extract_from_pdf(tmp_path)
                        except Exception:
                            bill["units_consumed"] = None

                        return bill

                    logger.warning("KE attempt %d failed — refreshing CAPTCHA", attempt)
                    page.evaluate("GenerateCaptcha()")
                    page.wait_for_timeout(500)

                raise RuntimeError(f"KE CAPTCHA unsolved after {_MAX_CAPTCHA_RETRIES} attempts")

            except PlaywrightTimeoutError as exc:
                raise RuntimeError("Timed out loading KE portal") from exc
            finally:
                browser.close()


# ---------------------------------------------------------------------------
# Smoke-test:  python -m app.scraping.providers.ke
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    sample = ["Jun-26", "Star Bill", "204,932", "24-Jun-2026", "217,821"]
    parsed = parse_ke_row(sample)
    for k, v in parsed.items():
        print(f"  {k}: {v!r}")
