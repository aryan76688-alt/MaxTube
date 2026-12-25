from __future__ import annotations

import logging
from typing import Optional

from fastapi import Header
from app.config import FIREBASE_PROJECT_ID

logger = logging.getLogger("maxtube.auth")

_firebase_app = None


def _get_firebase_app():
    global _firebase_app
    if _firebase_app is not None:
        return _firebase_app
    try:
        import firebase_admin
        if not firebase_admin._apps:
            _firebase_app = firebase_admin.initialize_app(
                options={"projectId": FIREBASE_PROJECT_ID}
            )
        else:
            _firebase_app = firebase_admin.get_app()
        return _firebase_app
    except Exception as exc:
        logger.warning("Firebase Admin initialization skipped: %s", exc)
        return None


def verify_optional_bearer_token(authorization: Optional[str] = Header(default=None)) -> Optional[str]:
    """Verify Firebase ID token via Firebase Admin SDK when provided; returns uid or None."""
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    if not token:
        return None
    app = _get_firebase_app()
    if app is None:
        return None
    try:
        from firebase_admin import auth as fb_auth
        decoded = fb_auth.verify_id_token(token, app=app)
        return decoded.get("uid")
    except Exception as exc:
        logger.info("Invalid bearer token: %s", exc)
        return None
