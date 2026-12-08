"""Exports the FastAPI OpenAPI 3.1 specification to backend/docs/openapi.json."""
from __future__ import annotations

import json
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.main import app


def main() -> None:
    docs_dir = BACKEND_ROOT / "docs"
    docs_dir.mkdir(parents=True, exist_ok=True)
    spec = app.openapi()
    out_file = docs_dir / "openapi.json"
    out_file.write_text(json.dumps(spec, indent=2, ensure_ascii=False), encoding="utf-8")
    route_count = sum(len(methods) for methods in spec.get("paths", {}).values())
    print(f"Exported OpenAPI JSON ({len(spec.get('paths', {}))} paths, {route_count} operations) -> {out_file}")


if __name__ == "__main__":
    main()
