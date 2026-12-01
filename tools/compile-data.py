#!/usr/bin/env python3
"""Compile /workspace/idaho-gop-org CSVs into demo/data/data.js. Rerun anytime the org data changes."""
from __future__ import annotations

import argparse
import csv
import json
import re
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEMO = HERE.parent
DEFAULT_ORG = Path("/workspace/idaho-gop-org")
STATIC_PATH = HERE / "static-atlas.json"

ROMAN = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9, "X": 10}
TO_ROMAN = {v: k for k, v in ROMAN.items()}

# Official party region units only (not auxiliaries such as "Idaho Young Republicans Region 1")
REGION_UNIT_RE = re.compile(r"^Region\s+([IVX]+|\d+)$", re.I)
LD_UNIT_RE = re.compile(r"^(?:LD|Legislative\s+District|District)\s*(\d+)$", re.I)
COUNTY_UNIT_RE = re.compile(r"^(.+?)\s+County$", re.I)


def status_of(name: str) -> str:
    n = (name or "").strip()
    low = n.lower()
    if low in ("", "unknown", "unk"):
        return "unknown"
    if low in ("vacant", "vacancy"):
        return "vacant"
    if "not yet published" in low or low == "unpublished":
        return "unpublished"
    if low.startswith("sample ") or low == "sample name":
        return "published"  # still flagged via sample=True
    return "published"


def is_sample(name: str) -> bool:
    low = (name or "").strip().lower()
    return low.startswith("sample ") or low == "sample name"


def layer_of(level: str) -> str:
    return "elected" if level in {"statewide", "us_senate", "us_house", "state_house", "state_senate"} else "party"


def parse_region_number(unit: str) -> int | None:
    m = REGION_UNIT_RE.match((unit or "").strip())
    if not m:
        return None
    token = m.group(1).upper()
    if token.isdigit():
        n = int(token)
        return n if 1 <= n <= 10 else None
    return ROMAN.get(token)


def parse_district(unit: str) -> int | None:
    m = LD_UNIT_RE.match((unit or "").strip())
    if not m:
        return None
    n = int(m.group(1))
    return n if 1 <= n <= 35 else None


def parse_county(unit: str) -> str | None:
    m = COUNTY_UNIT_RE.match((unit or "").strip())
    return m.group(1).strip() if m else None


def load_regions(path: Path) -> list[dict]:
    rows = list(csv.DictReader(path.open(newline="", encoding="utf-8")))
    regions = []
    for r in rows:
        n = int(r["region_number"])
        counties = [c.strip() for c in r["counties"].split(",") if c.strip()]
        regions.append({
            "number": n,
            "roman": TO_ROMAN.get(n, str(n)),
            "id": f"region-{n}",
            "name": f"Region {TO_ROMAN.get(n, n)}",
            "counties": counties,
            "chair": (r.get("region_chair") or "").strip() or None,
            "source": (r.get("source") or "").strip() or None,
        })
    regions.sort(key=lambda x: x["number"])
    return regions


def compile_people(path: Path, county_to_region: dict[str, int]) -> list[dict]:
    people = []
    for i, row in enumerate(csv.DictReader(path.open(newline="", encoding="utf-8")), start=1):
        level = (row.get("level") or "").strip()
        unit = (row.get("unit") or "").strip()
        role = (row.get("role") or "").strip()
        name = (row.get("name") or "").strip()
        status = status_of(name)
        sample = is_sample(name)
        region_number = parse_region_number(unit) if level == "region" else None
        district = parse_district(unit) if level in {"legislative_district", "state_house", "state_senate"} else None
        county = parse_county(unit) if level in {"county", "precinct"} else None
        if county and not region_number:
            region_number = county_to_region.get(county)
        rec = {
            "id": f"p{i:04d}",
            "level": level,
            "unit": unit,
            "role": role,
            "name": name,
            "start_date": (row.get("start_date") or "").strip(),
            "source_url": (row.get("source_url") or "").strip(),
            "as_of_date": (row.get("as_of_date") or "").strip(),
            "notes": (row.get("notes") or "").strip(),
            "sample": sample,
            "status": status,
            "layer": layer_of(level),
            "region_number": region_number,
            "region": f"Region {TO_ROMAN[region_number]}" if region_number else None,
            "county": county,
            "district": district,
            "precinct": None,
            "office": role,
            "source_file": "people.csv",
        }
        people.append(rec)
    return people


def build_counties(regions: list[dict], people: list[dict], overlaps: dict) -> list[dict]:
    published = {p["county"] for p in people if p["level"] == "county" and p["status"] == "published" and p["county"]}
    out = []
    for r in regions:
        for name in r["counties"]:
            out.append({
                "name": name,
                "id": "county-" + name.lower().replace(" ", "-"),
                "region_number": r["number"],
                "region": r["name"],
                "districts": overlaps.get(name, []),
                "officers_published": name in published,
            })
    out.sort(key=lambda c: c["name"])
    return out



def load_cities(static):
    atlas_path = HERE / "cities-atlas.json"
    if atlas_path.exists():
        atlas = json.loads(atlas_path.read_text())
        cities = atlas.get("cities") or []
        meta = atlas.get("source") or {}
        return cities, meta
    return static.get("cities") or [], {}

def main() -> None:
    ap = argparse.ArgumentParser(description="Compile Idaho GOP org CSVs into demo data.js")
    ap.add_argument("--org", type=Path, default=DEFAULT_ORG)
    ap.add_argument("--out", type=Path, default=DEMO / "data" / "data.js")
    args = ap.parse_args()

    static = json.loads(STATIC_PATH.read_text())
    cities, cities_source = load_cities(static)
    regions = load_regions(args.org / "regions.csv")
    county_to_region = {c: r["number"] for r in regions for c in r["counties"]}
    people = compile_people(args.org / "people.csv", county_to_region)
    counties = build_counties(regions, people, static.get("county_districts") or {})

    # Attach region_number to county people already done; districts stay as static (Census overlap).
    payload = {
        "meta": {
            "as_of": date.today().isoformat(),
            "source_folder": str(args.org),
            "people_rows": len(people),
            "terrain": "Locally rendered hillshade from CGIAR-CSI SRTM v4.1 (90 m), derived from NASA SRTM (public domain). Attribution: Jarvis, Reuter, Nelson, Guevara, 2008, CGIAR-CSI.",
            "hydro": "Natural Earth 10m rivers and lakes (public domain).",
            "boundaries": "U.S. Census Bureau 2023 cartographic boundary files (counties 20m, Idaho sldl 500k, public domain).",
            "geocoder": "U.S. Census Bureau Geocoder (no API key), with Nominatim as a live fallback. Offline samples stored 2026-11-30.",
            "disclaimer": "Independent public directory. Not an official website of the State of Idaho or the Idaho Republican Party.",
            "cities": cities_source,
        },
        "bounds": static["bounds"],
        "regions": regions,
        "counties": counties,
        "districts": static["districts"],
        "people": people,
        "samples": static["samples"],
        "cities": cities,
        "peaks": static["peaks"],
        "ranges": static["ranges"],
        "hydroLabels": static["hydroLabels"],
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text("window.IDGOP = " + json.dumps(payload, separators=(",", ":")) + ";\n", encoding="utf-8")
    n_pub = sum(1 for p in people if p["status"] == "published" and not p["sample"])
    print(f"wrote {args.out} ({args.out.stat().st_size} bytes)")
    print(f"people={len(people)} published={n_pub} unknown={sum(1 for p in people if p['status']=='unknown')} vacant={sum(1 for p in people if p['status']=='vacant')} counties={len(counties)} regions={len(regions)}")


if __name__ == "__main__":
    main()
