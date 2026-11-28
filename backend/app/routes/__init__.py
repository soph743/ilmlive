from .api import api_bp
from .auth import auth_bp
from .live import live_bp
from .streams import streams_bp


def register_blueprints(app):
    app.register_blueprint(api_bp, url_prefix="/api")
    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(live_bp, url_prefix="/api/live")
    app.register_blueprint(streams_bp, url_prefix="/api/streams")
