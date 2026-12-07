import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


class Settings:
    APP_NAME: str = os.getenv("APP_NAME", "Data Access Control Management System")
    MONGODB_URI: str = os.getenv("MONGODB_URI", "mongodb://127.0.0.1:27017")
    MONGODB_DB_NAME: str = os.getenv("MONGODB_DB_NAME", "dacms_db")
    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "")
    JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
    JWT_EXPIRE_MINUTES: int = int(os.getenv("JWT_EXPIRE_MINUTES", "60"))
    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5000,http://127.0.0.1:5000",
        ).split(",")
        if origin.strip()
    ]
    PORT: int = int(os.getenv("PORT", "8000"))

    def validate(self) -> None:
        if not self.JWT_SECRET_KEY or len(self.JWT_SECRET_KEY) < 16:
            raise RuntimeError(
                "JWT_SECRET_KEY must be set in environment variables (.env) with at least 16 characters."
            )
        if not self.MONGODB_URI:
            raise RuntimeError("MONGODB_URI must be set in environment variables (.env).")


settings = Settings()
settings.validate()
