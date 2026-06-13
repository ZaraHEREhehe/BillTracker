"""
Maps a provider (by NTN or short code) to its scraper class, so the worker can
pick the right scraper for an account at runtime.

Example (fill in as you build each provider):
    from app.scraping.providers.iesco import IescoScraper
    REGISTRY = {"2748840-3": IescoScraper}
"""
REGISTRY: dict[str, type] = {}


def get_scraper(provider_ntn: str):
    scraper_cls = REGISTRY.get(provider_ntn)
    if scraper_cls is None:
        raise ValueError(f"No scraper registered for provider {provider_ntn}")
    return scraper_cls()
