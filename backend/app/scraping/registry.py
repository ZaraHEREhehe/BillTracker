"""
Maps each utility provider (by NTN) to its scraper instance.

The Celery worker calls get_scraper(provider_ntn) to retrieve the right
pre-configured scraper at runtime — no branching in the worker code.
"""
from app.scraping.providers.pitc import PitcScraper

# Keys are the NTN values stored in the utility_provider table.
# PitcScraper accepts its portal URL at construction time; all four PITC
# DISCOs share the same class — only the URL differs.
REGISTRY: dict[str, PitcScraper] = {
    "2748840-3": PitcScraper("https://bill.pitc.com.pk/iescobill"),   # IESCO
    "2972920-3": PitcScraper("https://bill.pitc.com.pk/gepcobill"),   # GEPCO
    "3048930-0": PitcScraper("https://bill.pitc.com.pk/fescobill"),   # FESCO
    "3011207-9": PitcScraper("https://bill.pitc.com.pk/mepcobill"),   # MEPCO
    "2228080-4": PitcScraper("https://bill.pitc.com.pk/pescobill"),   # PESCO
    "B577072-1": PitcScraper("https://bill.pitc.com.pk/hazecobill"),  # HEPCO (Hazara)
    "3016682-9": PitcScraper("https://bill.pitc.com.pk/hescobill"),   # HESCO (Hyderabad)
    "3801689-3": PitcScraper("https://bill.pitc.com.pk/sepcobill"),   # SEPCO
    "3044052-1": PitcScraper("https://bill.pitc.com.pk/qescobill"),   # QESCO
    "3041094-7": PitcScraper("https://bill.pitc.com.pk/lescobill"),   # LESCO
}


def get_scraper(provider_ntn: str) -> PitcScraper:
    """
    Return the scraper instance for the given provider NTN.
    Raises ValueError if no scraper is registered for that provider.
    """
    scraper = REGISTRY.get(provider_ntn)
    if scraper is None:
        raise ValueError(f"No scraper registered for provider NTN: {provider_ntn!r}")
    return scraper
