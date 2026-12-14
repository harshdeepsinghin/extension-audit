import os
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# Anchor every default path to the repository instead of the current working
# directory or a developer's machine. This keeps `pytest`, `uvicorn`, Docker,
# and a fresh `git clone` behaving identically.
BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    PROJECT_NAME: str = "ExtensionAudit API"
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL", f"sqlite:///{BACKEND_DIR / 'extension_audit.db'}"
    )
    DATA_DIR: str = os.getenv("DATA_DIR", str(REPO_ROOT / "data"))
    RULES_PATH: str = os.getenv(
        "RULES_PATH", str(BACKEND_DIR / "app" / "analysis" / "rules.json")
    )
    # Comma-separated browser origins allowed to call the API. The default keeps
    # local development working; operators must set this before exposing the API.
    ALLOWED_ORIGINS: str = os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,http://localhost:8000,http://127.0.0.1:8000",
    )

    model_config = SettingsConfigDict(env_file=str(REPO_ROOT / ".env"))

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.ALLOWED_ORIGINS.split(",") if origin.strip()]


settings = Settings()

# Ensure DATA_DIR and subdirectories exist
os.makedirs(settings.DATA_DIR, exist_ok=True)
os.makedirs(os.path.join(settings.DATA_DIR, "extensions"), exist_ok=True)
