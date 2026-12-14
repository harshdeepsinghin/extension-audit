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
