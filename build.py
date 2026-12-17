"""Refresh the static dashboard. Only weekly aggregates leave SQLite."""
import json
import sqlite3
from ingest import DB, ROOT, ingest


def summarize(db):
    db.row_factory = sqlite3.Row
    db.executescript((ROOT / "weekly.sql").read_text(encoding="utf-8"))
    series = {}
    keyed = {}
    for row in db.execute("SELECT * FROM weekly ORDER BY region,wk"):
        d = dict(row)
        region = d.pop("region")
        d["items"] = []
        keyed[region, d["wk"]] = d
        series.setdefault(region, []).append(d)
    sums = {}
    for row in db.execute("SELECT * FROM drivers ORDER BY region,wk,impact"):
        key = row["region"], row["wk"]
        d = keyed.get(key)
        if not d or d["net"] is None:
            continue
        sums[key] = sums.get(key, 0) + row["delta"]
        if (row["impact"] <= 5 and d["previous"] is not None) or (
                row["reversal"] == 1 and row["cancels"] > 0):
            d["items"].append({k: row[k] for k in ("sku","gross","cancels","previous","delta")})
    for key, d in keyed.items():
        if d["net"] is None:
            continue
        if d["net"] != d["gross"] - d["cancels"] or d["repeaters"] > d["buyers"]:
            raise ValueError(f"Invalid totals for {key}")
        if d["previous"] is not None and sums.get(key, 0) != d["net"] - d["previous"]:
            raise ValueError(f"SKU totals disagree for {key}")
    return series


def main():
    if not DB.exists():
        ingest()
    with sqlite3.connect(DB) as db:
        series = summarize(db)
    payload = json.dumps(series, separators=(",", ":"), allow_nan=False)
    (ROOT / "docs").mkdir(exist_ok=True)
    (ROOT / "docs/data.js").write_text("const REPORT = " + payload + ";\n", encoding="utf-8")
    print(f"Exported {len(series['All'])} calendar weeks for {len(series)} scopes.")


if __name__ == "__main__":
    main()
