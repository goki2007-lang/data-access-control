import os
import tempfile
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

# Ensure JWT secret is configured before importing app modules
os.environ.setdefault("JWT_SECRET_KEY", "test_secret_key_for_rbac_verification_12345")

from app.database import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def client():
    fd, db_path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    test_db_url = f"sqlite:///{db_path}"
    test_engine = create_engine(test_db_url, connect_args={"check_same_thread": False})

    @event.listens_for(test_engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()
    test_engine.dispose()
    if os.path.exists(db_path):
        os.remove(db_path)


def register_user(client: TestClient, full_name: str, email: str, password: str, role: str):
    resp = client.post(
        "/api/auth/register",
        json={
            "full_name": full_name,
            "email": email,
            "password": password,
            "role": role,
        },
    )
    return resp


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_unauthenticated_requests_rejected(client: TestClient):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/datasets").status_code == 401
    assert client.get("/api/datasets/1").status_code == 401
    assert client.post("/api/datasets", json={}).status_code == 401
    assert client.get("/api/users").status_code == 401
    assert client.get("/api/access").status_code == 401
    assert client.post("/api/access/assign", json={"user_id": 1, "dataset_id": 1}).status_code == 401
    assert client.get("/api/datasets", headers=auth_headers("invalid.jwt.token")).status_code == 401


def test_auth_register_login_and_duplicate_checks(client: TestClient):
    r1 = register_user(client, "Alice Admin", "admin@example.com", "AdminPass123", "ADMIN")
    assert r1.status_code == 201
    data = r1.json()
    assert data["user"]["role"] == "ADMIN"
    assert data["access_token"]

    # Duplicate email rejected
    r_dup = register_user(client, "Other", "admin@example.com", "AdminPass123", "USER")
    assert r_dup.status_code == 409

    # Wrong password rejected
    r_bad = client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": "WrongPassword"},
    )
    assert r_bad.status_code == 401

    # Correct login succeeds and /me reflects DB user
    r_ok = client.post(
        "/api/auth/login",
        json={"email": "ADMIN@EXAMPLE.COM", "password": "AdminPass123"},
    )
    assert r_ok.status_code == 200
    me = client.get("/api/auth/me", headers=auth_headers(r_ok.json()["access_token"]))
    assert me.status_code == 200
    assert me.json()["email"] == "admin@example.com"
    assert me.json()["role"] == "ADMIN"


def test_critical_rbac_and_dataset_isolation(client: TestClient):
    admin = register_user(client, "Super Admin", "root@dacms.dev", "Secret123", "ADMIN").json()
    user1 = register_user(client, "Bob Analyst", "bob@dacms.dev", "Secret123", "USER").json()
    user2 = register_user(client, "Cara Viewer", "cara@dacms.dev", "Secret123", "USER").json()

    admin_hdr = auth_headers(admin["access_token"])
    user1_hdr = auth_headers(user1["access_token"])
    user2_hdr = auth_headers(user2["access_token"])

    # Admin creates two datasets
    ds_a = client.post(
        "/api/datasets",
        headers=admin_hdr,
        json={
            "name": "Q4 Financial Ledger",
            "description": "Quarterly revenue and cost ledger for FY26.",
            "category": "Finance",
            "classification": "Confidential",
            "source": "SAP ERP",
            "record_count": 48200,
            "schema_fields": "txn_id, dept, amount_usd, fiscal_quarter",
        },
    )
    assert ds_a.status_code == 201
    ds_a_id = ds_a.json()["id"]

    ds_b = client.post(
        "/api/datasets",
        headers=admin_hdr,
        json={
            "name": "HR Payroll Records",
            "description": "Employee compensation and tax withholding dataset.",
            "category": "HR",
            "classification": "Restricted",
            "source": "Workday",
            "record_count": 1240,
            "schema_fields": "emp_id, salary_band, region, hire_date",
        },
    )
    assert ds_b.status_code == 201
    ds_b_id = ds_b.json()["id"]

    # USER cannot perform admin operations (all must return 403)
    assert client.post(
        "/api/datasets",
        headers=user1_hdr,
        json={
            "name": "Unauthorized Dataset",
            "description": "Should fail",
            "category": "Ops",
        },
    ).status_code == 403
    assert client.put(f"/api/datasets/{ds_a_id}", headers=user1_hdr, json={"category": "Hacked"}).status_code == 403
    assert client.delete(f"/api/datasets/{ds_a_id}", headers=user1_hdr).status_code == 403
    assert client.get("/api/users", headers=user1_hdr).status_code == 403
    assert client.get("/api/access", headers=user1_hdr).status_code == 403
    assert client.post(
        "/api/access/assign",
        headers=user1_hdr,
        json={"user_id": user1["user"]["id"], "dataset_id": ds_a_id},
    ).status_code == 403

    # CRITICAL RULE: Before assignment, USER sees NO datasets and direct access returns 403
    assert client.get("/api/datasets", headers=user1_hdr).json() == []
    assert client.get(f"/api/datasets/{ds_a_id}", headers=user1_hdr).status_code == 403
    assert client.get(f"/api/datasets/{ds_b_id}", headers=user1_hdr).status_code == 403

    # Admin assigns ONLY Dataset A to User 1
    assign_resp = client.post(
        "/api/access/assign",
        headers=admin_hdr,
        json={"user_id": user1["user"]["id"], "dataset_id": ds_a_id},
    )
    assert assign_resp.status_code == 201
    mapping_id = assign_resp.json()["id"]

    # Duplicate assignment rejected
    dup_assign = client.post(
        "/api/access/assign",
        headers=admin_hdr,
        json={"user_id": user1["user"]["id"], "dataset_id": ds_a_id},
    )
    assert dup_assign.status_code == 409

    # User 1 can now list and read ONLY Dataset A
    user1_list = client.get("/api/datasets", headers=user1_hdr).json()
    assert len(user1_list) == 1
    assert user1_list[0]["id"] == ds_a_id
    assert user1_list[0]["permission"] == "READ_ONLY"

    user1_detail_a = client.get(f"/api/datasets/{ds_a_id}", headers=user1_hdr)
    assert user1_detail_a.status_code == 200
    assert user1_detail_a.json()["name"] == "Q4 Financial Ledger"
    assert user1_detail_a.json()["permission"] == "READ_ONLY"

    # CRITICAL RULE: User 1 still CANNOT access Dataset B -> 403 Forbidden
    assert client.get(f"/api/datasets/{ds_b_id}", headers=user1_hdr).status_code == 403

    # CRITICAL RULE: User 2 CANNOT access Dataset A or B -> 403 Forbidden
    assert client.get("/api/datasets", headers=user2_hdr).json() == []
    assert client.get(f"/api/datasets/{ds_a_id}", headers=user2_hdr).status_code == 403

    # Admin can view all access mappings
    all_mappings = client.get("/api/access", headers=admin_hdr).json()
    assert len(all_mappings) == 1
    assert all_mappings[0]["user_email"] == "bob@dacms.dev"
    assert all_mappings[0]["dataset_name"] == "Q4 Financial Ledger"

    # Admin revokes User 1's access to Dataset A
    revoke_resp = client.delete(f"/api/access/{mapping_id}", headers=admin_hdr)
    assert revoke_resp.status_code == 200

    # Immediately after revocation, User 1 loses access (403 on detail, empty list)
    assert client.get("/api/datasets", headers=user1_hdr).json() == []
    assert client.get(f"/api/datasets/{ds_a_id}", headers=user1_hdr).status_code == 403

    # Admin updates Dataset B and deletes Dataset A (cascades mappings)
    upd = client.put(
        f"/api/datasets/{ds_b_id}",
        headers=admin_hdr,
        json={"record_count": 1500},
    )
    assert upd.status_code == 200
    assert upd.json()["record_count"] == 1500

    # Assign Dataset A to User 2, then delete Dataset A -> mapping must cascade delete
    client.post(
        "/api/access/assign",
        headers=admin_hdr,
        json={"user_id": user2["user"]["id"], "dataset_id": ds_a_id},
    )
    assert len(client.get("/api/access", headers=admin_hdr).json()) == 1
    assert client.delete(f"/api/datasets/{ds_a_id}", headers=admin_hdr).status_code == 200
    assert client.get("/api/access", headers=admin_hdr).json() == []
