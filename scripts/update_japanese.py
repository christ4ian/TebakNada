"""Update Japanese (J-Pop, Anime OST, Game OST, City Pop) music database."""

import argparse
import json
from common import update_category_database


def main() -> None:
    parser = argparse.ArgumentParser(description="Update TebakNada Japanese database")
    parser.add_argument("--mode", choices=["daily", "deep", "manual"], default="daily")
    parser.add_argument("--year-from", type=int, default=None)
    parser.add_argument("--year-to", type=int, default=None)
    parser.add_argument("--max-new", type=int, default=50)
    args = parser.parse_args()
    stats = update_category_database(
        "japanese",
        mode=args.mode,
        year_from=args.year_from,
        year_to=args.year_to,
        max_new=args.max_new,
    )
    print(json.dumps(stats, ensure_ascii=False))


if __name__ == "__main__":
    main()
