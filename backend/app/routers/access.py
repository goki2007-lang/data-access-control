from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload
from app.database import get_db
from app.dependencies import require_admin
from app.models import AccessMapping, Dataset, User
from app.schemas import AccessAssignRequest, AccessMappingResponse, MessageResponse

router = APIRouter(prefix="/api/access", tags=["Access Control (Admin)"])


def _to_mapping_response(mapping: AccessMapping) -> AccessMappingResponse:
    return AccessMappingResponse(
        id=mapping.id,
        user_id=mapping.user_id,
        user_name=mapping.user.full_name,
        user_email=mapping.user.email,
        dataset_id=mapping.dataset_id,
        dataset_name=mapping.dataset.name,
        dataset_category=mapping.dataset.category,
        dataset_classification=mapping.dataset.classification,
        permission=mapping.permission,
        assigned_by_id=mapping.assigned_by_id,
        assigned_by_name=mapping.assigned_by.full_name if mapping.assigned_by else None,
        assigned_at=mapping.assigned_at,
    )


@router.get("", response_model=list[AccessMappingResponse])
def list_access_mappings(
    user_id: Optional[int] = Query(default=None, gt=0),
    dataset_id: Optional[int] = Query(default=None, gt=0),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    query = db.query(AccessMapping).options(
        joinedload(AccessMapping.user),
        joinedload(AccessMapping.dataset),
        joinedload(AccessMapping.assigned_by),
    )
    if user_id is not None:
        query = query.filter(AccessMapping.user_id == user_id)
    if dataset_id is not None:
        query = query.filter(AccessMapping.dataset_id == dataset_id)

    mappings = query.order_by(AccessMapping.assigned_at.desc()).all()
    return [
        _to_mapping_response(m)
        for m in mappings
        if m.user is not None and m.dataset is not None
    ]


@router.post(
    "/assign",
    response_model=AccessMappingResponse,
    status_code=status.HTTP_201_CREATED,
)
def assign_dataset_access(
    payload: AccessAssignRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    target_user = db.query(User).filter(User.id == payload.user_id).first()
    if not target_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target user not found.",
        )
    if target_user.role != "USER":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Access mappings can only be assigned to accounts with the USER role (ADMIN accounts already manage all datasets).",
        )

    dataset = db.query(Dataset).filter(Dataset.id == payload.dataset_id).first()
    if not dataset:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target dataset not found.",
        )

    existing = (
        db.query(AccessMapping)
        .filter(
            AccessMapping.user_id == payload.user_id,
            AccessMapping.dataset_id == payload.dataset_id,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"User '{target_user.full_name}' already has access to '{dataset.name}'.",
        )

    mapping = AccessMapping(
        user_id=target_user.id,
        dataset_id=dataset.id,
        assigned_by_id=admin.id,
        permission="READ_ONLY",
    )
    db.add(mapping)
    db.commit()
    db.refresh(mapping)

    mapping.user = target_user
    mapping.dataset = dataset
    mapping.assigned_by = admin
    return _to_mapping_response(mapping)


@router.delete("/revoke", response_model=MessageResponse)
def revoke_access_by_pair(
    user_id: int = Query(..., gt=0),
    dataset_id: int = Query(..., gt=0),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    mapping = (
        db.query(AccessMapping)
        .filter(
            AccessMapping.user_id == user_id,
            AccessMapping.dataset_id == dataset_id,
        )
        .first()
    )
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Access mapping not found for this user and dataset.",
        )

    db.delete(mapping)
    db.commit()
    return MessageResponse(message="Dataset access revoked successfully.")


@router.delete("/{mapping_id}", response_model=MessageResponse)
def revoke_access_by_id(
    mapping_id: int,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    mapping = db.query(AccessMapping).filter(AccessMapping.id == mapping_id).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Access mapping not found.",
        )

    db.delete(mapping)
    db.commit()
    return MessageResponse(message="Dataset access revoked successfully.")
