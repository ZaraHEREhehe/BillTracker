"""
Base class every provider scraper inherits from. Each DISCO (IESCO, LESCO...)
gets its own subclass under app/scraping/providers/ that knows how to log in
and locate the bill on that specific portal.
"""
from abc import ABC, abstractmethod


class BaseScraper(ABC):
    """Common interface for all utility-portal scrapers."""

    @abstractmethod
    def fetch_bill(self, consumer_no: str, reference_no: str | None) -> dict:
        """
        Open the portal, locate the current bill, and return the raw document
        (or already-extracted fields). Implemented per provider.
        """
        raise NotImplementedError
