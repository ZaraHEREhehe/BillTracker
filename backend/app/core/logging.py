"""Structured (JSON) logging setup. Call configure_logging() at startup."""
import logging


def configure_logging():
    logging.basicConfig(level=logging.INFO)
    # TODO: swap for structlog JSON formatter during monitoring phase
