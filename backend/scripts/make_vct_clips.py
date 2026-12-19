import csv
import json
import sys
from pathlib import Path

CSV_PATH = Path("vct_clips_log.csv")
JSON_PATH = Path("vct_clips.json")

def parse_ts(ts: str) -> float:
    """Accepts 'MM:SS' or 'HH:MM:SS' or seconds float."""
    if ts is None or ts == "":
        return 0.0
    ts = ts.strip()
    parts = ts.split(":")
    parts = [int(p) for p in parts]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    if len(parts) == 3:
        return parts[0] * 3600 + parts[1] * 60 + parts[2]
    return float(ts)

def main():
    if not CSV_PATH.exists():
        print(f"ERROR: {CSV_PATH} not found. Create it first.")
        sys.exit(1)

    rows = []
    with open(CSV_PATH, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            rows.append(row)

    errors = []
    seen_matches = set()
    clips = []

    for i, row in enumerate(rows, start=1):
        match_id = (row.get("match_id") or row.get("match_name") or "").strip()
        kills_raw = (row.get("kills") or "0").strip()
        situation = (row.get("situation") or "").strip().lower()

        # Rule: no same match twice
        if match_id in seen_matches:
            errors.append(f"Row {i}: duplicate match '{match_id}'")
            continue
        seen_matches.add(match_id)

        # Rule: at least 1 kill, unless 1v1
        try:
            kills = int(kills_raw)
        except ValueError:
            kills = 0

        is_1v1 = situation in ("1v1", "1v1")
        if kills < 1 and not is_1v1:
            errors.append(
                f"Row {i}: '{match_id}' has {kills} kills in {situation}. "
                "Need >=1 kill (or 1v1 exception)."
            )
            continue

        # Rule: correct_answer is always choke for this batch
        correct_answer = "choke"

        start = parse_ts(row.get("start", "0"))
        prediction = parse_ts(row.get("prediction", "0"))
        end = parse_ts(row.get("end", "0"))

        if not (0 <= start < prediction < end):
            errors.append(
                f"Row {i}: '{match_id}' bad timestamps: {start} < {prediction} < {end}"
            )
            continue

        difficulty = (row.get("difficulty") or "hard").strip().lower()

        clip = {
            "clip_id": row.get("clip_id", match_id).strip(),
            "title": row.get("match_name", match_id).strip(),
            "video_file": f"media/vct/{row.get('clip_id', match_id).strip()}.mp4",
            "poster_file": f"media/vct/{row.get('clip_id', match_id).strip()}_poster.jpg",
            "start_timestamp": start,
            "prediction_timestamp": prediction,
            "end_timestamp": end,
            "correct_answer": correct_answer,
            "difficulty": difficulty,
            "context": {
                "match": row.get("match_name", "").strip(),
                "tournament": row.get("tournament", "").strip(),
                "map": row.get("map", "").strip(),
                "round": row.get("round", "").strip(),
                "player": row.get("player", "").strip(),
                "situation": situation,
                "kills": kills,
                "vod_url": row.get("vod_url", "").strip(),
                "notes": row.get("notes", "").strip(),
            },
        }
        clips.append(clip)

    if errors:
        print("VALIDATION ERRORS — fix your CSV before importing:\n")
        for e in errors:
            print(f" - {e}")
        print(f"\n{len(clips)} valid clips out of {len(rows)} rows.")
        sys.exit(1)

    with open(JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(clips, f, indent=2)

    print(f"Wrote {len(clips)} clips to {JSON_PATH}")
    print("Matches used:", len(seen_matches))

if __name__ == "__main__":
    main()