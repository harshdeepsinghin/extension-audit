import os
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    PROJECT_NAME: str = "ExtensionAudit API"
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./extension_audit.db")
    DATA_DIR: str = os.getenv("DATA_DIR", "/Users/ektara/Documents/Programs/ExtensionAudit/data")
    RULES_PATH: str = os.getenv(
        "RULES_PATH", 
        "/Users/ektara/Documents/Programs/ExtensionAudit/backend/app/analysis/rules.json"
    )

    class Config:
        env_file = ".env"

settings = Settings()

# Ensure DATA_DIR and subdirectories exist
os.makedirs(settings.DATA_DIR, exist_ok=True)
os.makedirs(os.path.join(settings.DATA_DIR, "extensions"), exist_ok=True)
