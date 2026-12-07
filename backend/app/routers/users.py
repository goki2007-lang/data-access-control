from typing import Optional
from fastapi import APIRouter, Depends, Query
from pymongo import DESCENDING
from pymongo.database import Database
from app.database import get_db
from app.dependencies import require_admin
from app.schemas import RoleType, UserWithStatsResponse

router = APIRouter(prefix="/api/users", tags=["Users (Admin)"])


@router.get("", response_model=list[UserWithStatsResponse])
def list_users(
    role: Optional[RoleType] = Query(default=None),
    _admin: dict = Depends(require_admin),
    db: Database = Depends(get_db),
):
    query = {"role": role} if role else {}
    users = list(db["users"].find(query).sort("created_at", DESCENDING))

    counts_pipeline = [{"$group": {"_id": "$user_id", "count": {"$sum": 1}}}]
    counts_map = {
        row["_id"]: int(row["count"])
        for row in db["access_mappings"].aggregate(counts_pipeline)
    }

    return [
        UserWithStatsResponse(
            id=str(user["_id"]),
            full_name=user["full_name"],
            email=user["email"],
            role=user["role"],
            created_at=user["created_at"],
            assigned_dataset_count=counts_map.get(user["_id"], 0),
        )
        for user in users
    ]
