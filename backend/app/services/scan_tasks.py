from sqlalchemy.orm import Session
from app import models

PLACEHOLDER_PREFIX = "Fetching details for"


def placeholder_name(extension_id: str) -> str:
    return f"{PLACEHOLDER_PREFIX} {extension_id}"


def get_or_create_placeholder_extension(db: Session, extension_id: str) -> models.Extension:
    """
    Returns the existing extension row for a CWS ID, or creates a lightweight
    placeholder immediately so callers can respond to the client without waiting
    on the network-bound reputation scrape + CRX download + code scan.
    """
    extension = db.query(models.Extension).filter(models.Extension.extension_id == extension_id).first()
    if not extension:
        extension = models.Extension(
            extension_id=extension_id,
            name=placeholder_name(extension_id),
            developer="Pending Scan",
            current_version="0.0.0"
        )
        db.add(extension)
        db.commit()
        db.refresh(extension)
    return extension


def background_scan_cws_extension(extension_id: str):
    """
    Background job: performs the full scan (reputation lookup, CRX download,
    manifest/code analysis, risk scoring) for a CWS extension ID and persists
    the result. Opens its own DB session since it runs outside the request's
    session lifecycle.
    """
    from app.db import SessionLocal
    from app.api.extensions import perform_scan_sync

    db = SessionLocal()
    try:
        ext = db.query(models.Extension).filter(models.Extension.extension_id == extension_id).first()
        # Only (re)scan if still a placeholder or never fully scanned
        if ext and (ext.name == placeholder_name(extension_id) or not ext.versions):
            try:
                perform_scan_sync(db, extension_id=extension_id)
            except Exception as e:
                print(f"Background scan failed for {extension_id}: {e}")
                # Roll back the failed scan's partial writes before recording the failure
                db.rollback()
                ext.name = f"Scan failed for {extension_id}"
                db.commit()
    finally:
        db.close()
