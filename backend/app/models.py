from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="USER")  # "USER" or "ADMIN"
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    created_datasets = relationship(
        "Dataset",
        back_populates="created_by",
        foreign_keys="Dataset.created_by_id",
    )
    access_mappings = relationship(
        "AccessMapping",
        back_populates="user",
        foreign_keys="AccessMapping.user_id",
        cascade="all, delete-orphan",
    )


class Dataset(Base):
    __tablename__ = "datasets"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(180), unique=True, index=True, nullable=False)
    description = Column(Text, nullable=False)
    category = Column(String(80), nullable=False)
    classification = Column(String(40), nullable=False, default="Internal")
    source = Column(String(180), nullable=False, default="")
    record_count = Column(Integer, nullable=False, default=0)
    schema_fields = Column(Text, nullable=False, default="")
    created_by_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    created_by = relationship(
        "User",
        back_populates="created_datasets",
        foreign_keys=[created_by_id],
    )
    access_mappings = relationship(
        "AccessMapping",
        back_populates="dataset",
        cascade="all, delete-orphan",
    )


class AccessMapping(Base):
    __tablename__ = "access_mappings"
    __table_args__ = (
        UniqueConstraint("user_id", "dataset_id", name="uq_user_dataset_access"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    dataset_id = Column(
        Integer,
        ForeignKey("datasets.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    assigned_by_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    permission = Column(String(20), nullable=False, default="READ_ONLY")
    assigned_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship(
        "User",
        back_populates="access_mappings",
        foreign_keys=[user_id],
    )
    dataset = relationship("Dataset", back_populates="access_mappings")
    assigned_by = relationship("User", foreign_keys=[assigned_by_id])
