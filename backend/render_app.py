"""Serve the control room and its API together on Render."""
from pathlib import Path
import os

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

# Same-origin deployment needs no cross-origin access.
os.environ.setdefault("TALUS_CORS_ORIGINS", "")
from backend.main import app as api, lifespan

dist = Path(__file__).resolve().parents[1] / "web" / "dist"
# Mounted applications do not receive lifespan events from the parent.
app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/api", api)
app.mount("/assets", StaticFiles(directory=dist / "assets"))


@app.get("/")
@app.get("/app")
@app.get("/app/{route:path}")
def control_room():
    return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})


@app.get("/favicon.svg")
def favicon():
    return FileResponse(dist / "favicon.svg")


@app.get("/classifier.json")
def classifier():
    return FileResponse(dist / "classifier.json")


@app.get("/talus.mp4")
def introduction():
    return FileResponse(dist / "talus.mp4", media_type="video/mp4")
