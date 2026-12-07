from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, status
from pymongo import DESCENDING
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError
from app.database import get_db, parse_object_id, utcnow
from app.dependencies import get_current_user, require_admin
from app.schemas import (
    AssignedUserSummary,
    DatasetCreateRequest,
    DatasetDetailResponse,
    DatasetResponse,
    DatasetUpdateRequest,
    MessageResponse,
)

router = APIRouter(prefix="/api/datasets", tags=["Datasets"])


def _fetch_user_names(db: Database, user_oids: set[ObjectId]) -> dict[ObjectId, str]:
    if not user_oids:
        return {}
    cursor = db["users"].find({"_id": {"$in": list(user_oids)}}, {"full_name": 1})
    return {doc["_id"]: doc["full_name"] for doc in cursor}


def _to_dataset_response(
    doc: dict,
    *,
    creator_name: str | None = None,
    permission: str | None = None,
    assigned_at=None,
    assigned_user_count: int | None = None,
) -> DatasetResponse:
    created_by_id = doc.get("created_by_id")
    return DatasetResponse(
        id=str(doc["_id"]),
        name=doc["name"],
        description=doc["description"],
        category=doc["category"],
        classification=doc["classification"],
        source=doc.get("source", ""),
        record_count=int(doc.get("record_count", 0)),
        schema_fields=doc.get("schema_fields", ""),
        created_by_id=str(created_by_id) if created_by_id else None,
        created_by_name=creator_name,
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
        permission=permission,
        assigned_at=assigned_at,
        assigned_user_count=assigned_user_count,
    )


@router.get("", response_model=list[DatasetResponse])
def list_datasets(
    current_user: dict = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    if current_user["role"] == "ADMIN":
        datasets = list(db["datasets"].find().sort("created_at", DESCENDING))
        counts_pipeline = [{"$group": {"_id": "$dataset_id", "count": {"$sum": 1}}}]
        counts_map = {
            row["_id"]: int(row["count"])
            for row in db["access_mappings"].aggregate(counts_pipeline)
        }
        creator_oids = {d["created_by_id"] for d in datasets if d.get("created_by_id")}
        creator_names = _fetch_user_names(db, creator_oids)

        return [
            _to_dataset_response(
                ds,
                creator_name=creator_names.get(ds.get("created_by_id")),
                permission="ADMIN_FULL",
                assigned_user_count=counts_map.get(ds["_id"], 0),
            )
            for ds in datasets
        ]

    # CRITICAL BUSINESS RULE: USER can view ONLY datasets explicitly assigned to them.
    mappings = list(
        db["access_mappings"]
        .find({"user_id": current_user["_id"]})
        .sort("assigned_at", DESCENDING)
    )
    if not mappings:
        return []

    dataset_oids = [m["dataset_id"] for m in mappings]
    datasets_by_id = {
        ds["_id"]: ds
        for ds in db["datasets"].find({"_id": {"$in": dataset_oids}})
    }
    creator_oids = {
        ds["created_by_id"]
        for ds in datasets_by_id.values()
        if ds.get("created_by_id")
    }
    creator_names = _fetch_user_names(db, creator_oids)

    results: list[DatasetResponse] = []
    for mapping in mappings:
        ds = datasets_by_id.get(mapping["dataset_id"])
        if ds is not None:
            results.append(
                _to_dataset_response(
                    ds,
                    creator_name=creator_names.get(ds.get("created_by_id")),
                    permission=mapping.get("permission", "READ_ONLY"),
                    assigned_at=mapping["assigned_at"],
                )
            )
    return results


@router.get("/{dataset_id}", response_model=DatasetDetailResponse)
def get_dataset_detail(
    dataset_id: str,
    current_user: dict = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    dataset_oid = parse_object_id(dataset_id)

    if current_user["role"] == "ADMIN":
        if dataset_oid is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Dataset not found.",
            )
        ds = db["datasets"].find_one({"_id": dataset_oid})
        if not ds:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Dataset not found.",
            )

        mappings = list(
            db["access_mappings"]
            .find({"dataset_id": dataset_oid})
            .sort("assigned_at", DESCENDING)
        )
        user_oids = [m["user_id"] for m in mappings]
        users_by_id = {
            u["_id"]: u for u in db["users"].find({"_id": {"$in": user_oids}})
        }

        assigned_users = [
            AssignedUserSummary(
                mapping_id=str(m["_id"]),
                user_id=str(u["_id"]),
                full_name=u["full_name"],
                email=u["email"],
                permission=m.get("permission", "READ_ONLY"),
                assigned_at=m["assigned_at"],
            )
            for m in mappings
            if (u := users_by_id.get(m["user_id"])) is not None
        ]

        creator_name = None
        if ds.get("created_by_id"):
            creator = db["users"].find_one(
                {"_id": ds["created_by_id"]}, {"full_name": 1}
            )
            creator_name = creator["full_name"] if creator else None

        base = _to_dataset_response(
            ds,
            creator_name=creator_name,
            permission="ADMIN_FULL",
            assigned_user_count=len(assigned_users),
        )
        return DatasetDetailResponse(
            **base.model_dump(),
            assigned_users=assigned_users,
        )

    # CRITICAL BUSINESS RULE:
    # Any attempt by a USER to access an unassigned dataset MUST be rejected at the backend (403 Forbidden).
    if dataset_oid is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: you are not authorized to access this dataset.",
        )

    mapping = db["access_mappings"].find_one(
        {
            "user_id": current_user["_id"],
            "dataset_id": dataset_oid,
        }
    )
    if mapping is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: you are not authorized to access this dataset.",
        )

    ds = db["datasets"].find_one({"_id": dataset_oid})
    if ds is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: you are not authorized to access this dataset.",
        )

    creator_name = None
    if ds.get("created_by_id"):
        creator = db["users"].find_one({"_id": ds["created_by_id"]}, {"full_name": 1})
        creator_name = creator["full_name"] if creator else None

    base = _to_dataset_response(
        ds,
        creator_name=creator_name,
        permission=mapping.get("permission", "READ_ONLY"),
        assigned_at=mapping["assigned_at"],
    )
    return DatasetDetailResponse(**base.model_dump(), assigned_users=None)


@router.post("", response_model=DatasetResponse, status_code=status.HTTP_201_CREATED)
def create_dataset(
    payload: DatasetCreateRequest,
    admin: dict = Depends(require_admin),
    db: Database = Depends(get_db),
):
    now = utcnow()
    name_lower = payload.name.lower()
    if db["datasets"].find_one({"name_lower": name_lower}):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A dataset with this name already exists.",
        )

    doc = {
        "name": payload.name,
        "name_lower": name_lower,
        "description": payload.description,
        "category": payload.category,
        "classification": payload.classification,
        "source": payload.source,
        "record_count": payload.record_count,
        "schema_fields": payload.schema_fields,
        "created_by_id": admin["_id"],
        "created_at": now,
        "updated_at": now,
    }
    try:
        res = db["datasets"].insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A dataset with this name already exists.",
        )

    doc["_id"] = res.inserted_id
    return _to_dataset_response(
        doc,
        creator_name=admin["full_name"],
        permission="ADMIN_FULL",
        assigned_user_count=0,
    )


@router.put("/{dataset_id}", response_model=DatasetResponse)
def update_dataset(
    dataset_id: str,
    payload: DatasetUpdateRequest,
    _admin: dict = Depends(require_admin),
    db: Database = Depends(get_db),
):
    dataset_oid = parse_object_id(dataset_id)
    if dataset_oid is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dataset not found.",
        )

    existing = db["datasets"].find_one({"_id": dataset_oid})
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dataset not found.",
        )

    updates = {
        k: v for k, v in payload.model_dump(exclude_unset=True).items() if v is not None
    }
    if "name" in updates:
        new_lower = updates["name"].lower()
        conflict = db["datasets"].find_one(
            {"name_lower": new_lower, "_id": {"$ne": dataset_oid}}
        )
        if conflict:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another dataset with this name already exists.",
            )
        updates["name_lower"] = new_lower

    updates["updated_at"] = utcnow()
    db["datasets"].update_one({"_id": dataset_oid}, {"$set": updates})
    updated = db["datasets"].find_one({"_id": dataset_oid})

    creator_name = None
    if updated.get("created_by_id"):
        creator = db["users"].find_one(
            {"_id": updated["created_by_id"]}, {"full_name": 1}
        )
        creator_name = creator["full_name"] if creator else None

    assigned_count = db["access_mappings"].count_documents({"dataset_id": dataset_oid})
    return _to_dataset_response(
        updated,
        creator_name=creator_name,
        permission="ADMIN_FULL",
        assigned_user_count=int(assigned_count),
    )


@router.delete("/{dataset_id}", response_model=MessageResponse)
def delete_dataset(
    dataset_id: str,
    _admin: dict = Depends(require_admin),
    db: Database = Depends(get_db),
):
    dataset_oid = parse_object_id(dataset_id)
    if dataset_oid is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dataset not found.",
        )

    ds = db["datasets"].find_one({"_id": dataset_oid})
    if not ds:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dataset not found.",
        )

    dataset_name = ds["name"]
    # Cascade delete all access mappings referencing this dataset
    db["access_mappings"].delete_many({"dataset_id": dataset_oid})
    db["datasets"].delete_one({"_id": dataset_oid})

    return MessageResponse(
        message=f"Dataset '{dataset_name}' and its access mappings have been deleted."
    )
