from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import httpx
from cachetools import TTLCache, cached
from sqlalchemy import create_engine, Column, Integer, String, Float
from sqlalchemy.orm import declarative_base, sessionmaker

# --- Database Setup (SQLite) ---
DATABASE_URL = "sqlite:///./favorites.db"
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

class FavoriteDB(Base):
    __tablename__ = "favorites"
    id = Column(Integer, primary_key=True, index=True)
    city = Column(String, unique=True, index=True)
    lat = Column(Float)
    lon = Column(Float)

Base.metadata.create_all(bind=engine)

# --- FastAPI App ---
app = FastAPI(title="Weather API", description="FastAPI upgrade with caching & SQLite")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Caching Setup ---
# Cache reverse geocoding and weather API calls for 5 minutes (300 seconds)
# This prevents hitting rate limits from Open-Meteo on rapid refreshes
api_cache = TTLCache(maxsize=100, ttl=300)

class FavItem(BaseModel):
    city: str
    lat: float = None
    lon: float = None

class FavRemove(BaseModel):
    city: str

@app.get("/health")
def health_check():
    return {"ok": True}

@app.get("/reverse")
@cached(cache=api_cache)
def reverse_geocode(lat: float, lon: float):
    url = f"https://geocoding-api.open-meteo.com/v1/reverse?latitude={lat}&longitude={lon}&language=en"
    with httpx.Client() as client:
        try:
            resp = client.get(url)
            resp.raise_for_status()
            return resp.json()
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

@app.get("/weather")
@cached(cache=api_cache)
def get_weather(lat: float, lon: float):
    url = (
        f"https://api.open-meteo.com/v1/forecast"
        f"?latitude={lat}&longitude={lon}"
        "&models=best_match"
        "&current_weather=true"
        "&hourly=temperature_2m,weathercode,apparent_temperature,precipitation_probability,relativehumidity_2m,windspeed_10m"
        "&daily=temperature_2m_max,temperature_2m_min,weathercode,sunrise,sunset,uv_index_max"
        "&timezone=auto"
        "&forecast_days=10"
    )
    with httpx.Client() as client:
        try:
            resp = client.get(url)
            resp.raise_for_status()
            return resp.json()
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

@app.get("/favorites")
def list_favorites():
    db = SessionLocal()
    favs = db.query(FavoriteDB).all()
    db.close()
    return [{"city": f.city, "lat": f.lat, "lon": f.lon} for f in favs]

@app.post("/favorites/add")
def add_favorite(item: FavItem):
    db = SessionLocal()
    existing = db.query(FavoriteDB).filter(FavoriteDB.city.ilike(item.city)).first()
    if not existing:
        new_fav = FavoriteDB(city=item.city, lat=item.lat, lon=item.lon)
        db.add(new_fav)
        db.commit()
    db.close()
    return {"status": "saved"}

@app.post("/favorites/remove")
def remove_favorite(item: FavRemove):
    db = SessionLocal()
    existing = db.query(FavoriteDB).filter(FavoriteDB.city.ilike(item.city)).first()
    if existing:
        db.delete(existing)
        db.commit()
    db.close()
    return {"status": "removed"}

if __name__ == "__main__":
    import uvicorn
    print("✅ FastAPI Weather Backend running on http://localhost:8000")
    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=True)
