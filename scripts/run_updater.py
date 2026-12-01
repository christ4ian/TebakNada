"""Unified orchestrator for TebakNada Daily Update, Deep Scan, and Manual Scan."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

from common import (
    MANIFEST_PATH,
    ROOT_DIR,
    load_category_db,
    load_sources,
    now_utc_iso,
    update_category_database,
)
from validate_database import validate_all


def rebuild_manifest(sources_cfg: dict[str, Any]) -> dict[str, Any]:
    prev_version = "1.0.0"
    if MANIFEST_PATH.exists():
        try:
            with MANIFEST_PATH.open("r", encoding="utf-8") as f:
                prev_version = json.load(f).get("version", "1.0.0")
        except Exception:
            pass

    manifest: dict[str, Any] = {
        "version": prev_version,
        "updatedAt": now_utc_iso(),
        "totalTracks": 0,
        "categories": {},
    }

    for cat_name, cat_cfg in sources_cfg["categories"].items():
        _, db = load_category_db(cat_name, sources_cfg)
        tracks = db.get("tracks", [])
        verified = sum(1 for t in tracks if t.get("status") == "verified")
        candidate = len(tracks) - verified
        manifest["categories"][cat_name] = {
            "file": cat_cfg["file"],
            "lang": cat_cfg["lang"],
            "total": len(tracks),
            "verified": verified,
            "candidate": candidate,
        }
        manifest["totalTracks"] += len(tracks)

    tmp_path = MANIFEST_PATH.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    os.replace(tmp_path, MANIFEST_PATH)
    return manifest


def write_summary(results: list[dict[str, Any]], manifest: dict[str, Any], valid_ok: bool) -> None:
    lines = [
        "## TebakNada Database Update Report",
        "",
        f"- **Status:** {'PASSED' if valid_ok else 'FAILED'}",
        f"- **Updated At:** {manifest['updatedAt']}",
        f"- **Total Database:** {manifest['totalTracks']:,} lagu",
        "",
        "| Kategori | Diperiksa | Lagu Baru | Duplikat | Invalid | Audio Verified | Total |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ]
    for r in results:
        lines.append(
            f"| {r['category']} | {r['checked']} | +{r['added']} | {r['duplicates']} | "
            f"{r['invalid']} | {r['verifiedAudio']} | {r['total']:,} |"
        )

    report = "\n".join(lines)
    print(report)

    summary_file = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_file:
        with Path(summary_file).open("a", encoding="utf-8") as f:
            f.write(report + "\n")


def main() -> None:
    parser = argparse.ArgumentParser(description="Run TebakNada database updater")
    parser.add_argument(
        "--category",
        choices=["all", "kpop", "indonesia", "english", "japanese", "classical"],
        default="all",
    )
    parser.add_argument("--mode", choices=["daily", "deep", "validate"], default="daily")
    parser.add_argument("--year-from", type=int, default=None)
    parser.add_argument("--year-to", type=int, default=None)
    parser.add_argument("--max-new", type=int, default=50)
    args = parser.parse_args()

    sources_cfg = load_sources()
    categories = list(sources_cfg["categories"].keys()) if args.category == "all" else [args.category]
    results: list[dict[str, Any]] = []

    if args.mode != "validate":
        for cat in categories:
            stats = update_category_database(
                cat,
                mode=args.mode,
                year_from=args.year_from,
                year_to=args.year_to,
                max_new=args.max_new,
            )
            results.append(stats)
    else:
        for cat in categories:
            _, db = load_category_db(cat, sources_cfg)
            tracks = db.get("tracks", [])
            results.append({
                "category": cat,
                "mode": "validate",
                "checked": len(tracks),
                "added": 0,
                "duplicates": 0,
                "invalid": 0,
                "verifiedAudio": sum(1 for t in tracks if t.get("status") == "verified"),
                "total": len(tracks),
            })

    manifest = rebuild_manifest(sources_cfg)
    ok, errors = validate_all()
    write_summary(results, manifest, ok)
    if not ok:
        print("\nValidation errors:", file=sys.stderr)
        for err in errors[:20]:
            print(f"  - {err}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
