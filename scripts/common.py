"""Shared utilities for TebakNada database updaters and validators."""

from __future__ import annotations

import json
import os
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
SOURCES_PATH = Path(__file__).resolve().parent / "sources.json"
MANIFEST_PATH = ROOT_DIR / "database" / "manifest.json"
CHECKPOINTS_PATH = ROOT_DIR / "database" / "checkpoints.json"

BAD_VARIANT_RE = re.compile(
    r"\((?:[^)]*\b(?:live|karaoke|acoustic|remix|rem/x|sped up|slowed|demo|commentary|8-bit|lullaby|tribute|"
    r"inst\.?|instrumental|japanese ver\.?|japanese version|jp ver\.?|english ver\.?|english version|"
    r"chinese ver\.?|chinese version|korean ver\.?|korean version|version|mix)\b[^)]*)\)",
    re.IGNORECASE,
)
REMASTER_RE = re.compile(
    r"\s*\((?:remaster(?:ed)?[^)]*|radio edit|album version|single version)\)\s*$",
    re.IGNORECASE,
)
BAD_COVER_ARTIST_RE = re.compile(
    r"\b(?:the piano guys|amalee|mori calliope|vitamin string quartet|kidz bop|8-bit arcade)\b",
    re.IGNORECASE,
)

# Canonicalize Hangul K-Pop artist names to Romanized keys so apple-rss:kr never duplicates them
ARTIST_ALIASES: dict[str, str] = {
    "gidle": "idle", "여자아이들": "idle", "아이들": "idle",
    "아이브": "ive", "아일릿": "illit", "리센느": "rescene", "키키": "kiiikiii",
    "코르티스": "cortis", "투모로우바이투게더": "tomorrowxtogether", "txt": "tomorrowxtogether",
    "튜이드": "tuide", "에이티즈": "ateez", "태연": "taeyeon", "에스파": "aespa",
    "뉴진스": "newjeans", "르세라핌": "lesserafim", "블랙핑크": "blackpink",
    "방탄소년단": "bts", "세븐틴": "seventeen", "스트레이키즈": "straykids",
    "트와이스": "twice", "엔믹스": "nmixx", "있지": "itzy", "엔하이픈": "enhypen",
    "보이넥스트도어": "boynextdoor", "라이즈": "riize", "베이비몬스터": "babymonster",
    "하츠투하츠": "hearts2hearts", "투어스": "tws", "제로베이스원": "zerobaseone",
    "키스오브라이프": "kissoflife", "미야오": "meovv", "아이유": "iu",
    "빅뱅": "bigbang", "지드래곤": "gdragon", "엑소": "exo", "레드벨벳": "redvelvet",
    "스테이씨": "stayc", "트리플에스": "triples", "프로미스나인": "fromis9",
    "데이식스": "day6", "악뮤": "akmu", "플레이브": "plave", "캣츠아이": "katseye",
    "제니": "jennie", "로제": "rose", "리사": "lisa", "지수": "jisoo",
    "샤이니": "shinee", "소녀시대": "girlsgeneration", "슈퍼주니어": "superjunior",
    "트레저": "treasure", "피원하모니": "p1harmony", "피프티피프티": "fiftyfifty",
    "엔시티드림": "nctdream", "엔시티127": "nct127", "엔시티위시": "nctwish",
    "이즈나": "izna", "비비": "bibi", "청하": "chungha", "선미": "sunmi",
    "화사": "hwasa", "전소미": "jeonsomi", "지코": "zico", "싸이": "psy",
    "정국": "jungkook", "지민": "jimin", "뷔": "v", "진": "jin",
    "제이홉": "jhope", "슈가": "suga", "태양": "taeyang", "나연": "nayeon",
    "슬기": "seulgi", "아이린": "irene", "크래비티": "cravity", "원어스": "oneus",
    "드림캐쳐": "dreamcatcher", "루시": "lucy", "엔플라잉": "nflying",
    "올데이프로젝트": "alldayproject", "롱샷": "lngshot",
}

_last_request_at: dict[str, float] = {}


def load_sources() -> dict[str, Any]:
    with SOURCES_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def now_utc_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def norm_text(value: str | None) -> str:
    s = unicodedata.normalize("NFKC", str(value or "")).lower().strip()
    return re.sub(r"[^\w]", "", s, flags=re.UNICODE)


def artist_key(artist: str | None) -> str:
    k = norm_text(artist)
    return ARTIST_ALIASES.get(k, k)


def song_key(title: str | None, artist: str | None) -> str:
    clean_title = REMASTER_RE.sub("", str(title or ""))
    return f"{norm_text(clean_title)}|{artist_key(artist)}"


def is_bad_variant(title: str, category: str) -> bool:
    if BAD_VARIANT_RE.search(title):
        return True
    if category not in ("classical", "japanese") and re.search(r"\(instrumental\)", title, re.IGNORECASE):
        return True
    return False


def http_get_json(
    url: str,
    domain_key: str,
    sources_cfg: dict[str, Any] | None = None,
) -> dict[str, Any] | list[Any] | None:
    cfg = sources_cfg or load_sources()
    min_interval = float(cfg.get("rateLimits", {}).get(domain_key, 0.5))
    timeout = int(cfg.get("requestTimeoutSeconds", 15))
    max_retries = int(cfg.get("maxRetries", 3))
    user_agent = cfg.get("userAgent", "TebakNadaUpdater/1.0")

    for attempt in range(max_retries):
        elapsed = time.monotonic() - _last_request_at.get(domain_key, 0.0)
        if elapsed < min_interval:
            time.sleep(min_interval - elapsed)

        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": user_agent,
                "Accept": "application/json",
            },
        )
        _last_request_at[domain_key] = time.monotonic()
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                return json.loads(raw)
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            status = getattr(exc, "code", None)
            if status in (400, 404):
                return None
            if attempt < max_retries - 1:
                time.sleep(min(12.0, (2 ** attempt) * 1.2))
                continue
            return None
    return None


def load_category_db(category: str, sources_cfg: dict[str, Any]) -> tuple[Path, dict[str, Any]]:
    rel_file = sources_cfg["categories"][category]["file"]
    path = ROOT_DIR / rel_file
    with path.open("r", encoding="utf-8") as f:
        data = json.load(f)
    return path, data


def save_category_db(path: Path, data: dict[str, Any]) -> None:
    data["updatedAt"] = now_utc_iso()
    data["total"] = len(data.get("tracks", []))
    tmp_path = path.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp_path, path)


def load_checkpoints() -> dict[str, Any]:
    if not CHECKPOINTS_PATH.exists():
        return {"version": 1, "lastRun": None, "categories": {}}
    with CHECKPOINTS_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def save_checkpoints(cp: dict[str, Any]) -> None:
    cp["lastRun"] = now_utc_iso()
    tmp_path = CHECKPOINTS_PATH.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8") as f:
        json.dump(cp, f, ensure_ascii=False, indent=2)
    os.replace(tmp_path, CHECKPOINTS_PATH)


def build_existing_indexes(tracks: list[dict[str, Any]]) -> tuple[set[str], set[str], set[str]]:
    keys: set[str] = set()
    rec_ids: set[str] = set()
    audio_ids: set[str] = set()
    for t in tracks:
        keys.add(song_key(t.get("title"), t.get("artist")))
        if t.get("recordingId"):
            rec_ids.add(str(t["recordingId"]))
        if t.get("audioProvider") and t.get("audioId"):
            audio_ids.add(f"{t['audioProvider']}:{t['audioId']}")
    return keys, rec_ids, audio_ids


def parse_year(date_str: str | None) -> int | None:
    if not date_str:
        return None
    m = re.match(r"^(\d{4})", str(date_str).strip())
    if not m:
        return None
    y = int(m.group(1))
    return y if 1700 <= y <= datetime.now().year + 1 else None


def verify_deezer_audio(artist: str, title: str, category: str, sources_cfg: dict[str, Any]) -> dict[str, Any] | None:
    q = urllib.parse.quote(f'artist:"{artist}" track:"{title}"')
    url = f"https://api.deezer.com/search?q={q}&limit=5"
    res = http_get_json(url, "deezer", sources_cfg)
    if not isinstance(res, dict):
        return None
    target_artist = artist_key(artist)
    target_title = norm_text(REMASTER_RE.sub("", title))
    for item in res.get("data") or []:
        t_title = str(item.get("title") or "")
        t_artist = str((item.get("artist") or {}).get("name") or "")
        if not item.get("preview") or not item.get("id"):
            continue
        if is_bad_variant(t_title, category):
            continue
        if artist_key(t_artist) == target_artist and norm_text(REMASTER_RE.sub("", t_title)) == target_title:
            return {
                "audioProvider": "deezer",
                "audioId": int(item["id"]),
                "rank": int(item.get("rank") or 0),
            }
    return None


def lookup_itunes_metadata(artist: str, title: str, category: str, sources_cfg: dict[str, Any]) -> tuple[int | None, bool | None]:
    # Use 'us' for kpop/english so Romanized artist names match iTunes metadata
    country = "us" if category in ("kpop", "english") else (sources_cfg["categories"].get(category, {}).get("itunesCountries") or ["us"])[0]
    q = urllib.parse.quote(f"{artist} {title}")
    url = f"https://itunes.apple.com/search?term={q}&country={country}&media=music&entity=song&limit=5"
    res = http_get_json(url, "itunes", sources_cfg)
    if not isinstance(res, dict):
        return None, None
    target_artist = artist_key(artist)
    feat_re = re.compile(r"\s*[\(\[]\s*(?:feat\.?|ft\.?|with)\s+[^\)\]]+[\)\]]", re.IGNORECASE)
    target_title = norm_text(feat_re.sub("", REMASTER_RE.sub("", title)))
    for item in res.get("results") or []:
        r_artist = artist_key(str(item.get("artistName") or ""))
        r_title = norm_text(feat_re.sub("", REMASTER_RE.sub("", str(item.get("trackName") or ""))))
        artist_ok = (r_artist == target_artist) or (len(target_artist) >= 4 and target_artist in r_artist)
        title_ok = (r_title == target_title) or (len(target_title) >= 5 and target_title in r_title)
        if artist_ok and title_ok:
            y = parse_year(item.get("releaseDate"))
            col = str(item.get("collectionName") or "")
            t_cnt = int(item.get("trackCount") or 0)
            t_num = int(item.get("trackNumber") or 0)
            is_single = ("- single" in col.lower()) or (t_cnt == 1) or (t_num == 1 and norm_text(col) == target_title)
            return y, (True if is_single else None)
    return None, None


def lookup_itunes_release_year(artist: str, title: str, category: str, sources_cfg: dict[str, Any]) -> int | None:
    y, _ = lookup_itunes_metadata(artist, title, category, sources_cfg)
    return y


def fetch_itunes_chart_and_search(
    category: str,
    year_from: int,
    year_to: int,
    max_candidates: int,
    sources_cfg: dict[str, Any],
) -> list[dict[str, Any]]:
    cat_cfg = sources_cfg["categories"][category]
    candidates: list[dict[str, Any]] = []

    # 1. Apple Music / iTunes RSS Top Songs (discovers new & trending artists automatically)
    for country in cat_cfg.get("itunesCountries", []):
        rss_url = f"https://rss.applemarketingtools.com/api/v2/{country}/music/most-played/50/songs.json"
        data = http_get_json(rss_url, "itunes", sources_cfg)
        results = ((data or {}).get("feed") or {}).get("results") or [] if isinstance(data, dict) else []
        for row in results:
            title = str(row.get("name") or "").strip()
            artist = str(row.get("artistName") or "").strip()
            year = parse_year(row.get("releaseDate"))
            if not title or not artist or is_bad_variant(title, category):
                continue
            if year is not None and not (year_from <= year <= year_to):
                continue
            candidates.append({
                "title": title,
                "artist": artist,
                "year": year,
                "popularity": "popular",
                "source": f"apple-rss:{country}",
                "recordingId": None,
            })
            if len(candidates) >= max_candidates:
                return candidates

    # 2. iTunes Search API by genre/category terms
    for term in cat_cfg.get("itunesSearchTerms", []):
        country = (cat_cfg.get("itunesCountries") or ["us"])[0]
        q = urllib.parse.quote(term)
        url = f"https://itunes.apple.com/search?term={q}&country={country}&media=music&entity=song&limit=50"
        data = http_get_json(url, "itunes", sources_cfg)
        results = (data or {}).get("results") or [] if isinstance(data, dict) else []
        for row in results:
            title = str(row.get("trackName") or "").strip()
            artist = str(row.get("artistName") or "").strip()
            year = parse_year(row.get("releaseDate"))
            if not title or not artist or is_bad_variant(title, category):
                continue
            if year is not None and not (year_from <= year <= year_to):
                continue
            candidates.append({
                "title": title,
                "artist": artist,
                "year": year,
                "popularity": "popular",
                "source": f"itunes-search:{country}",
                "recordingId": None,
            })
            if len(candidates) >= max_candidates:
                return candidates

    return candidates


def fetch_musicbrainz_releases(
    category: str,
    year_from: int,
    year_to: int,
    offset: int,
    limit: int,
    sources_cfg: dict[str, Any],
) -> tuple[list[dict[str, Any]], int]:
    cat_cfg = sources_cfg["categories"][category]
    queries = cat_cfg.get("musicbrainzQueries", [])
    if not queries:
        return [], offset

    candidates: list[dict[str, Any]] = []
    date_filter = f"firstreleasedate:[{year_from}-01-01 TO {year_to}-12-31]"
    next_offset = offset

    max_next_offset = 0
    any_results = False

    for base_q in queries:
        full_q = urllib.parse.quote(f"({base_q}) AND {date_filter}")
        url = (
            f"https://musicbrainz.org/ws/2/recording/?query={full_q}"
            f"&limit={min(50, limit)}&offset={offset}&fmt=json"
        )
        data = http_get_json(url, "musicbrainz", sources_cfg)
        if not isinstance(data, dict):
            continue
        recordings = data.get("recordings") or []
        total_count = int(data.get("count") or 0)
        for rec in recordings:
            title = str(rec.get("title") or "").strip()
            credits = rec.get("artist-credit") or []
            artist = "".join(
                f"{c.get('name') or (c.get('artist') or {}).get('name', '')}{c.get('joinphrase', '')}"
                for c in credits
                if isinstance(c, dict)
            ).strip()
            year = parse_year(rec.get("first-release-date"))
            mbid = rec.get("id")
            if not title or not artist or is_bad_variant(title, category):
                continue
            if year is not None and not (year_from <= year <= year_to):
                continue
            candidates.append({
                "title": title,
                "artist": artist,
                "year": year,
                "popularity": "popular" if (rec.get("score") or 0) >= 85 else "niche",
                "source": "musicbrainz",
                "recordingId": mbid,
            })
        if recordings:
            any_results = True
            q_next = offset + len(recordings)
            if total_count and q_next >= min(total_count, 1000):
                q_next = 0
            max_next_offset = max(max_next_offset, q_next)

    next_offset = max_next_offset if any_results else 0
    return candidates, next_offset


def update_category_database(
    category: str,
    mode: str = "daily",
    year_from: int | None = None,
    year_to: int | None = None,
    max_new: int = 50,
    verify_audio_limit: int = 60,
) -> dict[str, Any]:
    sources_cfg = load_sources()
    cat_cfg = sources_cfg["categories"][category]
    path, db = load_category_db(category, sources_cfg)
    tracks: list[dict[str, Any]] = db.get("tracks", [])

    cur_year = datetime.now().year
    if year_from is None:
        year_from = cur_year - 1 if mode == "daily" else int(cat_cfg.get("defaultYearFrom", 2000))
    if year_to is None:
        year_to = cur_year

    stats = {
        "category": category,
        "mode": mode,
        "checked": 0,
        "added": 0,
        "duplicates": 0,
        "invalid": 0,
        "verifiedAudio": 0,
        "total": len(tracks),
    }

    if cat_cfg.get("preserveOnly"):
        return stats

    checkpoints = load_checkpoints()
    cat_cp = checkpoints.setdefault("categories", {}).setdefault(
        category,
        {"musicbrainzOffset": 0, "itunesOffset": 0, "deezerBackfillIndex": 0, "lastCheckedYear": None},
    )

    keys, rec_ids, _ = build_existing_indexes(tracks)
    raw_candidates: list[dict[str, Any]] = []

    if mode in ("daily", "manual"):
        raw_candidates.extend(
            fetch_itunes_chart_and_search(category, year_from, year_to, max(50, max_new * 2), sources_cfg)
        )

    if mode in ("deep", "manual") or len(raw_candidates) < max_new:
        mb_offset = int(cat_cp.get("musicbrainzOffset") or 0) if mode == "deep" else 0
        mb_items, next_mb_offset = fetch_musicbrainz_releases(
            category, year_from, year_to, mb_offset, min(50, max(20, max_new)), sources_cfg
        )
        raw_candidates.extend(mb_items)
        if mode == "deep":
            cat_cp["musicbrainzOffset"] = next_mb_offset

    # Process candidates with deduplication & optional Deezer audio verification
    for cand in raw_candidates:
        if stats["added"] >= max_new:
            break
        stats["checked"] += 1
        title = str(cand.get("title") or "").strip()
        artist = str(cand.get("artist") or "").strip()
        if not title or not artist:
            stats["invalid"] += 1
            continue
        if category == "kpop" and BAD_COVER_ARTIST_RE.search(artist):
            stats["invalid"] += 1
            continue

        sk = song_key(title, artist)
        rid = cand.get("recordingId")
        if sk in keys or (rid and str(rid) in rec_ids):
            stats["duplicates"] += 1
            continue

        audio_info = None
        if stats["verifiedAudio"] < verify_audio_limit:
            audio_info = verify_deezer_audio(artist, title, category, sources_cfg)
            if audio_info:
                stats["verifiedAudio"] += 1

        new_track = {
            "id": f"{category}:{artist_key(artist)}|{norm_text(title)}",
            "title": title,
            "artist": artist,
            "query": f"{artist} {title}",
            "year": cand.get("year"),
            "category": category,
            "popularity": cand.get("popularity") if cand.get("popularity") in ("popular", "niche") else "popular",
            "iconic": True if (cand.get("year") and cand["year"] < 2019 and category == "kpop") else None,
            "titleTrack": None,
            "source": cand.get("source") or "auto-updater",
            "audioProvider": audio_info["audioProvider"] if audio_info else None,
            "audioId": audio_info["audioId"] if audio_info else None,
            "recordingId": rid,
            "status": "verified" if audio_info else "candidate",
        }

        tracks.append(new_track)
        keys.add(sk)
        if rid:
            rec_ids.add(str(rid))
        stats["added"] += 1

    # Incremental backfill: verify audio for unverified existing candidates
    if verify_audio_limit > stats["verifiedAudio"] and tracks:
        idx = int(cat_cp.get("deezerBackfillIndex") or 0) % len(tracks)
        checked_backfill = 0
        budget = min(40, verify_audio_limit - stats["verifiedAudio"])
        while checked_backfill < len(tracks) and budget > 0:
            t = tracks[idx]
            idx = (idx + 1) % len(tracks)
            checked_backfill += 1
            if t.get("status") == "candidate" and not t.get("audioId"):
                audio_info = verify_deezer_audio(t["artist"], t["title"], category, sources_cfg)
                budget -= 1
                if audio_info:
                    t["audioProvider"] = audio_info["audioProvider"]
                    t["audioId"] = audio_info["audioId"]
                    t["status"] = "verified"
                    stats["verifiedAudio"] += 1
        cat_cp["deezerBackfillIndex"] = idx

    # Incremental backfill: fill missing release year via iTunes Search API
    if tracks:
        y_idx = int(cat_cp.get("yearBackfillIndex") or 0) % len(tracks)
        y_checked = 0
        y_budget = 80
        while y_checked < len(tracks) and y_budget > 0:
            t = tracks[y_idx]
            y_idx = (y_idx + 1) % len(tracks)
            y_checked += 1
            if t.get("year") is None:
                found_year, is_tt = lookup_itunes_metadata(t["artist"], t["title"], category, sources_cfg)
                y_budget -= 1
                if found_year is not None:
                    t["year"] = found_year
                    if found_year < 2019 and category == "kpop" and t.get("iconic") is None:
                        t["iconic"] = True
                if is_tt is not None and t.get("titleTrack") is None:
                    t["titleTrack"] = is_tt
        cat_cp["yearBackfillIndex"] = y_idx

    cat_cp["lastCheckedYear"] = year_to
    save_checkpoints(checkpoints)
    db["tracks"] = tracks
    save_category_db(path, db)
    stats["total"] = len(tracks)
    return stats
