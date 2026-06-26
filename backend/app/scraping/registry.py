"""
Maps each utility provider (by NTN) to its scraper instance.

The Celery worker calls get_scraper(provider_ntn) to retrieve the right
pre-configured scraper at runtime — no branching in the worker code.
"""
from app.scraping.base_scraper import BaseScraper
from app.scraping.providers.pitc import PitcScraper
from app.scraping.providers.ke import KeScraper
from app.scraping.providers.ptcl import PtclScraper

# Keys are the NTN values stored in the utility_provider table.
# PitcScraper accepts its portal URL at construction time; all PITC DISCOs
# share the same class — only the URL differs.
# KeScraper uses Botasaurus (anti-detect browser) for reCAPTCHA bypass.
REGISTRY: dict[str, BaseScraper] = {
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

    "1543137-1": KeScraper(),   # K-Electric

    "0801599-6": PtclScraper(),  # PTCL
}


def get_scraper(provider_ntn: str) -> BaseScraper:
    """
    Return the scraper instance for the given provider NTN.
    Raises ValueError if no scraper is registered for that provider.
    """
    scraper = REGISTRY.get(provider_ntn)
    if scraper is None:
        raise ValueError(f"No scraper registered for provider NTN: {provider_ntn!r}")
    return scraper
