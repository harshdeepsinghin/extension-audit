from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.db import engine, Base
from app.api import extensions, employees, dashboard, reports

# Automatically create database tables on startup
# (Ideal for SQLite or development environments)
Base.metadata.create_all(bind=engine)

# Database schema migrations
try:
    from sqlalchemy import inspect, text
    inspector = inspect(engine)
    if "extensions" in inspector.get_table_names():
        columns = [col["name"] for col in inspector.get_columns("extensions")]
        if "logo_url" not in columns:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE extensions ADD COLUMN logo_url VARCHAR"))
            print("Successfully migrated: added logo_url column to extensions table.")
except Exception as migration_err:
    print("Database migration error:", migration_err)

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Browser Extension Security Auditing System API",
    version="1.0.0"
)

# Configure CORS Middleware
# Next.js frontend is typically on localhost:3000
origins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:8000",
    "http://127.0.0.1:8000"
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # Allow all origins for dev/demo, can narrow for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(extensions.router)
app.include_router(employees.router)
app.include_router(dashboard.router)
app.include_router(reports.router)

@app.get("/health")
def health_check():
    """
    Service health check endpoint.
    """
    return {
        "status": "healthy",
        "project": settings.PROJECT_NAME,
        "database": settings.DATABASE_URL.split(":")[0] # SQLite or Postgres
    }
