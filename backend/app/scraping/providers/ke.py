"""
Scraper for the K-Electric (KE) duplicate bill portal.

URL: https://staging.ke.com.pk:24555/ReBrand/DuplicateBill.aspx

Key finding: the CAPTCHA is rendered as plain DOM text (not an image),
so it can be read directly — no OCR or CAPTCHA-solving service needed.

Form fields:
  - Account Number  (13-digit, placeholder "Account Number")
  - Consumer Number (8-digit,  placeholder "Consumer Number")
  - CAPTCHA input   (placeholder "Enter (Letters are case sensitive)")
  - Submit button   ("View Bill")
"""
import re
from datetime import date
from decimal import Decimal, InvalidOperation

from app.scraping.base_scraper import BaseScraper


_PORTAL_URL = "https://staging.ke.com.pk:24555/ReBrand/DuplicateBill.aspx"
_MAX_CAPTCHA_RETRIES = 5

_MONTH_MAP: dict[str, int] = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}


# ---------------------------------------------------------------------------
# Parsing helpers
# ---------------------------------------------------------------------------

def _parse_ke_month(s: str) -> tuple[int, int] | None:
    m = re.match(r"^([A-Za-z]{3})-(\d{2})$", s.strip())
    if not m:
        return None
    mon, yr = m.groups()
    month = _MONTH_MAP.get(mon.lower())
    if month is None:
        return None
    return month, 2000 + int(yr)


def _parse_ke_date(s: str) -> date | None:
    m = re.match(r"^(\d{1,2})-([A-Za-z]{3})-(\d{4})$", s.strip())
    if not m:
        return None
    day, mon, yr = m.groups()
    month = _MONTH_MAP.get(mon.lower())
    if month is None:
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
    """
    Column order: Month | Bill Type | Payable Before Due | Due Date | Payable After Due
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
    if len(cells) < 5:
        return result
    month_year = _parse_ke_month(cells[0])
    if month_year:
        result["billing_month"], result["billing_year"] = month_year
    result["due_date"]         = _parse_ke_date(cells[3])
    result["amount_payable"]   = _parse_amount(cells[2])
    result["amount_after_due"] = _parse_amount(cells[4])
    return result


# ---------------------------------------------------------------------------
# Scraper class
# ---------------------------------------------------------------------------

class KeScraper(BaseScraper):
    """
    Scraper for K-Electric's duplicate bill portal.
    Uses Playwright headless Chrome. The CAPTCHA is plain DOM text, so it is
    read directly — no OCR or external service required.
    """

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

                # Fill account + consumer number once (they persist across CAPTCHA retries)
                page.get_by_placeholder("Account Number").fill(account_no)
                page.get_by_placeholder("Consumer Number").fill(consumer_no)

                for attempt in range(1, _MAX_CAPTCHA_RETRIES + 1):
                    # Read CAPTCHA directly from its known element id
                    captcha_text = page.locator("#lblCaptcha").inner_text().strip()

                    if not captcha_text:
                        raise RuntimeError("Could not read CAPTCHA text from #lblCaptcha")

                    print(f"[KE] Attempt {attempt}: CAPTCHA = '{captcha_text}'")

                    # Fill CAPTCHA answer
                    page.get_by_placeholder("Enter (Letters are case sensitive)").fill(captcha_text)

                    # Click the submit link by its known id (it's an <a> tag, not a <button>)
                    page.locator("#btnViewBill").click()

                    # Wait for results to load on the same page
                    page.wait_for_timeout(4000)

                    rows = page.locator("table tr").all()
                    for row in rows:
                        tds = row.locator("td").all()
                        if len(tds) >= 5:
                            cells = [td.inner_text().strip() for td in tds[:5]]
                            return parse_ke_row(cells)

                    print(f"[KE] Attempt {attempt} failed — refreshing CAPTCHA...")

                    # Refresh CAPTCHA by calling the JS function directly
                    page.evaluate("GenerateCaptcha()")
                    page.wait_for_timeout(1000)

                raise RuntimeError(
                    f"K-Electric CAPTCHA could not be solved after {_MAX_CAPTCHA_RETRIES} attempts"
                )

            except PlaywrightTimeoutError as exc:
                raise RuntimeError(f"Timed out loading KE portal") from exc
            finally:
                browser.close()


# ---------------------------------------------------------------------------
# Smoke-test:  python -m app.scraping.providers.ke
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    sample = ["Jun-26", "Star Bill", "204,932", "24-Jun-2026", "217,821"]
    parsed = parse_ke_row(sample)
    print("Sample parse result:")
    for k, v in parsed.items():
        print(f"  {k}: {v!r}")
