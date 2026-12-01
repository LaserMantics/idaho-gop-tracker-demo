# Idaho Terrain Portal (demo)

An independent public directory of Idaho Republican Party structure, shown on a hypsometric relief map of the state. Search an address, city, or county to see region officers, county central committee officers, legislative district committees, and Republican legislators — each with a source link and an as-of date. Unknown or vacant seats are labeled, never guessed.

This is a **demo**, not the finished product, and **not an official website of the State of Idaho or the Idaho Republican Party**.

Live preview (Cloudflare Pages) will be added once Cloudflare login on this machine is renewed. Until then, open `index.html` over a local static server:

```bash
python3 -m http.server 8788 --directory .
# then visit http://127.0.0.1:8788/
```

## What you can do

- Pan and zoom the map (pinch-zoom on a phone; click a county, district, or city to fly to it). A **Cities** layer (on by default) labels major incorporated places, with Boise marked as the capital. Smaller cities appear as you zoom in so labels do not pile up.
- Toggle layers: counties, legislative districts, party regions, rivers and lakes, peaks and ranges.
- Search an address, a city (Boise), or a county (Ada County). Offline sample places (State Capitol and several courthouses) work without a network. Live lookup tries the U.S. Census Bureau Geocoder (JSON, then JSONP) and falls back to OpenStreetMap Nominatim; if all fail, the page says so and the samples still work.
- On a wide screen the layers and contacts sit in side docks over the map. On a narrow screen the map stays full width and a bottom sheet holds **Layers** and **Contacts** tabs (44px tap targets, no horizontal scroll).

## Refreshing the roster

Roster data is compiled from [`/workspace/idaho-gop-org/`](https://github.com/) `people.csv` and `regions.csv` (plus a small static atlas file for map samples, cities, peaks, and Census county–district overlaps):

```bash
python3 tools/compile-data.py --org /path/to/idaho-gop-org
```

That writes `data/data.js`. Real names come only from those CSVs, with their `source_url` and `as_of_date`.

## Data sources and licenses

- **Terrain.** Locally rendered shaded relief and hypsometric tints from **CGIAR-CSI SRTM v4.1** (90 m), itself derived from the **NASA Shuttle Radar Topography Mission**. NASA SRTM is public domain. CGIAR-CSI requests attribution: Jarvis A., H.I. Reuter, A. Nelson, E. Guevara, 2008, Hole-filled SRTM for the globe Version 4, available from the CGIAR-CSI SRTM 90m Database.
- **Hydrography.** [Natural Earth](https://www.naturalearthdata.com/) 10m rivers and lakes (public domain).
- **Cities.** Coordinates from the [U.S. Census Bureau 2026 Gazetteer of Incorporated Places](https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2026_Gazetteer/) (`INTPTLAT` / `INTPTLONG`). Populations from the Census Bureau’s [Vintage 2025 subcounty estimates](https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025.csv) (`POPESTIMATE2025`). Public domain. The map includes every incorporated Idaho city of 5,000 or more people (36 places) plus Salmon, a regional hub and Lemhi County seat under that threshold — 37 cities in all.
- **Boundaries.** U.S. Census Bureau 2023 cartographic boundary files (counties at 20 m, Idaho state legislative districts at 500k, simplified). Public domain.
- **Geocoder.** [U.S. Census Bureau Geocoder](https://geocoding.geo.census.gov/) (`Public_AR_Current` / `Current_Current`), no API key, with [Nominatim](https://nominatim.org/) as a live fallback. Eight public-building sample points were stored 30 November 2026 (America/Boise).
- **Party roster.** Compiled from the Idaho GOP structure research folder (`people.csv`, `regions.csv`). This site does not speak for the party.

## Layout screenshots

| | |
|---|---|
| Desktop (1440) | [shots/desktop.jpg](shots/desktop.jpg) |
| Desktop, Capitol search | [shots/desktop-search.jpg](shots/desktop-search.jpg) |
| Mobile (390) | [shots/mobile.jpg](shots/mobile.jpg) |
| Mobile, Capitol search | [shots/mobile-search.jpg](shots/mobile-search.jpg) |

Also: [shots/tablet-1024.jpg](shots/tablet-1024.jpg), [shots/tablet-768.jpg](shots/tablet-768.jpg), [shots/cities-desktop.jpg](shots/cities-desktop.jpg), [shots/cities-768.jpg](shots/cities-768.jpg), [shots/cities-mobile.jpg](shots/cities-mobile.jpg), [shots/cities-desktop-click.jpg](shots/cities-desktop-click.jpg).

## Deploy (Cloudflare Pages)

Once `wrangler login` has succeeded on this machine:

```bash
npx wrangler pages project create idaho-gop-tracker-demo --production-branch main
npx wrangler pages deploy . --project-name idaho-gop-tracker-demo --branch main
```

The stored Cloudflare OAuth session used for earlier Pages deploys (for example gemstatephotos) has expired and cannot be refreshed non-interactively. A browser `wrangler login` is required before this demo can be hosted.
