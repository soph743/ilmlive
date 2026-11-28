"""Streams that streamer accounts start from the "Go live" page.

They're kept in a small JSON file (STREAMS_FILE, default backend/data/streams.json)
so every viewer sees the same list. A file lock keeps gunicorn's workers from
overwriting each other's writes. On hosts with a temporary disk (e.g. Render's
free tier) the file is wiped on each deploy/restart; move this to a database
(Firestore, Postgres...) when streams need to last.
"""
import fcntl
import json
import os
import secrets
from contextlib import contextmanager

from flask import current_app


def _path():
    return current_app.config["STREAMS_FILE"]


@contextmanager
def _locked(write=False):
    """Yield the list of streams; if write=True, save whatever the caller leaves in it."""
    path = _path()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(f"{path}.lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX if write else fcntl.LOCK_SH)
        try:
            with open(path) as f:
                streams = json.load(f)
        except (FileNotFoundError, ValueError):
            streams = []
        yield streams
        if write:
            tmp = f"{path}.tmp"
            with open(tmp, "w") as f:
                json.dump(streams, f)
            os.replace(tmp, path)


def list_streams():
    with _locked() as streams:
        return list(streams)


def get_stream(slug):
    with _locked() as streams:
        return next((s for s in streams if s["slug"] == slug), None)


def new_slug(base):
    """A URL-safe, unique slug: '<title words>-<random>'."""
    words = "".join(c if c.isalnum() else "-" for c in base.lower().encode("ascii", "ignore").decode())
    words = "-".join(part for part in words.split("-") if part)[:60].strip("-") or "stream"
    return f"{words}-{secrets.token_hex(3)}"


def add_stream(stream):
    with _locked(write=True) as streams:
        streams.append(stream)
    return stream


def update_stream(slug, **fields):
    """Apply fields to the stream with this slug and return it (None if missing)."""
    with _locked(write=True) as streams:
        for stream in streams:
            if stream["slug"] == slug:
                stream.update(fields)
                return dict(stream)
    return None
