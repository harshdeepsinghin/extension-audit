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
