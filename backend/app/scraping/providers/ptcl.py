"""
Scraper for the PTCL (Pakistan Telecommunication Company Limited) public bill portal.

URL: https://ptcl.com.pk/customer/publicbill_payment

Portal flow:
  1. Activate the "PTCL Landline/VFone Postpaid" tab (<li id="tabPTCL">).
     It is the default-selected tab on page load (class="current_li"), so
     the form is often already visible and the click can be skipped.
  2. Fill two separate fields: Area Code + Telephone No.
  3. Read the 5-digit image CAPTCHA and fill #CaptchaInputText.
  4. Click "Inquire Bill" (input[value='Inquire Bill']).
  5. Parse the result rendered inline on the page.

CAPTCHA strategy:
  - First tries to find the code in the DOM (hidden input / JS variable) — some
    portal versions expose it without requiring OCR.
  - Falls back to screenshot + pytesseract OCR if the DOM approach yields nothing.
  - Retries up to _MAX_CAPTCHA_RETRIES times (fresh page load each time so the
    CAPTCHA image changes).

Field availability — PTCL's public inquiry is narrower than other providers:
  Exposed  : Total Due Amount, Due Date, Status
  NOT shown: billing month, GST, income tax, arrears, units consumed, consumer name.

  Only the three exposed fields are extracted.  billing_month/billing_year are
  derived from due_date.  All other bill fields are NULL for PTCL — intentional.

Try-order for account lookup:
  reference_no first, consumer_no second (fallback).
  Both stored as "AREACODE-NUMBER" (e.g. "051-9273177").
"""
import io
import logging
import re
from datetime import date
from decimal import Decimal, InvalidOperation

from app.scraping.base_scraper import BaseScraper

logger = logging.getLogger(__name__)

_MAX_CAPTCHA_RETRIES = 8

# ---------------------------------------------------------------------------
# Compiled regexes
# ---------------------------------------------------------------------------

_DUE_DATE_RE = re.compile(
    r"Due\s+Date\s+(\d{1,2})-(\d{2})-(\d{4})",
    re.IGNORECASE,
)
_AMOUNT_RE = re.compile(
    r"Total\s+Due\s+Amount\s+([\d,]+(?:\.\d{1,2})?)",
    re.IGNORECASE,
)
_STATUS_RE = re.compile(r"Status\s+(\w+)", re.IGNORECASE)


# ---------------------------------------------------------------------------
# Parsing helpers
# ---------------------------------------------------------------------------

def _parse_decimal(s: str) -> Decimal | None:
    try:
        return Decimal(s.replace(",", ""))
    except InvalidOperation:
        return None


# ---------------------------------------------------------------------------
# Public parser
# ---------------------------------------------------------------------------

def parse_bill_text(text: str) -> dict:
    """
    Extract structured fields from the raw body text of a PTCL bill inquiry page.

    Returns a dict with:
        billing_month, billing_year  — derived from due_date
        due_date                     — date or None
        amount_payable               — Decimal or None  ("0" → Decimal('0'))
        portal_status                — "PAID", "UNPAID", or None
        (all other standard bill fields are None — PTCL doesn't expose them)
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
        "portal_status":     None,
    }

    m = _DUE_DATE_RE.search(text)
    if m:
        day, month, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
        try:
            result["due_date"]      = date(year, month, day)
            result["billing_month"] = month
            result["billing_year"]  = year
        except ValueError:
            pass

    m = _AMOUNT_RE.search(text)
    if m:
        result["amount_payable"] = _parse_decimal(m.group(1))

    m = _STATUS_RE.search(text)
    if m:
        result["portal_status"] = m.group(1).upper()

    return result


# ---------------------------------------------------------------------------
# CAPTCHA reader
# ---------------------------------------------------------------------------

def _read_captcha(page) -> str | None:
    """
    Attempt to obtain the 5-digit PTCL CAPTCHA code.

    Strategy 1 — DOM inspection:
      Some portal versions store the CAPTCHA answer in a hidden input or a
      JS variable.  If found, no OCR is needed.

    Strategy 2 — pytesseract OCR:
      Screenshot the CAPTCHA image element and run Tesseract on it.
      Requires: pip install pytesseract Pillow
                + Tesseract binary (https://github.com/UB-Mannheim/tesseract/wiki)

    Returns the digits string, or None if all strategies fail.
    """
    # --- Strategy 1: look for CAPTCHA answer in DOM hidden fields ---
    for sel in [
        "input[type='hidden'][id*='aptcha' i]",
        "input[type='hidden'][name*='aptcha' i]",
        "input[type='hidden'][id*='captchaText' i]",
    ]:
        loc = page.locator(sel)
        if loc.count() > 0:
            val = (loc.first.get_attribute("value") or "").strip()
            if val and val.isdigit() and len(val) == 5:
                logger.info("PTCL CAPTCHA: found in DOM hidden field: %r", val)
                return val

    # --- Strategy 1b: JS variable ---
    for js_var in ["captchaText", "CaptchaText", "strCaptcha", "captchaCode", "CaptchaCode"]:
        try:
            val = page.evaluate(f"typeof {js_var} !== 'undefined' ? String({js_var}) : ''")
            if val and val.strip().isdigit() and len(val.strip()) == 5:
                logger.info("PTCL CAPTCHA: found in JS var %s: %r", js_var, val)
                return val.strip()
        except Exception:
            pass

    # --- Strategy 2: OCR on the CAPTCHA image ---
    try:
        import pytesseract
        from PIL import Image
        import os

        # On Windows, Tesseract installs to a fixed path not always on PATH.
        _tess_paths = [
            r"C:\Program Files\Tesseract-OCR\tesseract.exe",
            r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
        ]
        if not pytesseract.pytesseract.tesseract_cmd or pytesseract.pytesseract.tesseract_cmd == "tesseract":
            for _p in _tess_paths:
                if os.path.isfile(_p):
                    pytesseract.pytesseract.tesseract_cmd = _p
                    break

        img_loc = None
        for sel in [
            "#captchaImage",                 # confirmed from live page HTML
            "img[src='/Customer/GenerateCaptcha']",
            "img[id*='aptcha' i]",
            "img[src*='aptcha' i]",
        ]:
            loc = page.locator(sel)
            if loc.count() > 0:
                img_loc = loc.first
                break

        if img_loc is None:
            logger.warning("PTCL CAPTCHA: no image element found — share the <img> HTML so the selector can be fixed")
            return None

        img_bytes = img_loc.screenshot()
        img = Image.open(io.BytesIO(img_bytes)).convert("L")   # grayscale
        # Scale 3x — Tesseract performs much better on larger images.
        w, h = img.size
        img = img.resize((w * 3, h * 3), Image.LANCZOS)
        img = img.point(lambda x: 0 if x < 140 else 255)       # binarise

        code = pytesseract.image_to_string(
            img,
            config="--psm 7 -c tessedit_char_whitelist=0123456789",
        ).strip().replace(" ", "")

        logger.info("PTCL CAPTCHA OCR result: %r", code)
        # PTCL CAPTCHA is always exactly 5 digits; discard anything else.
        if code and len(code) == 5 and code.isdigit():
            return code
        logger.warning("PTCL CAPTCHA OCR gave unexpected result %r — will retry", code)
        return None

    except ImportError:
        logger.error(
            "PTCL CAPTCHA: pytesseract or Pillow not installed. "
            "Run: pip install pytesseract Pillow  "
            "and install Tesseract from https://github.com/UB-Mannheim/tesseract/wiki"
        )
        return None
    except Exception as exc:
        logger.warning("PTCL CAPTCHA OCR error: %s", exc)
        return None


# ---------------------------------------------------------------------------
# Scraper
# ---------------------------------------------------------------------------

def _split_number(full_no: str) -> tuple[str, str]:
    """Split "051-9273177" → ("051", "9273177"). Falls back to ("", full_no)."""
    if "-" in full_no:
        area, phone = full_no.split("-", 1)
        return area.strip(), phone.strip()
    return "", full_no.strip()


class PtclScraper(BaseScraper):
    """
    Scraper for the PTCL public bill inquiry portal.

    Tries reference_no first, then consumer_no as fallback.
    Each number gets up to _MAX_CAPTCHA_RETRIES attempts to solve the image CAPTCHA
    (fresh page load per attempt so the CAPTCHA image changes each time).
    """

    PORTAL_URL = "https://ptcl.com.pk/customer/publicbill_payment"

    def fetch_bill(self, consumer_no: str, reference_no: str | None) -> dict:
        from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
        from playwright.sync_api import sync_playwright

        numbers_to_try: list[tuple[str, str]] = []
        if reference_no:
            numbers_to_try.append(("reference_no", reference_no))
        if consumer_no and consumer_no != reference_no:
            numbers_to_try.append(("consumer_no", consumer_no))

        if not numbers_to_try:
            raise RuntimeError("No account numbers provided for PTCL lookup")

        last_error = "No numbers tried"

        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            try:
                for num_idx, (label, full_no) in enumerate(numbers_to_try):
                    area_code, phone_no = _split_number(full_no)
                    logger.info(
                        "PTCL number %d/%d: %s=%r  area=%r  phone=%r",
                        num_idx + 1, len(numbers_to_try), label, full_no, area_code, phone_no,
                    )

                    page = None
                    try:
                        for captcha_attempt in range(1, _MAX_CAPTCHA_RETRIES + 1):
                            # Close previous page — fresh session means a new CAPTCHA image.
                            if page is not None:
                                try:
                                    page.close()
                                except Exception:
                                    pass

                            logger.info(
                                "PTCL CAPTCHA attempt %d/%d for %s=%r",
                                captcha_attempt, _MAX_CAPTCHA_RETRIES, label, full_no,
                            )

                            page = browser.new_page()
                            # Use "load" so JS has run — domcontentloaded leaves
                            # all tab content hidden (offsetParent=null).
                            page.goto(
                                self.PORTAL_URL,
                                timeout=30_000,
                                wait_until="load",
                            )

                            # Click the PTCL Landline/VFone Postpaid tab.
                            # DOM inspection (June 2026): tab content starts hidden;
                            # click triggers JS that shows #item_2.  networkidle is
                            # never reached on this portal so wait for #Telephone.
                            page.locator("#tabPTCL").click(timeout=10_000)
                            page.wait_for_selector(
                                "#Telephone", state="visible", timeout=15_000
                            )

                            # DOM-confirmed field structure (June 2026):
                            #   #DeptID   → "Inquire Bill By" select — "Landline Number"
                            #               pre-selected; no change needed
                            #   #Areacode → Area Code <select> dropdown (e.g. "021")
                            #   #Telephone→ Phone No  text input (e.g. "32628711")
                            page.locator("#Areacode").select_option(area_code)
                            page.locator("#Telephone").fill(phone_no)

                            # Read CAPTCHA
                            captcha_code = _read_captcha(page)
                            if not captcha_code:
                                # OCR returned None (bad image or non-5-digit result).
                                # A fresh page load gives a new CAPTCHA image, so retry.
                                last_error = f"{label} ({full_no}): CAPTCHA OCR unreadable (attempt {captcha_attempt})"
                                logger.warning("PTCL: %s", last_error)
                                continue

                            page.locator("#CaptchaInputText").fill(captcha_code)
                            logger.info("PTCL CAPTCHA filled: %r", captcha_code)

                            # Submit — real button is type="button" with onclick="Inquirebill()"
                            page.click("input[value='Inquire Bill']")
                            page.wait_for_load_state("networkidle", timeout=20_000)

                            raw_text = page.inner_text("body")

                            if "total due amount" not in raw_text.lower():
                                logger.warning(
                                    "PTCL CAPTCHA attempt %d: code %r — no bill result "
                                    "(wrong CAPTCHA or invalid phone number)",
                                    captcha_attempt, captcha_code,
                                )
                                continue  # try again with a fresh CAPTCHA

                            result = parse_bill_text(raw_text)
                            if label == "consumer_no":
                                note = (
                                    f"reference_no failed; succeeded with "
                                    f"consumer_no ({full_no})"
                                )
                                logger.info("PTCL fallback used: %s", note)
                                result["_lookup_note"] = note
                            return result

                        else:
                            last_error = (
                                f"{label} ({full_no}): CAPTCHA unsolved after "
                                f"{_MAX_CAPTCHA_RETRIES} attempts"
                            )
                            logger.warning("PTCL: %s", last_error)

                    except PlaywrightTimeoutError as exc:
                        last_error = f"{label} ({full_no}): timeout — {exc}"
                        logger.warning("PTCL timeout: %s", last_error)
                    except Exception as exc:
                        last_error = f"{label} ({full_no}): {exc}"
                        logger.warning("PTCL error: %s", last_error)
                    finally:
                        if page is not None:
                            try:
                                page.close()
                            except Exception:
                                pass

                raise RuntimeError(
                    f"PTCL scrape failed — all numbers exhausted. Last error: {last_error}"
                )
            finally:
                browser.close()


# ---------------------------------------------------------------------------
# Smoke-test:  python -m app.scraping.providers.ptcl
#              python -m app.scraping.providers.ptcl --live
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import sys

    sample_paid = (
        "Bill Information\n"
        "Total Due Amount\n"
        "0\n"
        "Due Date\n"
        "19-06-2026\n"
        "Status\n"
        "Paid\n"
    )
    sample_unpaid = (
        "Bill Information\n"
        "Total Due Amount\n"
        "3,500\n"
        "Due Date\n"
        "30-07-2026\n"
        "Status\n"
        "Unpaid\n"
    )

    for lbl, text in [
        ("Paid bill  (amount=0)", sample_paid),
        ("Unpaid bill (amount=3500)", sample_unpaid),
    ]:
        print(f"\n--- {lbl} ---")
        r = parse_bill_text(text)
        for k, v in r.items():
            print(f"  {k}: {v!r}")

    if "--live" in sys.argv:
        print("\n\n=== LIVE BROWSER TEST ===")
        scraper = PtclScraper()

        print("\n[1] reference_no=021-32628711, consumer_no=021-32628711")
        try:
            live_result = scraper.fetch_bill(
                consumer_no="021-32628711",
                reference_no="021-32628711",
            )
            for k, v in live_result.items():
                print(f"  {k}: {v!r}")
        except Exception as e:
            print(f"  ERROR: {e}")

        print("\n[2] Fallback test — invalid reference_no, valid consumer_no")
        try:
            fallback_result = scraper.fetch_bill(
                consumer_no="021-32628711",
                reference_no="021-00000000",
            )
            for k, v in fallback_result.items():
                print(f"  {k}: {v!r}")
        except Exception as e:
            print(f"  ERROR: {e}")
