from __future__ import annotations

import logging
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.config import BACKEND_ROOT, get_settings

logger = logging.getLogger(__name__)

MYSQLDUMP_CANDIDATES = [
    r"C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysqldump.exe",
    r"C:\xampp\mysql\bin\mysqldump.exe",
]


def _find_mysqldump() -> str | None:
    for path in MYSQLDUMP_CANDIDATES:
        if Path(path).is_file():
            return path
    return shutil.which("mysqldump")


def create_mysql_backup(*, max_keep: int = 20) -> dict[str, Any]:
    """
    Creates a safe, consistent `--single-transaction` SQL snapshot of database `second`
    inside `backend/backups/second_YYYYMMDD_HHMMSS.sql`, refreshes `backend/sql/second_full_dump.sql`,
    and retains the latest `max_keep` rolling backups so previous data is never lost.
    """
    settings = get_settings()
    mysqldump = _find_mysqldump()
    if not mysqldump:
        return {"ok": False, "reason": "mysqldump binary not found"}

    backups_dir = BACKEND_ROOT / "backups"
    backups_dir.mkdir(parents=True, exist_ok=True)
    sql_dir = BACKEND_ROOT / "sql"
    sql_dir.mkdir(parents=True, exist_ok=True)

    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    backup_file = backups_dir / f"{settings.mysql_database}_{stamp}.sql"
    latest_dump = sql_dir / f"{settings.mysql_database}_full_dump.sql"

    cmd = [
        mysqldump,
        f"-h{settings.mysql_host}",
        f"-P{settings.mysql_port}",
        f"-u{settings.mysql_user}",
        "--databases",
        settings.mysql_database,
        "--default-character-set=utf8mb4",
        "--routines",
        "--triggers",
        "--single-transaction",
        f"--result-file={backup_file}",
    ]
    if settings.mysql_password:
        cmd.append(f"-p{settings.mysql_password}")

    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=30, check=False)
        if res.returncode != 0 or not backup_file.is_file():
            logger.warning("MySQL backup skipped: %s", res.stderr.strip())
            return {"ok": False, "reason": res.stderr.strip() or "mysqldump failed"}
        shutil.copy2(backup_file, latest_dump)

        # Keep latest `max_keep` timestamped snapshots
        all_backups = sorted(
            backups_dir.glob(f"{settings.mysql_database}_*.sql"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for old_file in all_backups[max_keep:]:
            try:
                old_file.unlink()
            except OSError:
                pass

        return {
            "ok": True,
            "database": settings.mysql_database,
            "backup_file": str(backup_file),
            "latest_dump": str(latest_dump),
            "size_bytes": backup_file.stat().st_size,
            "retained_backups": min(len(all_backups), max_keep),
        }
    except Exception as exc:
        logger.warning("MySQL backup exception: %s", exc)
        return {"ok": False, "reason": str(exc)}
