"""User accounts backed by Firebase Authentication.

Firebase stores the accounts and hashes/validates passwords. The Admin SDK
creates users and stores each user's role as a custom claim; logging in goes
through the Firebase Auth REST API, since the Admin SDK can't check passwords.
"""
import json
import os

import firebase_admin
import requests
from firebase_admin import auth, credentials
from flask import current_app

from .config import BASE_DIR

ROLES = ("viewer", "streamer")

# Stricter than Firebase's default of 6; checked before calling Firebase.
MIN_PASSWORD_LENGTH = 8

SIGN_IN_URL = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword"

# Sign-in error codes that just mean "wrong email or password".
BAD_CREDENTIALS = (
    "EMAIL_NOT_FOUND",
    "INVALID_PASSWORD",
    "INVALID_LOGIN_CREDENTIALS",
    "INVALID_EMAIL",
    "MISSING_PASSWORD",
)


class AuthError(Exception):
    """A user-facing authentication error."""


def init_app(app):
    if firebase_admin._apps:
        return
    if not app.config["FIREBASE_API_KEY"]:
        raise RuntimeError("Firebase is not configured: set FIREBASE_API_KEY (see README > Firebase setup).")
    firebase_admin.initialize_app(_load_credentials(app.config))


def _load_credentials(config):
    """Service account credentials, from FIREBASE_CREDENTIALS_JSON or the file at FIREBASE_CREDENTIALS."""
    raw = config.get("FIREBASE_CREDENTIALS_JSON")
    if raw:
        try:
            return credentials.Certificate(json.loads(raw))
        except ValueError as e:
            raise RuntimeError(f"FIREBASE_CREDENTIALS_JSON is not a valid service account JSON: {e}")

    path = config["FIREBASE_CREDENTIALS"]
    if not path:
        raise RuntimeError(
            "Firebase is not configured: set FIREBASE_CREDENTIALS (path to the service account file) "
            "or FIREBASE_CREDENTIALS_JSON (its contents). See README > Firebase setup."
        )
    if not os.path.isabs(path):
        path = os.path.join(BASE_DIR, path)
    if not os.path.isfile(path):
        # Name the files that *are* there (names only), since a misnamed
        # Render Secret File is the usual cause.
        folder = os.path.dirname(path)
        if os.path.isdir(folder):
            found = ", ".join(sorted(f for f in os.listdir(folder) if f.endswith(".json"))) or "none"
            hint = f"JSON files in {folder}: {found}."
        else:
            hint = f"{folder} does not exist (on Render: no Secret Files have been added to this service)."
        raise RuntimeError(f"Firebase service account file not found at {path}. {hint}")
    return credentials.Certificate(path)


def normalize_email(email):
    return (email or "").strip().lower()


def _user_dict(record):
    return {
        "uid": record.uid,
        "email": record.email,
        "name": record.display_name or "",
        "role": (record.custom_claims or {}).get("role"),
    }


def create_user(email, password, role, name):
    """Create a Firebase user with the given role. Raises AuthError on failure."""
    if len(password) < MIN_PASSWORD_LENGTH:
        raise AuthError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters.")
    try:
        record = auth.create_user(email=email, password=password, display_name=name)
    except auth.EmailAlreadyExistsError:
        raise AuthError("An account with that email already exists.")
    except ValueError as e:
        raise AuthError(str(e))

    try:
        auth.set_custom_user_claims(record.uid, {"role": role})
    except Exception:
        auth.delete_user(record.uid)
        raise
    return {"uid": record.uid, "email": record.email, "name": name, "role": role}


def get_user(uid):
    """Return the user with this uid, or None if it no longer exists."""
    try:
        return _user_dict(auth.get_user(uid))
    except auth.UserNotFoundError:
        return None


def update_user(uid, **fields):
    """Update email, password and/or display_name. Raises AuthError on failure."""
    if "password" in fields and len(fields["password"]) < MIN_PASSWORD_LENGTH:
        raise AuthError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters.")
    try:
        return _user_dict(auth.update_user(uid, **fields))
    except auth.EmailAlreadyExistsError:
        raise AuthError("That email address is already in use.")
    except ValueError as e:
        raise AuthError(str(e))


def authenticate(email, password):
    """Return the user if the credentials are valid, otherwise None."""
    resp = requests.post(
        SIGN_IN_URL,
        params={"key": current_app.config["FIREBASE_API_KEY"]},
        json={"email": email, "password": password, "returnSecureToken": True},
        timeout=10,
    )
    if resp.status_code != 200:
        message = resp.json().get("error", {}).get("message", "")
        if message.startswith(BAD_CREDENTIALS):
            return None
        if message.startswith("TOO_MANY_ATTEMPTS_TRY_LATER"):
            raise AuthError("Too many failed attempts. Please try again later.")
        if message.startswith("USER_DISABLED"):
            raise AuthError("This account has been disabled.")
        # Anything else (e.g. a bad API key) is a server problem, not the user's.
        current_app.logger.error("Firebase sign-in failed: %s", resp.text)
        raise AuthError("Login is unavailable right now. Please try again later.")
    return _user_dict(auth.get_user(resp.json()["localId"]))
