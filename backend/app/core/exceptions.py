"""Typed application exceptions, mapped to HTTP responses at the API edge."""


class AppError(Exception):
    """Base class for application errors."""


class NotFoundError(AppError):
    pass


class RuleViolationError(AppError):
    """Raised when a business rule is violated (e.g. illegal status change)."""
