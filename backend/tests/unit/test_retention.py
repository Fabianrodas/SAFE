import os
import time
from pathlib import Path

from app.modules.notifications.retention import EMAIL_SINK_DAYS, purge_email_sink


def test_email_sink_purge_removes_only_old_messages(tmp_path: Path) -> None:
    old = tmp_path / "verificacion" / "old.eml"
    old.parent.mkdir()
    old.write_text("x")
    fresh = tmp_path / "fresh.eml"
    fresh.write_text("y")
    now = time.time()
    past = now - (EMAIL_SINK_DAYS + 1) * 86_400
    os.utime(old, (past, past))

    assert purge_email_sink(tmp_path, now=now) == 1
    assert not old.exists()
    assert fresh.exists()
    assert purge_email_sink(tmp_path / "missing") == 0
