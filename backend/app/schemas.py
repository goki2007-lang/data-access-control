from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


RoleType = Literal["USER", "ADMIN"]
ClassificationType = Literal["Public", "Internal", "Confidential", "Restricted"]


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    role: RoleType = "USER"

    @field_validator("full_name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    role: RoleType
    created_at: datetime


class UserWithStatsResponse(UserResponse):
    assigned_dataset_count: int = 0


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class DatasetCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=180)
    description: str = Field(..., min_length=5, max_length=2000)
    category: str = Field(..., min_length=2, max_length=80)
    classification: ClassificationType = "Internal"
    source: str = Field(default="", max_length=180)
    record_count: int = Field(default=0, ge=0)
    schema_fields: str = Field(default="", max_length=1000)

    @field_validator("name", "description", "category", "source", "schema_fields")
    @classmethod
    def strip_text(cls, v: str) -> str:
        return v.strip()


class DatasetUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=180)
    description: Optional[str] = Field(default=None, min_length=5, max_length=2000)
    category: Optional[str] = Field(default=None, min_length=2, max_length=80)
    classification: Optional[ClassificationType] = None
    source: Optional[str] = Field(default=None, max_length=180)
    record_count: Optional[int] = Field(default=None, ge=0)
    schema_fields: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("name", "description", "category", "source", "schema_fields")
    @classmethod
    def strip_optional_text(cls, v: Optional[str]) -> Optional[str]:
        return v.strip() if v is not None else None


class DatasetResponse(BaseModel):
    id: int
    name: str
    description: str
    category: str
    classification: str
    source: str
    record_count: int
    schema_fields: str
    created_by_id: Optional[int] = None
    created_by_name: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    permission: Optional[str] = None
    assigned_at: Optional[datetime] = None
    assigned_user_count: Optional[int] = None


class AssignedUserSummary(BaseModel):
    mapping_id: int
    user_id: int
    full_name: str
    email: str
    permission: str
    assigned_at: datetime


class DatasetDetailResponse(DatasetResponse):
    assigned_users: Optional[list[AssignedUserSummary]] = None


class AccessAssignRequest(BaseModel):
    user_id: int = Field(..., gt=0)
    dataset_id: int = Field(..., gt=0)


class AccessMappingResponse(BaseModel):
    id: int
    user_id: int
    user_name: str
    user_email: str
    dataset_id: int
    dataset_name: str
    dataset_category: str
    dataset_classification: str
    permission: str
    assigned_by_id: Optional[int] = None
    assigned_by_name: Optional[str] = None
    assigned_at: datetime


class MessageResponse(BaseModel):
    message: str
