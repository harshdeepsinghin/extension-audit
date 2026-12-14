from pathlib import Path

from app.config import settings, REPO_ROOT


def test_rules_path_exists_and_is_repo_relative():
    assert Path(settings.RULES_PATH).is_absolute()
    assert Path(settings.RULES_PATH).exists()
    assert str(REPO_ROOT) in settings.RULES_PATH


def test_data_dir_is_repo_relative():
    assert Path(settings.DATA_DIR).is_absolute()
    assert str(REPO_ROOT) in settings.DATA_DIR
