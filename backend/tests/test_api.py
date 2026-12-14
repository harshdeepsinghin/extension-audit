import pytest

from app.api.extensions import extract_cws_extension_id
from app.services.scan_tasks import get_or_create_placeholder_extension

VALID_ID = "a" * 32


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "healthy"


def test_extracts_id_from_id_and_url():
    assert extract_cws_extension_id(VALID_ID) == VALID_ID
    assert extract_cws_extension_id(
        f"https://chromewebstore.google.com/detail/example/{VALID_ID}?hl=en"
    ) == VALID_ID
    assert extract_cws_extension_id("not-an-extension") is None


def test_employee_crud(client):
    created = client.post(
        "/employees",
        json={"name": "Test User", "email": "test@example.com", "department": "QA"},
    )
    assert created.status_code == 201
    employee_id = created.json()["id"]

    assert len(client.get("/employees").json()) == 1

    updated = client.patch(
        f"/employees/{employee_id}", json={"department": "Security"}
    )
    assert updated.status_code == 200
    assert updated.json()["department"] == "Security"

    assert client.delete(f"/employees/{employee_id}").status_code == 204
    assert client.get("/employees").json() == []


def test_invalid_scan_id_returns_400(client):
    response = client.post(
        "/extensions/scan", json={"source": "cws_id", "value": "bad"}
    )
    assert response.status_code == 400


def test_placeholder_is_idempotent(db_session):
    first = get_or_create_placeholder_extension(db_session, VALID_ID)
    second = get_or_create_placeholder_extension(db_session, VALID_ID)
    assert first.id == second.id


def test_malformed_roster_returns_counts_not_500(client):
    response = client.post(
        "/employees/import",
        files={"file": ("roster.csv", "foo,bar\nnot-an-email,x", "text/csv")},
    )
    assert response.status_code == 200
    assert response.json()["imported_rows"] == 0


def test_empty_dashboard_returns_zeros(client):
    summary = client.get("/dashboard/summary").json()
    assert summary["total_extensions"] == 0
    assert summary["avg_risk_score"] == 0.0


def test_scan_fails_clearly_when_download_fails(monkeypatch, db_session):
    async def fake_reputation(extension_id):
        return {
            "store_url": "https://example.com",
            "name": "Example",
            "developer": "Dev",
        }

    async def fake_download(extension_id, dest_path):
        return False

    monkeypatch.setattr("app.api.extensions.fetch_cws_reputation", fake_reputation)
    monkeypatch.setattr("app.api.extensions.download_crx_from_cws", fake_download)

    from app.api.extensions import perform_scan_sync

    with pytest.raises(ValueError, match="Failed to download"):
        perform_scan_sync(db_session, extension_id=VALID_ID)


def test_placeholder_extension_appears_in_list(client, db_session):
    ext = get_or_create_placeholder_extension(db_session, "b" * 32)
    rows = client.get("/extensions").json()
    assert [row["id"] for row in rows] == [ext.id]
    assert rows[0]["name"].startswith("Fetching details for")


def test_cors_does_not_echo_untrusted_origin(client):
    response = client.get("/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in response.headers

    allowed = client.get("/health", headers={"Origin": "http://localhost:3000"})
    assert allowed.headers["access-control-allow-origin"] == "http://localhost:3000"


def test_upload_rejects_path_traversal_filename(client, tmp_path, monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "DATA_DIR", str(tmp_path))
    response = client.post(
        "/extensions/scan/file",
        files={"file": ("../../escaped.zip", b"PK\x05\x06" + b"\x00" * 18, "application/zip")},
    )
    assert response.status_code == 400
    assert not (tmp_path.parent / "escaped.zip").exists()


def test_risk_and_permission_filters_exclude_pending_extensions(client, db_session):
    from app import models

    pending = get_or_create_placeholder_extension(db_session, "b" * 32)
    scanned = models.Extension(
        extension_id="c" * 32,
        name="Critical Sample",
        developer="Test",
        current_version="1.0.0",
    )
    db_session.add(scanned)
    db_session.commit()
    version = models.ExtensionVersion(
        extension_id=scanned.id, version="1.0.0", is_current=True, manifest_json="{}"
    )
    db_session.add(version)
    db_session.commit()
    db_session.add(
        models.RiskScore(
            extension_version_id=version.id,
            permission_score=90,
            code_score=90,
            privacy_score=90,
            total_score=90,
            classification="Critical",
            recommendation="Block Enterprise-wide",
        )
    )
    db_session.add(
        models.Permission(
            extension_version_id=version.id,
            permission_name="cookies",
            type="api",
            risk_weight=30,
        )
    )
    db_session.commit()

    all_ids = [row["id"] for row in client.get("/extensions").json()]
    assert pending.id in all_ids

    critical = client.get("/extensions", params={"risk": "Critical"}).json()
    assert [row["id"] for row in critical] == [scanned.id]

    with_cookies = client.get("/extensions", params={"permission": "cookies"}).json()
    assert [row["id"] for row in with_cookies] == [scanned.id]


def test_failed_reputation_scrape_is_not_persisted(db_session, tmp_path, monkeypatch):
    import io
    import json
    import zipfile

    from app.api import extensions as extensions_api
    from app.analysis.risk_engine import calculate_risk_scores
    from app.config import settings

    monkeypatch.setattr(settings, "DATA_DIR", str(tmp_path))
    extension_id = "d" * 32

    downloads = tmp_path / "downloads"
    downloads.mkdir(parents=True)
    manifest = {
        "name": "Zip Only Extension",
        "version": "1.0.0",
        "manifest_version": 3,
        "permissions": ["storage"],
    }
    with zipfile.ZipFile(downloads / f"{extension_id}.crx", "w") as archive:
        archive.writestr("manifest.json", json.dumps(manifest))

    async def fake_reputation(_extension_id):
        return {
            "name": None,
            "developer": None,
            "store_rating": 0.0,
            "install_count": "0",
            "last_store_update": None,
            "developer_verified": False,
            "privacy_policy_url": None,
            "logo_url": None,
            "store_url": f"https://chromewebstore.google.com/detail/{extension_id}",
            "fetched_successfully": False,
        }

    async def fake_download(_extension_id, _dest_path):
        return True

    monkeypatch.setattr(extensions_api, "fetch_cws_reputation", fake_reputation)
    monkeypatch.setattr(extensions_api, "download_crx_from_cws", fake_download)

    ext = extensions_api.perform_scan_sync(db_session, extension_id=extension_id)

    assert ext.name == "Zip Only Extension"
    assert ext.reputation is None
    version = next(v for v in ext.versions if v.is_current)
    expected = calculate_risk_scores(
        [
            {
                "permission_name": p.permission_name,
                "type": p.type,
                "risk_weight": p.risk_weight,
            }
            for p in version.permissions
        ],
        [],
        None,
    )
    assert version.risk_score.total_score == expected["total_score"]
    assert version.risk_score.reputation_score == 0.0


def test_csv_export_neutralizes_formulas(client, db_session):
    from app import models

    ext = models.Extension(
        extension_id="e" * 32,
        name="=HYPERLINK(\"http://evil.example\")",
        developer="+Attacker",
        current_version="1.0.0",
    )
    db_session.add(ext)
    db_session.commit()
    version = models.ExtensionVersion(
        extension_id=ext.id, version="1.0.0", is_current=True, manifest_json="{}"
    )
    db_session.add(version)
    db_session.commit()

    body = client.get("/reports/export").text
    assert "'=HYPERLINK" in body
    assert "'+Attacker" in body


def test_dashboard_counts_pending_extensions(client, db_session):
    get_or_create_placeholder_extension(db_session, "f" * 32)
    summary = client.get("/dashboard/summary").json()
    assert summary["total_extensions"] == 1


def test_background_scan_completes_placeholder(tmp_path, monkeypatch):
    import json
    import zipfile

    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    import app.db as db_module
    from app import models
    from app.api import extensions as extensions_api
    from app.config import settings
    from app.db import Base
    from app.services import scan_tasks

    engine = create_engine(f"sqlite:///{tmp_path / 'background.db'}")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(db_module, "SessionLocal", Session)
    monkeypatch.setattr(settings, "DATA_DIR", str(tmp_path))

    extension_id = "a" * 32
    db = Session()
    get_or_create_placeholder_extension(db, extension_id)
    db.close()

    downloads = tmp_path / "downloads"
    downloads.mkdir(parents=True)
    manifest = {
        "name": "Background Scanned",
        "version": "2.0.0",
        "manifest_version": 3,
        "permissions": ["storage"],
    }
    with zipfile.ZipFile(downloads / f"{extension_id}.crx", "w") as archive:
        archive.writestr("manifest.json", json.dumps(manifest))

    async def fake_reputation(_extension_id):
        return {
            "name": "Background Scanned",
            "developer": "Test Publisher",
            "store_rating": 4.5,
            "install_count": "100,000+",
            "last_store_update": "June 2026",
            "developer_verified": True,
            "privacy_policy_url": None,
            "logo_url": None,
            "store_url": f"https://chromewebstore.google.com/detail/{extension_id}",
            "fetched_successfully": True,
        }

    async def fake_download(_extension_id, _dest_path):
        return True

    monkeypatch.setattr(extensions_api, "fetch_cws_reputation", fake_reputation)
    monkeypatch.setattr(extensions_api, "download_crx_from_cws", fake_download)

    scan_tasks.background_scan_cws_extension(extension_id)

    db = Session()
    ext = db.query(models.Extension).filter(models.Extension.extension_id == extension_id).one()
    assert ext.name == "Background Scanned"
    assert ext.current_version == "2.0.0"
    assert len(ext.versions) == 1
    assert ext.versions[0].risk_score is not None
    db.close()


def test_background_scan_marks_failed_download(tmp_path, monkeypatch):
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    import app.db as db_module
    from app import models
    from app.api import extensions as extensions_api
    from app.config import settings
    from app.db import Base
    from app.services import scan_tasks

    engine = create_engine(f"sqlite:///{tmp_path / 'background-fail.db'}")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(db_module, "SessionLocal", Session)
    monkeypatch.setattr(settings, "DATA_DIR", str(tmp_path))

    extension_id = "b" * 31 + "c"
    db = Session()
    get_or_create_placeholder_extension(db, extension_id)
    db.close()

    async def fake_reputation(_extension_id):
        return {"store_url": None, "fetched_successfully": False}

    async def fake_download(_extension_id, _dest_path):
        return False

    monkeypatch.setattr(extensions_api, "fetch_cws_reputation", fake_reputation)
    monkeypatch.setattr(extensions_api, "download_crx_from_cws", fake_download)

    scan_tasks.background_scan_cws_extension(extension_id)

    db = Session()
    ext = db.query(models.Extension).filter(models.Extension.extension_id == extension_id).one()
    assert ext.name == f"Scan failed for {extension_id}"
    assert ext.versions == []
    db.close()
