#!/usr/bin/env python3
"""Package extension-firefox/ into a clean AMO-ready .xpi archive."""

from __future__ import annotations

import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXT_DIR = ROOT / "extension-firefox"
DIST_DIR = ROOT / "dist"
SKIP_NAMES = {".DS_Store", "Thumbs.db", ".gitkeep"}


def build() -> Path:
    manifest = json.loads((EXT_DIR / "manifest.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    out_path = DIST_DIR / f"yandex-music-downloader-ext-{version}.xpi"

    if out_path.exists():
        out_path.unlink()

    files = sorted(
        p for p in EXT_DIR.rglob("*")
        if p.is_file() and p.name not in SKIP_NAMES and not p.name.startswith(".")
    )

    with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for file_path in files:
            arcname = file_path.relative_to(EXT_DIR).as_posix()
            zf.write(file_path, arcname)

    size_kb = out_path.stat().st_size / 1024
    print(f"Built {out_path.relative_to(ROOT)} ({len(files)} files, {size_kb:.1f} KiB)")
    return out_path


if __name__ == "__main__":
    build()
