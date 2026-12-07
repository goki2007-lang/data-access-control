from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload
from app.database import get_db
from app.dependencies import get_current_user, require_admin
from app.models import AccessMapping, Dataset, User
from app.schemas import (
    AssignedUserSummary,
    DatasetCreateRequest,
    DatasetDetailResponse,
    DatasetResponse,
    DatasetUpdateRequest,
    MessageResponse,
)

router = APIRouter(prefix="/api/datasets", tags=["Datasets"])


def _to_dataset_response(
    dataset: Dataset,
    *,
    permission: str | None = None,
    assigned_at=None,
    assigned_user_count: int | None = None,
) -> DatasetResponse:
    return DatasetResponse(
        id=dataset.id,
        name=dataset.name,
        description=dataset.description,
        category=dataset.category,
        classification=dataset.classification,
        source=dataset.source,
        record_count=dataset.record_count,
        schema_fields=dataset.schema_fields,
        created_by_id=dataset.created_by_id,
        created_by_name=dataset.created_by.full_name if dataset.created_by else None,
        created_at=dataset.created_at,
        updated_at=dataset.updated_at,
        permission=permission,
        assigned_at=assigned_at,
        assigned_user_count=assigned_user_count,
    )


@router.get("", response_model=list[DatasetResponse])
def list_datasets(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == "ADMIN":
        counts_subq = (
            db.query(
                AccessMapping.dataset_id,
                func.count(AccessMapping.id).label("cnt"),
            )
            .group_by(AccessMapping.dataset_id)
            .subquery()
        )
        rows = (
            db.query(Dataset, func.coalesce(counts_subq.c.cnt, 0))
            .options(joinedload(Dataset.created_by))
            .outerjoin(counts_subq, Dataset.id == counts_subq.c.dataset_id)
            .order_by(Dataset.created_at.desc())
            .all()
        )
        return [
            _to_dataset_response(
                ds,
                permission="ADMIN_FULL",
                assigned_user_count=int(cnt),
            )
            for ds, cnt in rows
        ]

    # CRITICAL BUSINESS RULE: USER can view ONLY datasets explicitly assigned to them.
    mappings = (
        db.query(AccessMapping)
        .options(joinedload(AccessMapping.dataset).joinedload(Dataset.created_by))
        .filter(AccessMapping.user_id == current_user.id)
        .order_by(AccessMapping.assigned_at.desc())
        .all()
    )
    return [
        _to_dataset_response(
            mapping.dataset,
            permission=mapping.permission,
            assigned_at=mapping.assigned_at,
        )
        for mapping in mappings
        if mapping.dataset is not None
    ]


@router.get("/{dataset_id}", response_model=DatasetDetailResponse)
def get_dataset_detail(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == "ADMIN":
        dataset = (
            db.query(Dataset)
            .options(
                joinedload(Dataset.created_by),
                joinedload(Dataset.access_mappings).joinedload(AccessMapping.user),
            )
            .filter(Dataset.id == dataset_id)
            .first()
        )
        if not dataset:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Dataset not found.",
            )

        assigned_users = [
            AssignedUserSummary(
                mapping_id=m.id,
                user_id=m.user.id,
                full_name=m.user.full_name,
                email=m.user.email,
                permission=m.permission,
                assigned_at=m.assigned_at,
            )
            for m in dataset.access_mappings
            if m.user is not None
        ]
        base = _to_dataset_response(
            dataset,
            permission="ADMIN_FULL",
            assigned_user_count=len(assigned_users),
        )
        return DatasetDetailResponse(
            **base.model_dump(),
            assigned_users=assigned_users,
        )

    # CRITICAL BUSINESS RULE:
    # Any attempt by a USER to access an unassigned dataset MUST be rejected at the backend (403 Forbidden).
    mapping = (
        db.query(AccessMapping)
        .options(joinedload(AccessMapping.dataset).joinedload(Dataset.created_by))
        .filter(
            AccessMapping.user_id == current_user.id,
            AccessMapping.dataset_id == dataset_id,
        )
        .first()
    )
    if mapping is None or mapping.dataset is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: you are not authorized to access this dataset.",
        )

    base = _to_dataset_response(
        mapping.dataset,
        permission=mapping.permission,
        assigned_at=mapping.assigned_at,
    )
    return DatasetDetailResponse(**base.model_dump(), assigned_users=None)


@router.post("", response_model=DatasetResponse, status_code=status.HTTP_201_CREATED)
def create_dataset(
    payload: DatasetCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    existing = (
        db.query(Dataset)
        .filter(func.lower(Dataset.name) == payload.name.lower())
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A dataset with this name already exists.",
        )

    dataset = Dataset(
        name=payload.name,
        description=payload.description,
        category=payload.category,
        classification=payload.classification,
        source=payload.source,
        record_count=payload.record_count,
        schema_fields=payload.schema_fields,
        created_by_id=admin.id,
    )
    db.add(dataset)
    db.commit()
    db.refresh(dataset)
    dataset.created_by = admin
    return _to_dataset_response(dataset, permission="ADMIN_FULL", assigned_user_count=0)


@router.put("/{dataset_id}", response_model=DatasetResponse)
def update_dataset(
    dataset_id: int,
    payload: DatasetUpdateRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    dataset = (
        db.query(Dataset)
        .options(joinedload(Dataset.created_by))
        .filter(Dataset.id == dataset_id)
        .first()
    )
    if not dataset:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dataset not found.",
        )

    updates = payload.model_dump(exclude_unset=True)
    if "name" in updates and updates["name"] is not None:
        conflict = (
            db.query(Dataset)
            .filter(
                func.lower(Dataset.name) == updates["name"].lower(),
                Dataset.id != dataset_id,
            )
            .first()
        )
        if conflict:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another dataset with this name already exists.",
            )

    for key, value in updates.items():
        if value is not None:
            setattr(dataset, key, value)

    db.commit()
    db.refresh(dataset)

    assigned_count = (
        db.query(func.count(AccessMapping.id))
        .filter(AccessMapping.dataset_id == dataset.id)
        .scalar()
        or 0
    )
    return _to_dataset_response(
        dataset,
        permission="ADMIN_FULL",
        assigned_user_count=int(assigned_count),
    )


@router.delete("/{dataset_id}", response_model=MessageResponse)
def delete_dataset(
    dataset_id: int,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not dataset:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dataset not found.",
        )

    dataset_name = dataset.name
    db.delete(dataset)
    db.commit()
    return MessageResponse(
        message=f"Dataset '{dataset_name}' and its access mappings have been deleted."
    )
