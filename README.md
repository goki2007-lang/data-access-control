# Data Access Control Management System (FSD-25)

## 1. Project Overview

The **Data Access Control Management System (DACMS)** is a full-stack web application that enables administrators to register and manage organizational datasets, grant or revoke dataset access permissions for users, and strictly enforce authorization at both the backend API and frontend view layers.

### Core Security Guarantee (Critical Business Rule)
- **Users can view and access ONLY datasets explicitly assigned to them in the database.**
- Every protected backend endpoint requires a valid **JWT Bearer token** and validates the authenticated user's role against live database state.
- Any attempt by a `USER` to access an unassigned dataset (e.g., `GET /api/datasets/{unassigned_id}`) or invoke any administrative endpoint is strictly rejected by the backend with **HTTP 403 Forbidden**.
- No in-memory or hardcoded data stores are used; all users, datasets, and access mappings persist in a relational SQL database.

---

## 2. Tech Stack Used

| Layer | Technology |
|---|---|
| **Backend Framework** | Python 3.13, FastAPI, Uvicorn |
| **ORM & Database** | SQLAlchemy 2.x, SQLite (local persistence) / PostgreSQL (production via `DATABASE_URL`) |
| **Authentication & Security** | PyJWT (HS256 JWT tokens), `bcrypt` password hashing, `python-dotenv` environment configuration |
| **Frontend** | HTML5, Modern Vanilla ES Modules (JavaScript), Custom Enterprise CSS3 |
| **Testing** | Pytest, FastAPI `TestClient` (`httpx`) |

---

## 3. User Roles and Permissions

| Capability | `USER` | `ADMIN` |
|---|:---:|:---:|
| Register & Log In | Yes | Yes |
| View Own Profile (`GET /api/auth/me`) | Yes | Yes |
| List Assigned Datasets Only (`GET /api/datasets`) | Yes (Assigned only) | Yes (All datasets) |
| View Dataset Details (`GET /api/datasets/{id}`) | Read-only (Assigned only; **403** if unassigned) | Full details + assigned users |
| Create, Update, Delete Datasets | **No (403 Forbidden)** | Yes |
| Assign or Revoke Dataset Access | **No (403 Forbidden)** | Yes |
| View All Access Mappings (`GET /api/access`) | **No (403 Forbidden)** | Yes |
| View Registered Users (`GET /api/users`) | **No (403 Forbidden)** | Yes |

---

## 4. API Endpoints

All endpoints except `/api/health`, `/api/auth/register`, and `/api/auth/login` require an `Authorization: Bearer <JWT>` header.

### Authentication
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Register a new `USER` or `ADMIN` account and return a JWT |
| `POST` | `/api/auth/login` | Public | Authenticate credentials and return a JWT |
| `GET` | `/api/auth/me` | Authenticated | Return the currently logged-in user from the database |

### Datasets
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/datasets` | Authenticated | `ADMIN`: all datasets; `USER`: assigned datasets only |
| `GET` | `/api/datasets/{dataset_id}` | Authenticated | `ADMIN`: full details; `USER`: read-only details if assigned, **403 Forbidden** otherwise |
| `POST` | `/api/datasets` | `ADMIN` only | Create a new dataset with metadata |
| `PUT` | `/api/datasets/{dataset_id}` | `ADMIN` only | Update dataset metadata |
| `DELETE` | `/api/datasets/{dataset_id}` | `ADMIN` only | Delete dataset and cascade-remove its access mappings |

### Access Mappings & Users
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/access` | `ADMIN` only | View all access mappings (supports `?user_id=` and `?dataset_id=` filters) |
| `POST` | `/api/access/assign` | `ADMIN` only | Grant a `USER` read-only access to a dataset |
| `DELETE` | `/api/access/{mapping_id}` | `ADMIN` only | Revoke an access mapping by mapping ID |
| `DELETE` | `/api/access/revoke?user_id=&dataset_id=` | `ADMIN` only | Revoke an access mapping by user and dataset pair |
| `GET` | `/api/users` | `ADMIN` only | List all registered accounts and their assigned dataset counts |
| `GET` | `/api/health` | Public | Service health check |

Interactive OpenAPI documentation is available at `http://127.0.0.1:8000/docs` when running locally.

---

## 5. Database Schema

The application persists data across three normalized SQL tables with enforced foreign keys and cascade deletes:

### `users`
| Column | Type | Constraints |
|---|---|---|
| `id` | Integer | Primary Key |
| `full_name` | String(120) | Not Null |
| `email` | String(255) | Unique, Indexed, Not Null |
| `password_hash` | String(255) | Not Null (bcrypt hash) |
| `role` | String(20) | Not Null (`USER` or `ADMIN`) |
| `created_at` | DateTime (UTC) | Not Null |

### `datasets`
| Column | Type | Constraints |
|---|---|---|
| `id` | Integer | Primary Key |
| `name` | String(180) | Unique, Indexed, Not Null |
| `description` | Text | Not Null |
| `category` | String(80) | Not Null |
| `classification` | String(40) | Not Null (`Public`, `Internal`, `Confidential`, `Restricted`) |
| `source` | String(180) | Not Null, default `""` |
| `record_count` | Integer | Not Null, default `0` |
| `schema_fields` | Text | Not Null, default `""` |
| `created_by_id` | Integer | Foreign Key -> `users.id` (`ON DELETE SET NULL`) |
| `created_at` | DateTime (UTC) | Not Null |
| `updated_at` | DateTime (UTC) | Not Null |

### `access_mappings`
| Column | Type | Constraints |
|---|---|---|
| `id` | Integer | Primary Key |
| `user_id` | Integer | Foreign Key -> `users.id` (`ON DELETE CASCADE`), Indexed |
| `dataset_id` | Integer | Foreign Key -> `datasets.id` (`ON DELETE CASCADE`), Indexed |
| `assigned_by_id` | Integer | Foreign Key -> `users.id` (`ON DELETE SET NULL`) |
| `permission` | String(20) | Not Null, default `READ_ONLY` |
| `assigned_at` | DateTime (UTC) | Not Null |
| *(Constraint)* | Unique | `uq_user_dataset_access (user_id, dataset_id)` |

---

## 6. Steps to Run the Project Locally

### Prerequisites
- Python 3.10+ (tested on Python 3.13)

### Step 1: Configure & Start the Backend
```bash
cd backend
python -m venv .venv

# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
# Edit .env and set a strong JWT_SECRET_KEY (at least 16 characters)

python run.py
```
The backend API starts on **http://127.0.0.1:8000** (Swagger docs at **http://127.0.0.1:8000/docs**).

### Step 2: Start the Frontend
In a second terminal:
```bash
cd frontend
python server.py
```
Open **http://localhost:5000** in your browser.

### Step 3: Run Automated Backend RBAC Tests
```bash
cd backend
.\.venv\Scripts\pytest.exe -v
```

---

## 7. Live Deployment Links

> Update these links after deploying the backend (e.g., Render / Railway with PostgreSQL) and static frontend (e.g., Vercel / Netlify).

- **Live Frontend URL:** `<ADD_YOUR_DEPLOYED_FRONTEND_URL>` (e.g. `https://dacms-app.vercel.app`)
- **Live Backend API URL:** `<ADD_YOUR_DEPLOYED_BACKEND_URL>` (e.g. `https://dacms-backend.onrender.com`)
- **Live API Docs:** `<ADD_YOUR_DEPLOYED_BACKEND_URL>/docs`

### Deployment Quick Notes
1. **Backend (Render / Railway):** Point to the `backend/` root directory (or use the included `render.yaml`), attach a PostgreSQL database, set `DATABASE_URL`, `JWT_SECRET_KEY`, and `CORS_ORIGINS` (your deployed frontend URL).
2. **Frontend (Vercel / Netlify):** Deploy the `frontend/` directory as a static site and update `API_BASE_URL` in `frontend/config.js` to your live backend URL.
