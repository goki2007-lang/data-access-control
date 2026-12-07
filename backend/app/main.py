from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pymongo.database import Database
from app.config import settings
from app.database import close_db, get_db, init_db
from app.routers import access, auth, datasets, users


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Verify MongoDB connection and ensure collection indexes on startup
    init_db()
    yield
    close_db()


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description=(
        "Full-stack Data Access Control Management System (FSD-25) with JWT "
        "authentication, role-based access control (USER / ADMIN), and strict "
        "MongoDB-backed dataset authorization."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(datasets.router)
app.include_router(access.router)


@app.get("/api/health", tags=["Health"])
def health_check(db: Database = Depends(get_db)):
    db.command("ping")
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "database": "mongodb",
        "db_name": db.name,
        "connected": True,
    }
