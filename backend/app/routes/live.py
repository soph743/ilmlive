"""LiveKit access tokens for live circles (/api/live/...).

Video itself goes browser <-> LiveKit over WebRTC; Flask only decides who may
do what. Each circle is one LiveKit room. Streamers get a token that can
publish camera, mic and screen share; everyone else gets a token that can't
publish media, so LiveKit itself refuses to let a viewer broadcast.

Everyone may publish *data*: that's how live chat travels (see
frontend/src/services/chat.js). Each participant's role is stamped into the
token as the "role" attribute, and participants can't change their own
attributes, so other clients can trust it.
"""
import re
from datetime import timedelta

from flask import Blueprint, current_app, jsonify
from livekit import api as livekit

from .auth import login_required

live_bp = Blueprint("live", __name__)

SLUG_PATTERN = re.compile(r"^[a-z0-9-]{1,80}$")
TOKEN_TTL = timedelta(hours=6)
STREAMER_SOURCES = ["camera", "microphone", "screen_share", "screen_share_audio"]


@live_bp.post("/<slug>/token")
@login_required
def token(user, slug):
    if not SLUG_PATTERN.match(slug):
        return jsonify(error="That circle doesn't exist."), 404

    config = current_app.config
    if not (config["LIVEKIT_URL"] and config["LIVEKIT_API_KEY"] and config["LIVEKIT_API_SECRET"]):
        return jsonify(error="Live video isn't set up yet (missing LiveKit settings)."), 503

    is_streamer = user["role"] == "streamer"
    grants = livekit.VideoGrants(
        room_join=True,
        room=f"circle-{slug}",
        can_subscribe=True,
        can_publish=is_streamer,
        can_publish_sources=STREAMER_SOURCES if is_streamer else None,
        can_publish_data=True,
        can_update_own_metadata=False,
    )
    jwt = (
        livekit.AccessToken(config["LIVEKIT_API_KEY"], config["LIVEKIT_API_SECRET"])
        .with_identity(user["uid"])
        .with_name(user["name"] or "Guest")
        .with_attributes({"role": "streamer" if is_streamer else "viewer"})
        .with_ttl(TOKEN_TTL)
        .with_grants(grants)
        .to_jwt()
    )
    return jsonify(token=jwt, url=config["LIVEKIT_URL"], canPublish=is_streamer)
