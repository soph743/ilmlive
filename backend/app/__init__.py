import os

from dotenv import load_dotenv
from flask import Flask, abort, send_from_directory
from werkzeug.middleware.proxy_fix import ProxyFix

# Load .env before importing config, which reads os.environ at import time.
load_dotenv()

from .config import Config  # noqa: E402

DEFAULT_SECRET_KEY = "dev-secret-key"


def create_app(config_class=Config):
    # static_folder=None: the React build is served by register_frontend below.
    app = Flask(__name__, static_folder=None)
    app.config.from_object(config_class)

    if app.config["IS_PRODUCTION"] and app.config["SECRET_KEY"] in (DEFAULT_SECRET_KEY, "change-me", ""):
        raise RuntimeError("Set a strong SECRET_KEY before running in production.")

    # Render (and most hosts) terminate HTTPS at a proxy in front of the app;
    # trust its X-Forwarded-* headers so Flask knows the real scheme and client IP.
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

    from . import firebase

    firebase.init_app(app)

    from .routes import register_blueprints

    register_blueprints(app)
    register_frontend(app)

    return app


def register_frontend(app):
    """Serve the built React app (frontend/dist) for every non-/api URL.

    In development the Vite dev server serves the frontend instead, so this
    does nothing when there's no build.
    """
    dist = os.path.abspath(app.config["FRONTEND_DIST"])
    if not os.path.isfile(os.path.join(dist, "index.html")):
        return

    @app.route("/", defaults={"path": ""})
    @app.route("/<path:path>")
    def frontend(path):
        if path == "api" or path.startswith("api/"):
            abort(404)
        if path and os.path.isfile(os.path.join(dist, path)):
            return send_from_directory(dist, path)
        return send_from_directory(dist, "index.html")
