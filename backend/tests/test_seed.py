from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db import Base


def test_seed_populates_and_is_idempotent(tmp_path):
    from app.seed import seed_db
    from app import models

    engine = create_engine(f"sqlite:///{tmp_path / 'seed.db'}")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    db = Session()

    seed_db(db)
    assert db.query(models.Extension).count() == 8
    assert db.query(models.Employee).count() == 6

    seed_db(db)
    assert db.query(models.Extension).count() == 8
    assert db.query(models.Employee).count() == 6
    db.close()


def test_seeded_scores_match_the_risk_engine(tmp_path):
    from app.seed import seed_db
    from app import models
    from app.analysis.risk_engine import calculate_risk_scores

    engine = create_engine(f"sqlite:///{tmp_path / 'seed-scores.db'}")
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()
    seed_db(db)

    for ext in db.query(models.Extension).all():
        version = next(v for v in ext.versions if v.is_current)
        reputation = ext.reputation
        expected = calculate_risk_scores(
            [
                {
                    "permission_name": p.permission_name,
                    "type": p.type,
                    "risk_weight": p.risk_weight,
                }
                for p in version.permissions
            ],
            [
                {"category": f.category, "rule_id": f.rule_id, "severity": f.severity}
                for f in version.findings
            ],
            {
                "fetched_successfully": True,
                "store_rating": reputation.store_rating,
                "install_count": reputation.install_count,
                "last_store_update": reputation.last_store_update,
                "developer_verified": reputation.developer_verified,
            },
        )
        stored = version.risk_score
        assert stored.total_score == expected["total_score"], ext.name
        assert stored.classification == expected["classification"], ext.name
        assert (stored.permission_score, stored.code_score, stored.privacy_score) == (
            expected["permission_score"],
            expected["code_score"],
            expected["privacy_score"],
        ), ext.name
    db.close()
