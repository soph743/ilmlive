"""Streams started by streamer accounts (/api/streams/...).

  GET  /api/streams              -> { streams: [...] }   every created stream
  GET  /api/streams/<slug>       -> { stream }
  POST /api/streams              -> { stream }           streamers only: go live now
  POST /api/streams/<slug>/end   -> { stream }           the stream's host only

A created stream is live from the moment it's created until its host ends it.
durationMinutes is only an estimate shown on the stream's card; nothing ends
the stream when it passes.
"""
import time
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request

from .. import streams_store
from .auth import login_required

streams_bp = Blueprint("streams", __name__)

CATEGORIES = ("hadith", "quran", "fiqh", "spirituality", "arabic", "history", "aqidah")
MAX_TITLE_LENGTH = 120
MAX_TAGS = 3
MAX_TAG_LENGTH = 30
MIN_DURATION = 5
MAX_DURATION = 600


def _error(message, status=400):
    return jsonify(error=message), status


def _now_ms():
    return int(time.time() * 1000)


def _clean_tags(raw):
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise ValueError("Tags must be a list.")
    tags = []
    for tag in raw:
        if not isinstance(tag, str):
            continue
        tag = " ".join(tag.strip().lstrip("#").split())[:MAX_TAG_LENGTH]
        if tag and tag.lower() not in (t.lower() for t in tags):
            tags.append(tag)
    if len(tags) > MAX_TAGS:
        raise ValueError(f"Add at most {MAX_TAGS} tags.")
    return tags


@streams_bp.get("")
@login_required
def list_streams(user):
    return jsonify(streams=streams_store.list_streams())


@streams_bp.get("/<slug>")
@login_required
def get_stream(user, slug):
    stream = streams_store.get_stream(slug)
    if not stream:
        return _error("That stream doesn't exist.", 404)
    return jsonify(stream=stream)


@streams_bp.post("")
@login_required
def create_stream(user):
    if user["role"] != "streamer":
        return _error("Only teacher accounts can go live.", 403)

    data = request.get_json(silent=True)
    data = data if isinstance(data, dict) else {}

    title = data.get("title")
    title = " ".join(title.split())[:MAX_TITLE_LENGTH] if isinstance(title, str) else ""
    if not title:
        # The browser normally sends its local date and time; this is the fallback.
        title = datetime.now(timezone.utc).strftime("%m-%d-%Y %H:%M")

    category = data.get("category")
    if category not in CATEGORIES:
        return _error("Choose a topic for your stream.")

    try:
        tags = _clean_tags(data.get("tags"))
    except ValueError as e:
        return _error(str(e))

    duration = data.get("durationMinutes")
    if isinstance(duration, bool) or not isinstance(duration, (int, float)):
        return _error("Enter an approximate duration in minutes.")
    duration = int(duration)
    if not MIN_DURATION <= duration <= MAX_DURATION:
        return _error(f"The duration must be between {MIN_DURATION} and {MAX_DURATION} minutes.")

    stream = {
        "slug": streams_store.new_slug(title),
        "title": title,
        "summary": "",
        "category": category,
        "tags": tags,
        "teacherId": user["uid"],
        "hostName": user["name"] or "Teacher",
        "durationMinutes": duration,
        "startTime": _now_ms(),
        "endedAt": None,
        "viewerCount": 0,
    }
    stream["id"] = stream["slug"]
    return jsonify(stream=streams_store.add_stream(stream)), 201


@streams_bp.post("/<slug>/end")
@login_required
def end_stream(user, slug):
    stream = streams_store.get_stream(slug)
    if not stream:
        return _error("That stream doesn't exist.", 404)
    if stream["teacherId"] != user["uid"]:
        return _error("Only the stream's host can end it.", 403)
    if stream["endedAt"]:
        return jsonify(stream=stream)
    return jsonify(stream=streams_store.update_stream(slug, endedAt=_now_ms()))
