import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import activity, coach, diet, profile, progress, reminders, staples, workouts

if not logging.getLogger().handlers:
    logging.basicConfig(level=logging.INFO)

app = FastAPI(title="VANTYX API", version="0.1.0")

raw_origins = [
    origin.strip().rstrip("/")
    for origin in settings.FRONTEND_URL.split(",")
    if origin.strip()
]
allowed_origins: list[str] = []
for origin in (*raw_origins, "http://localhost:3000", "http://127.0.0.1:3000"):
    normalized = origin.strip().rstrip("/")
    if normalized and normalized not in allowed_origins:
        allowed_origins.append(normalized)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["health"])
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "vantyx-api"}


app.include_router(profile.router)
app.include_router(staples.router)
app.include_router(workouts.router)
app.include_router(diet.router)
app.include_router(progress.router)
app.include_router(coach.router)
app.include_router(activity.router)
app.include_router(reminders.router)
