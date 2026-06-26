"""
Central configuration. All values come from environment variables
(loaded from a .env file in local development). Nothing secret is
hard-coded here.
"""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # --- Application ---
    APP_NAME: str = "Utility Bill Tracking System"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    # --- Database (your existing MySQL "billtracker") ---
    DB_HOST: str = "localhost"
    DB_PORT: int = 3306
    DB_USER: str = "root"
    DB_PASSWORD: str = "change_me"
    DB_NAME: str = "billtracker"

    # --- Redis (Celery broker + cache) ---
    REDIS_URL: str = "redis://localhost:6379/0"

    # --- Auth ---
    JWT_SECRET: str = "change_this_to_a_long_random_string"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_MINUTES: int = 480
    REFRESH_TOKEN_DAYS: int = 7

    # --- CORS ---
    # Space-separated list of allowed origins, e.g. "http://localhost:5173 https://app.example.com"
    # Must be set via .env before production deployment.
    CORS_ORIGINS: str = "http://localhost:5173"

    # --- Scraping schedule ---
    SCRAPE_MAX_ATTEMPTS: int = 25   # hard stop: stop retrying after 25 days

    @property
    def database_url(self) -> str:
        return (
            f"mysql+pymysql://{self.DB_USER}:{self.DB_PASSWORD}"
            f"@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"
        )


settings = Settings()
