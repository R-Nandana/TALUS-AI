"""Vercel ASGI entry point. Keep the client and API on the same origin."""
import os
import secrets
from fastapi import FastAPI

os.environ.setdefault("TALUS_DB_PATH", "/tmp/talus/talus.db")
os.environ.setdefault("TALUS_CORS_ORIGINS", "")
os.environ["TALUS_AUTH_ENABLED"] = "true"
os.environ.setdefault("TALUS_AUTH_SECRET", secrets.token_urlsafe(48))
os.environ.setdefault("TALUS_ADMIN_USERNAME", "admin")
os.environ["TALUS_YOLO_ENABLED"] = "false"

from backend.main import app as backend, init_db, init_alerts, ensure_admin_user

init_db()
init_alerts()
if os.getenv("TALUS_ADMIN_PASSWORD"):
    ensure_admin_user()

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/api", backend)
