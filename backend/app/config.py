"""
Central configuration. All values come from environment variables
(loaded from a .env file in local development). Nothing secret is
hard-coded here.
"""
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEFAULT_JWT_SECRET = "change_this_to_a_long_random_string"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # --- Application ---
    APP_NAME: str = "Utility Bill Tracking System"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False

    # --- Database (your existing MySQL "billtracker") ---
    DB_HOST: str = "localhost"
    DB_PORT: int = 3306
    DB_USER: str = "root"
    DB_PASSWORD: str = "change_me"
    DB_NAME: str = "billtracker"

    # --- Redis (Celery broker + cache) ---
    REDIS_URL: str = "redis://localhost:6379/0"

    # --- Auth ---
    JWT_SECRET: str = _DEFAULT_JWT_SECRET
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_MINUTES: int = 480
    REFRESH_TOKEN_DAYS: int = 7

    # --- CORS ---
    # Space-separated list of allowed origins, e.g. "http://localhost:5173 https://app.example.com"
    # Must be set via .env before production deployment.
    CORS_ORIGINS: str = "http://localhost:5173"

    # --- Scraping schedule ---
    SCRAPE_MAX_ATTEMPTS: int = 25   # hard stop: stop retrying after 25 days

    @field_validator("JWT_SECRET")
    @classmethod
    def jwt_secret_must_not_be_default(cls, v: str) -> str:
        if v == _DEFAULT_JWT_SECRET:
            raise ValueError(
                "JWT_SECRET has not been changed from the default placeholder. "
                "Generate a secure value: "
                "python -c \"import secrets; print(secrets.token_hex(64))\""
            )
        if len(v) < 32:
            raise ValueError("JWT_SECRET must be at least 32 characters.")
        return v

    @property
    def database_url(self) -> str:
        return (
            f"mysql+pymysql://{self.DB_USER}:{self.DB_PASSWORD}"
            f"@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"
        )


settings = Settings()