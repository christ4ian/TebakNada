"""Preserve and optionally verify Classical piano works database."""

import argparse
import json
from common import update_category_database


def main() -> None:
    parser = argparse.ArgumentParser(description="Check TebakNada Classical database")
    parser.add_argument("--mode", choices=["daily", "deep", "manual"], default="daily")
    parser.add_argument("--year-from", type=int, default=None)
    parser.add_argument("--year-to", type=int, default=None)
    parser.add_argument("--max-new", type=int, default=0)
    args = parser.parse_args()
    stats = update_category_database(
        "classical",
        mode=args.mode,
        year_from=args.year_from,
        year_to=args.year_to,
        max_new=0,
    )
    print(json.dumps(stats, ensure_ascii=False))


if __name__ == "__main__":
    main()
