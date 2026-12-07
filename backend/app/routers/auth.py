from fastapi import APIRouter, Depends, HTTPException, status
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError
from app.database import get_db, utcnow
from app.dependencies import get_current_user
from app.schemas import AuthResponse, LoginRequest, RegisterRequest, UserResponse
from app.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _serialize_user(doc: dict) -> UserResponse:
    return UserResponse(
        id=str(doc["_id"]),
        full_name=doc["full_name"],
        email=doc["email"],
        role=doc["role"],
        created_at=doc["created_at"],
    )


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(payload: RegisterRequest, db: Database = Depends(get_db)):
    normalized_email = payload.email.strip().lower()
    existing = db["users"].find_one({"email": normalized_email})
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    user_doc = {
        "full_name": payload.full_name,
        "email": normalized_email,
        "password_hash": hash_password(payload.password),
        "role": payload.role,
        "created_at": utcnow(),
    }
    try:
        res = db["users"].insert_one(user_doc)
    except DuplicateKeyError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    user_doc["_id"] = res.inserted_id
    token = create_access_token(
        user_id=str(user_doc["_id"]),
        email=user_doc["email"],
        role=user_doc["role"],
    )
    return AuthResponse(access_token=token, user=_serialize_user(user_doc))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Database = Depends(get_db)):
    normalized_email = payload.email.strip().lower()
    user = db["users"].find_one({"email": normalized_email})

    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token = create_access_token(
        user_id=str(user["_id"]),
        email=user["email"],
        role=user["role"],
    )
    return AuthResponse(access_token=token, user=_serialize_user(user))


@router.get("/me", response_model=UserResponse)
def get_me(current_user: dict = Depends(get_current_user)):
    return _serialize_user(current_user)
