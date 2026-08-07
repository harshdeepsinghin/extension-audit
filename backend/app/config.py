import os
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_DATA_DIR = os.path.join(BASE_DIR, "data")
DEFAULT_RULES_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "analysis", "rules.json")

class Settings(BaseSettings):
    PROJECT_NAME: str = "ExtensionAudit API"
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./extension_audit.db")
    DATA_DIR: str = os.getenv("DATA_DIR", DEFAULT_DATA_DIR)
    RULES_PATH: str = os.getenv("RULES_PATH", DEFAULT_RULES_PATH)
    ALLOWED_ORIGINS: str = os.getenv("ALLOWED_ORIGINS", "*")

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()

# Normalize Postgres connection string for SQLAlchemy compatibility if needed
if settings.DATABASE_URL.startswith("postgres://"):
    settings.DATABASE_URL = settings.DATABASE_URL.replace("postgres://", "postgresql://", 1)

# Ensure DATA_DIR and subdirectories exist
os.makedirs(settings.DATA_DIR, exist_ok=True)
os.makedirs(os.path.join(settings.DATA_DIR, "extensions"), exist_ok=True)

