from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import require_admin
from app.models import AccessMapping, User
from app.schemas import RoleType, UserWithStatsResponse

router = APIRouter(prefix="/api/users", tags=["Users (Admin)"])


@router.get("", response_model=list[UserWithStatsResponse])
def list_users(
    role: Optional[RoleType] = Query(default=None),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    counts_subq = (
        db.query(
            AccessMapping.user_id,
            func.count(AccessMapping.id).label("cnt"),
        )
        .group_by(AccessMapping.user_id)
        .subquery()
    )

    query = db.query(User, func.coalesce(counts_subq.c.cnt, 0)).outerjoin(
        counts_subq, User.id == counts_subq.c.user_id
    )
    if role:
        query = query.filter(User.role == role)

    rows = query.order_by(User.created_at.desc()).all()
    return [
        UserWithStatsResponse(
            id=user.id,
            full_name=user.full_name,
            email=user.email,
            role=user.role,
            created_at=user.created_at,
            assigned_dataset_count=int(cnt),
        )
        for user, cnt in rows
    ]
