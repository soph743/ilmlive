import os

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

# Set APP_ENV=production on the server (render.yaml does this). It turns on
# secure cookies and refuses to start with the default SECRET_KEY.
IS_PRODUCTION = os.environ.get("APP_ENV") == "production"


class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-secret-key")
    DEBUG = os.environ.get("FLASK_DEBUG", "0") == "1"
    # Path to the Firebase service account JSON (Project settings > Service accounts).
    # Relative paths are resolved from backend/.
    FIREBASE_CREDENTIALS = os.environ.get("FIREBASE_CREDENTIALS")
    # Alternative to the file: the service account JSON itself, pasted into an
    # environment variable. Takes priority over FIREBASE_CREDENTIALS when set.
    FIREBASE_CREDENTIALS_JSON = os.environ.get("FIREBASE_CREDENTIALS_JSON")
    # Web API key (Project settings > General), used to verify passwords on login.
    FIREBASE_API_KEY = os.environ.get("FIREBASE_API_KEY")
    # Comma-separated invite codes a new streamer must enter once, at sign-up.
    STREAMER_INVITE_CODES = {
        code.strip().upper()
        for code in os.environ.get("STREAMER_INVITE_CODES", "").split(",")
        if code.strip()
    }
    # LiveKit (live video). Project settings at https://cloud.livekit.io > Settings > Keys.
    LIVEKIT_URL = os.environ.get("LIVEKIT_URL", "")
    LIVEKIT_API_KEY = os.environ.get("LIVEKIT_API_KEY", "")
    LIVEKIT_API_SECRET = os.environ.get("LIVEKIT_API_SECRET", "")
    # JSON file holding the streams teachers start from the "Go live" page.
    STREAMS_FILE = os.environ.get("STREAMS_FILE", os.path.join(BASE_DIR, "data", "streams.json"))
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_HTTPONLY = True
    # Only send the session cookie over HTTPS in production (localhost is plain http).
    SESSION_COOKIE_SECURE = IS_PRODUCTION
    IS_PRODUCTION = IS_PRODUCTION
    # The built React app (`npm run build`). If it exists, Flask serves it too,
    # so the site and the API share one origin in production.
    FRONTEND_DIST = os.environ.get(
        "FRONTEND_DIST", os.path.join(BASE_DIR, "..", "frontend", "dist")
    )
