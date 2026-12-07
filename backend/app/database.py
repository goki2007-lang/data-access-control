from datetime import datetime, timezone
from bson import ObjectId
from bson.errors import InvalidId
from pymongo import ASCENDING, MongoClient
from pymongo.database import Database
from app.config import settings

_client: MongoClient | None = None


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def get_mongo_client() -> MongoClient:
    global _client
    if _client is None:
        _client = MongoClient(
            settings.MONGODB_URI,
            serverSelectionTimeoutMS=5000,
            tz_aware=True,
            tzinfo=timezone.utc,
        )
    return _client


def get_db() -> Database:
    return get_mongo_client()[settings.MONGODB_DB_NAME]


def ensure_indexes(db: Database) -> None:
    db["users"].create_index([("email", ASCENDING)], unique=True, name="uq_users_email")
    db["datasets"].create_index(
        [("name_lower", ASCENDING)], unique=True, name="uq_datasets_name_lower"
    )
    db["access_mappings"].create_index(
        [("user_id", ASCENDING), ("dataset_id", ASCENDING)],
        unique=True,
        name="uq_user_dataset_access",
    )
    db["access_mappings"].create_index([("user_id", ASCENDING)], name="idx_access_user")
    db["access_mappings"].create_index(
        [("dataset_id", ASCENDING)], name="idx_access_dataset"
    )


def init_db() -> None:
    db = get_db()
    db.command("ping")
    ensure_indexes(db)


def close_db() -> None:
    global _client
    if _client is not None:
        _client.close()
        _client = None


def parse_object_id(value: str) -> ObjectId | None:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        return None
