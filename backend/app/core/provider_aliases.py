"""
Short-name / abbreviation → canonical provider_name mapping.

Used by the bulk-upload preview endpoint to resolve common DISCO abbreviations
that appear in bank Excel files (e.g. "IESCO") to the full provider_name stored
in the utility_provider table.

Matching order in bulk upload:
  1. NTN exact match  (provider_by_ntn dict)
  2. Abbreviation lookup  (this table, case-insensitive key)
  3. Full provider_name exact match  (provider_by_name dict, case-insensitive)

IMPORTANT: Keep this table consistent with app/scraping/registry.py — if a new
provider is added to the scraper registry or the utility_provider seed data
changes the canonical provider_name, update this table accordingly.
"""

# Keys are lowercased at lookup time; values must match utility_provider.provider_name exactly.
PROVIDER_ABBREVIATIONS: dict[str, str] = {
    "iesco":    "Islamabad Electric Supply Company Ltd",
    "lesco":    "Lahore Electric Supply Company Ltd",
    "gepco":    "Gujranwala Electric Power Company Ltd",
    "mepco":    "Multan Electric Power Company Ltd",
    "pesco":    "Peshawar Electric Supply Company Ltd",
    "fesco":    "Faisalabad Electric Supply Company Ltd",
    "hesco":    "Hyderabad Electric Supply Company Ltd",
    "sepco":    "Sukkur Electric Power Company Ltd",
    "qesco":    "Quetta Electric Supply Company Ltd",
    "hepco":    "Hazara Electric Supply Company Ltd",
    "ke":       "K-Electric Ltd",
    "k-electric": "K-Electric Ltd",
    "wapda":    "Water and Power Development Authority",
    "ajkesco":  "Azad Kashmir Electric Supply Company",
    "gbesco":   "Gilgit-Baltistan Electric Supply Company",
    "sngpl":    "Sui Northern Gas Pipelines Ltd",
    "ssgc":     "Sui Southern Gas Company Ltd",
    "ntc":      "National Telecommunication Corporation",
    "ptcl":     "PTCL",
    "nayatel":  "Nayatel (Pvt) Ltd",
}
