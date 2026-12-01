"""Validate all TebakNada category JSONs and manifest.json."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from common import MANIFEST_PATH, ROOT_DIR, load_sources, song_key

REQUIRED_FIELDS = ("id", "title", "artist", "category", "status")
VALID_STATUSES = {"candidate", "verified"}
VALID_POPULARITY = {"popular", "niche"}


def validate_all() -> tuple[bool, list[str]]:
    errors: list[str] = []
    sources_cfg = load_sources()

    if not MANIFEST_PATH.exists():
        return False, ["Missing database/manifest.json"]

    try:
        with MANIFEST_PATH.open("r", encoding="utf-8") as f:
            manifest: dict[str, Any] = json.load(f)
    except Exception as exc:
        return False, [f"Invalid manifest.json: {exc}"]

    declared_total = 0
    for cat_name, cat_cfg in sources_cfg["categories"].items():
        path = ROOT_DIR / cat_cfg["file"]
        if not path.exists():
            errors.append(f"Missing category file: {cat_cfg['file']}")
            continue

        try:
            with path.open("r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception as exc:
            errors.append(f"Invalid JSON in {cat_cfg['file']}: {exc}")
            continue

        tracks = data.get("tracks")
        if not isinstance(tracks, list) or len(tracks) == 0:
            errors.append(f"{cat_cfg['file']}: 'tracks' must be a non-empty list")
            continue

        seen_keys: set[str] = set()
        seen_rec_ids: set[str] = set()
        verified_count = 0

        for idx, t in enumerate(tracks):
            if not isinstance(t, dict):
                errors.append(f"{cat_cfg['file']}[{idx}]: track must be an object")
                continue
            for field in REQUIRED_FIELDS:
                if not t.get(field):
                    errors.append(f"{cat_cfg['file']}[{idx}]: missing required field '{field}'")
            if t.get("category") != cat_name:
                errors.append(f"{cat_cfg['file']}[{idx}]: category mismatch ({t.get('category')} != {cat_name})")
            if t.get("status") not in VALID_STATUSES:
                errors.append(f"{cat_cfg['file']}[{idx}]: invalid status '{t.get('status')}'")
            if t.get("popularity") not in VALID_POPULARITY:
                errors.append(f"{cat_cfg['file']}[{idx}]: invalid popularity '{t.get('popularity')}'")
            if "preview" in t and t["preview"]:
                errors.append(f"{cat_cfg['file']}[{idx}]: temporary preview URL must not be stored")
            if t.get("status") == "verified":
                if not t.get("audioId") or not t.get("audioProvider"):
                    errors.append(f"{cat_cfg['file']}[{idx}]: verified track missing audioProvider/audioId")
                verified_count += 1

            sk = song_key(t.get("title"), t.get("artist"))
            if sk in seen_keys:
                errors.append(f"{cat_cfg['file']}[{idx}]: duplicate song '{t.get('artist')} - {t.get('title')}'")
            seen_keys.add(sk)

            rid = t.get("recordingId")
            if rid:
                rid_s = str(rid)
                if rid_s in seen_rec_ids:
                    errors.append(f"{cat_cfg['file']}[{idx}]: duplicate recordingId '{rid_s}'")
                seen_rec_ids.add(rid_s)

        cat_manifest = (manifest.get("categories") or {}).get(cat_name)
        if not cat_manifest:
            errors.append(f"manifest.json missing category '{cat_name}'")
        else:
            if cat_manifest.get("total") != len(tracks):
                errors.append(f"manifest.json {cat_name} total mismatch ({cat_manifest.get('total')} != {len(tracks)})")
            if cat_manifest.get("verified") != verified_count:
                errors.append(f"manifest.json {cat_name} verified mismatch ({cat_manifest.get('verified')} != {verified_count})")

        declared_total += len(tracks)

    if manifest.get("totalTracks") != declared_total:
        errors.append(f"manifest.json totalTracks mismatch ({manifest.get('totalTracks')} != {declared_total})")

    return len(errors) == 0, errors


def main() -> None:
    ok, errors = validate_all()
    if ok:
        print("Database validation PASSED.")
        sys.exit(0)
    print("Database validation FAILED:", file=sys.stderr)
    for err in errors[:30]:
        print(f"  - {err}", file=sys.stderr)
    if len(errors) > 30:
        print(f"  ... and {len(errors) - 30} more errors.", file=sys.stderr)
    sys.exit(1)


if __name__ == "__main__":
    main()
