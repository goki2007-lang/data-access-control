# Data Access Control Management System (FSD-25)

## 1. Project Overview

The **Data Access Control Management System (DACMS)** is a full-stack web application that enables administrators to register and manage organizational datasets, grant or revoke dataset access permissions for users, and strictly enforce authorization at both the backend API and frontend view layers.

### Core Security Guarantee (Critical Business Rule)
- **Users can view and access ONLY datasets explicitly assigned to them in MongoDB.**
- Every protected backend endpoint requires a valid **JWT Bearer token** and validates the authenticated user's role against live MongoDB records.
- Any attempt by a `USER` to access an unassigned dataset (e.g., `GET /api/datasets/{unassigned_id}`) or invoke any administrative endpoint is strictly rejected by the backend with **HTTP 403 Forbidden**.
- No in-memory or hardcoded data stores are used; all users, datasets, and access mappings persist in **MongoDB**.

---

## 2. Tech Stack Used

| Layer | Technology |
|---|---|
| **Backend Framework** | Python 3.13, FastAPI, Uvicorn |
| **Database & Driver** | MongoDB (local MongoDB Server / MongoDB Atlas), PyMongo 4.x |
| **Authentication & Security** | PyJWT (HS256 JWT tokens), `bcrypt` password hashing, `python-dotenv` environment configuration |
| **Frontend** | HTML5, Modern Vanilla ES Modules (JavaScript), Custom Enterprise CSS3 |
| **Testing** | Pytest, FastAPI `TestClient` (`httpx`) against live MongoDB |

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
| `GET` | `/api/auth/me` | Authenticated | Return the currently logged-in user from MongoDB |

### Datasets
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/datasets` | Authenticated | `ADMIN`: all datasets; `USER`: assigned datasets only |
| `GET` | `/api/datasets/{dataset_id}` | Authenticated | `ADMIN`: full details; `USER`: read-only details if assigned, **403 Forbidden** otherwise |
| `POST` | `/api/datasets` | `ADMIN` only | Create a new dataset document with metadata |
| `PUT` | `/api/datasets/{dataset_id}` | `ADMIN` only | Update dataset metadata |
| `DELETE` | `/api/datasets/{dataset_id}` | `ADMIN` only | Delete dataset and cascade-remove its access mappings |

### Access Mappings & Users
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/access` | `ADMIN` only | View all access mappings (supports `?user_id=` and `?dataset_id=` filters) |
| `POST` | `/api/access/assign` | `ADMIN` only | Grant a `USER` read-only access to a dataset |
| `DELETE` | `/api/access/{mapping_id}` | `ADMIN` only | Revoke an access mapping by mapping ObjectId |
| `DELETE` | `/api/access/revoke?user_id=&dataset_id=` | `ADMIN` only | Revoke an access mapping by user and dataset ObjectId pair |
| `GET` | `/api/users` | `ADMIN` only | List all registered accounts and their assigned dataset counts |
| `GET` | `/api/health` | Public | Service & MongoDB connectivity health check |

Interactive OpenAPI documentation is available at `http://127.0.0.1:8000/docs` when running locally.

---

## 5. Database Collections (MongoDB)

Database name: `dacms_db` (configurable via `MONGODB_DB_NAME` in `.env`).

### `users` collection
| Field | Type | Indexes / Constraints |
|---|---|---|
| `_id` | `ObjectId` | Primary Key |
| `full_name` | `String` | Required |
| `email` | `String` | Unique index (`uq_users_email`), lowercase |
| `password_hash` | `String` | Required (bcrypt hash) |
| `role` | `String` | Required (`USER` or `ADMIN`) |
| `created_at` | `ISODate` (UTC) | Required |

### `datasets` collection
| Field | Type | Indexes / Constraints |
|---|---|---|
| `_id` | `ObjectId` | Primary Key |
| `name` | `String` | Required |
| `name_lower` | `String` | Unique index (`uq_datasets_name_lower`) |
| `description` | `String` | Required |
| `category` | `String` | Required |
| `classification` | `String` | `Public` / `Internal` / `Confidential` / `Restricted` |
| `source` | `String` | Default `""` |
| `record_count` | `Int32` | Default `0` |
| `schema_fields` | `String` | Comma-separated field names |
| `created_by_id` | `ObjectId` | References `users._id` |
| `created_at` | `ISODate` (UTC) | Required |
| `updated_at` | `ISODate` (UTC) | Required |

### `access_mappings` collection
| Field | Type | Indexes / Constraints |
|---|---|---|
| `_id` | `ObjectId` | Primary Key |
| `user_id` | `ObjectId` | Indexed, references `users._id` |
| `dataset_id` | `ObjectId` | Indexed, references `datasets._id` |
| `assigned_by_id` | `ObjectId` | References `users._id` (admin) |
| `permission` | `String` | Default `"READ_ONLY"` |
| `assigned_at` | `ISODate` (UTC) | Required |
| *(Compound Index)* | Unique | `uq_user_dataset_access (user_id, dataset_id)` |

---

## 6. Steps to Run the Project Locally

### Prerequisites
- Python 3.10+ (tested on Python 3.13)
- MongoDB Server running locally on `mongodb://127.0.0.1:27017` (or a MongoDB Atlas connection URI)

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
# Edit .env and set MONGODB_URI, MONGODB_DB_NAME, and JWT_SECRET_KEY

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

### Step 3: Run Automated Backend RBAC Tests (MongoDB)
```bash
cd backend
.\.venv\Scripts\pytest.exe -v
```

---

## 7. Live Deployment Links

> Update these links after deploying the backend (e.g., Render / Railway connected to MongoDB Atlas) and static frontend (e.g., Vercel / Netlify).

- **Live Frontend URL:** `<ADD_YOUR_DEPLOYED_FRONTEND_URL>` (e.g. `https://dacms-app.vercel.app`)
- **Live Backend API URL:** `<ADD_YOUR_DEPLOYED_BACKEND_URL>` (e.g. `https://dacms-backend.onrender.com`)
- **Live API Docs:** `<ADD_YOUR_DEPLOYED_BACKEND_URL>/docs`

### Deployment Quick Notes
1. **MongoDB Atlas:** Create a free M0 cluster, allow backend network access, and copy your `mongodb+srv://...` connection string.
2. **Backend (Render / Railway):** Point to the `backend/` root directory (or use the included `render.yaml`) and configure `MONGODB_URI`, `MONGODB_DB_NAME`, `JWT_SECRET_KEY`, and `CORS_ORIGINS`.
3. **Frontend (Vercel / Netlify):** Deploy the `frontend/` directory as a static site and set `API_BASE_URL` in `frontend/config.js` to your deployed backend URL.
