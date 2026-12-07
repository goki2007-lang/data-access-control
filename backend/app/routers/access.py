from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo import DESCENDING
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError
from app.database import get_db, parse_object_id, utcnow
from app.dependencies import require_admin
from app.schemas import AccessAssignRequest, AccessMappingResponse, MessageResponse

router = APIRouter(prefix="/api/access", tags=["Access Control (Admin)"])


def _to_mapping_response(
    mapping: dict,
    user: dict,
    dataset: dict,
    assigned_by_name: str | None = None,
) -> AccessMappingResponse:
    assigned_by_id = mapping.get("assigned_by_id")
    return AccessMappingResponse(
        id=str(mapping["_id"]),
        user_id=str(user["_id"]),
        user_name=user["full_name"],
        user_email=user["email"],
        dataset_id=str(dataset["_id"]),
        dataset_name=dataset["name"],
        dataset_category=dataset["category"],
        dataset_classification=dataset["classification"],
        permission=mapping.get("permission", "READ_ONLY"),
        assigned_by_id=str(assigned_by_id) if assigned_by_id else None,
        assigned_by_name=assigned_by_name,
        assigned_at=mapping["assigned_at"],
    )


@router.get("", response_model=list[AccessMappingResponse])
def list_access_mappings(
    user_id: Optional[str] = Query(default=None),
    dataset_id: Optional[str] = Query(default=None),
    _admin: dict = Depends(require_admin),
    db: Database = Depends(get_db),
):
    query: dict = {}
    if user_id is not None:
        u_oid = parse_object_id(user_id)
        if u_oid is None:
            return []
        query["user_id"] = u_oid
    if dataset_id is not None:
        d_oid = parse_object_id(dataset_id)
        if d_oid is None:
            return []
        query["dataset_id"] = d_oid

    mappings = list(db["access_mappings"].find(query).sort("assigned_at", DESCENDING))
    if not mappings:
        return []

    user_oids = {m["user_id"] for m in mappings} | {
        m["assigned_by_id"] for m in mappings if m.get("assigned_by_id")
    }
    dataset_oids = {m["dataset_id"] for m in mappings}

    users_by_id = {
        u["_id"]: u for u in db["users"].find({"_id": {"$in": list(user_oids)}})
    }
    datasets_by_id = {
        d["_id"]: d for d in db["datasets"].find({"_id": {"$in": list(dataset_oids)}})
    }

    results: list[AccessMappingResponse] = []
    for m in mappings:
        user = users_by_id.get(m["user_id"])
        dataset = datasets_by_id.get(m["dataset_id"])
        if user is None or dataset is None:
            continue
        admin_doc = users_by_id.get(m.get("assigned_by_id"))
        results.append(
            _to_mapping_response(
                m,
                user=user,
                dataset=dataset,
                assigned_by_name=admin_doc["full_name"] if admin_doc else None,
            )
        )
    return results


@router.post(
    "/assign",
    response_model=AccessMappingResponse,
    status_code=status.HTTP_201_CREATED,
)
def assign_dataset_access(
    payload: AccessAssignRequest,
    admin: dict = Depends(require_admin),
    db: Database = Depends(get_db),
):
    user_oid = parse_object_id(payload.user_id)
    dataset_oid = parse_object_id(payload.dataset_id)

    target_user = db["users"].find_one({"_id": user_oid}) if user_oid else None
    if not target_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target user not found.",
        )
    if target_user["role"] != "USER":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Access mappings can only be assigned to accounts with the USER role (ADMIN accounts already manage all datasets).",
        )

    dataset = db["datasets"].find_one({"_id": dataset_oid}) if dataset_oid else None
    if not dataset:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target dataset not found.",
        )

    existing = db["access_mappings"].find_one(
        {"user_id": user_oid, "dataset_id": dataset_oid}
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"User '{target_user['full_name']}' already has access to '{dataset['name']}'.",
        )

    doc = {
        "user_id": user_oid,
        "dataset_id": dataset_oid,
        "assigned_by_id": admin["_id"],
        "permission": "READ_ONLY",
        "assigned_at": utcnow(),
    }
    try:
        res = db["access_mappings"].insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"User '{target_user['full_name']}' already has access to '{dataset['name']}'.",
        )

    doc["_id"] = res.inserted_id
    return _to_mapping_response(
        doc,
        user=target_user,
        dataset=dataset,
        assigned_by_name=admin["full_name"],
    )


@router.delete("/revoke", response_model=MessageResponse)
def revoke_access_by_pair(
    user_id: str = Query(..., min_length=1),
    dataset_id: str = Query(..., min_length=1),
    _admin: dict = Depends(require_admin),
    db: Database = Depends(get_db),
):
    user_oid = parse_object_id(user_id)
    dataset_oid = parse_object_id(dataset_id)
    if user_oid is None or dataset_oid is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Access mapping not found for this user and dataset.",
        )

    res = db["access_mappings"].delete_one(
        {"user_id": user_oid, "dataset_id": dataset_oid}
    )
    if res.deleted_count == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Access mapping not found for this user and dataset.",
        )
    return MessageResponse(message="Dataset access revoked successfully.")


@router.delete("/{mapping_id}", response_model=MessageResponse)
def revoke_access_by_id(
    mapping_id: str,
    _admin: dict = Depends(require_admin),
    db: Database = Depends(get_db),
):
    mapping_oid = parse_object_id(mapping_id)
    if mapping_oid is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Access mapping not found.",
        )

    res = db["access_mappings"].delete_one({"_id": mapping_oid})
    if res.deleted_count == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Access mapping not found.",
        )
    return MessageResponse(message="Dataset access revoked successfully.")
