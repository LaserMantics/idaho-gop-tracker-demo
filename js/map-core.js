/* Shared atlas engine for round-2 concepts: terrain, layers, zoom, address search, local contacts. */
(function (global) {
  const BOUNDS = IDGOP.bounds;
  const SW = [BOUNDS.south, BOUNDS.west];
  const NE = [BOUNDS.north, BOUNDS.east];
  const IDAHO_SW = [41.99, -117.25];
  const IDAHO_NE = [49.01, -111.04];

  function formatDate(iso) {
    if (!iso || iso === "unknown") return "Unknown";
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return iso;
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    return months[+m[2] - 1] + " " + (+m[3]) + ", " + m[1];
  }

  function displayName(p) {
    if (p.status === "vacant") return "Vacant";
    if (p.status === "unknown" || !p.name) return "Unknown";
    if (p.status === "unpublished") return "Not yet published";
    return p.name;
  }

  function sourceLabel(p) {
    if (!p || !p.source_url) return "No source URL in the dataset";
    try { return new URL(p.source_url).hostname.replace(/^www\./, ""); }
    catch (e) { return p.source_url; }
  }

  function sourceLink(p) {
    if (!p) return "—";
    if (!p.source_url) return sourceLabel(p) + " · As of " + formatDate(p.as_of_date);
    return '<a href="' + p.source_url + '" target="_blank" rel="noopener noreferrer">' + sourceLabel(p) + "</a> · As of " + formatDate(p.as_of_date);
  }

  function statusBadge(p) {
    if (!p) return "";
    if (p.status === "vacant") return ' <span class="badge badge-vacant">Vacant</span>';
    if (p.status === "unknown") return ' <span class="badge badge-unknown">Unknown</span>';
    if (p.status === "unpublished") return ' <span class="badge badge-unpub">Unpublished</span>';
    if (p.sample) return ' <span class="badge badge-sample">Sample</span>';
    return "";
  }

  function countyByName(name) {
    if (!name) return null;
    const n = name.replace(/\s+County$/i, "").trim();
    return IDGOP.counties.find((c) => c.name.toLowerCase() === n.toLowerCase()) || null;
  }

  function peopleWhere(pred) {
    return IDGOP.people.filter(pred);
  }

  function chairOf(list) {
    return list.find((p) => /^chair$/i.test(p.role) || p.role === "Region Chair" || p.role === "County Chair") || list[0] || null;
  }

  /* Ray-casting point in polygon / multipolygon. coord = [lon, lat] */
  function pointInRing(lon, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1];
      const xj = ring[j][0], yj = ring[j][1];
      const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }
  function pointInGeom(lon, lat, geom) {
    if (!geom) return false;
    if (geom.type === "Polygon") {
      if (!pointInRing(lon, lat, geom.coordinates[0])) return false;
      for (let k = 1; k < geom.coordinates.length; k++) {
        if (pointInRing(lon, lat, geom.coordinates[k])) return false;
      }
      return true;
    }
    if (geom.type === "MultiPolygon") {
      return geom.coordinates.some((poly) => {
        if (!pointInRing(lon, lat, poly[0])) return false;
        for (let k = 1; k < poly.length; k++) {
          if (pointInRing(lon, lat, poly[k])) return false;
        }
        return true;
      });
    }
    return false;
  }

  function locatePoint(lat, lon) {
    let county = null, district = null;
    (GEO_COUNTIES.features || []).forEach((ft) => {
      if (pointInGeom(lon, lat, ft.geometry)) county = ft.properties.name;
    });
    (GEO_DISTRICTS.features || []).forEach((ft) => {
      if (pointInGeom(lon, lat, ft.geometry)) district = parseInt(ft.properties.district, 10);
    });
    const info = countyByName(county);
    return {
      lat, lon,
      county,
      district,
      region_number: info ? info.region_number : null,
      region: info ? info.region : null,
    };
  }

  function contactsFor(place) {
    const county = place.county;
    const district = place.district;
    const rnum = place.region_number || (countyByName(county) || {}).region_number;
    const regionOfficers = rnum ? peopleWhere((p) => p.level === "region" && p.region_number === rnum && /^Region\s+[IVX]+$/i.test(p.unit)) : [];
    const countyOfficers = county
      ? peopleWhere((p) => p.level === "county" && p.county === county && p.role.indexOf("Precinct") === -1)
      : [];
    const districtOfficers = district
      ? peopleWhere((p) => p.level === "legislative_district" && p.district === district)
      : [];
    const senators = district
      ? peopleWhere((p) => p.level === "state_senate" && p.district === district)
      : [];
    const reps = district
      ? peopleWhere((p) => p.level === "state_house" && p.district === district)
      : [];
    const precincts = county
      ? peopleWhere((p) => (p.level === "precinct" || p.role.indexOf("Precinct") !== -1) && p.county === county)
      : [];
    const statewide = peopleWhere((p) => p.level === "statewide" || p.level === "us_senate" || p.level === "us_house");
    return { rnum, regionOfficers, countyOfficers, districtOfficers, senators, reps, precincts, statewide };
  }

  function personLine(p) {
    if (!p) {
      return '<li class="person unpublished"><span class="who">Not yet published</span><span class="src">No source in the dataset yet</span></li>';
    }
    return (
      '<li class="person status-' + p.status + '">' +
      '<span class="role">' + p.role + "</span>" +
      '<span class="who">' + displayName(p) + statusBadge(p) + "</span>" +
      '<span class="src">' + sourceLink(p) + "</span>" +
      "</li>"
    );
  }

  function section(title, rows, emptyNote) {
    let body;
    if (rows && rows.length) body = "<ul class='plist'>" + rows.map(personLine).join("") + "</ul>";
    else body = "<p class='empty'>" + (emptyNote || "Not yet published in the shared dataset.") + "</p>";
    return "<section class='contact-sec'><h3>" + title + "</h3>" + body + "</section>";
  }

  function renderPanel(place, opts) {
    const c = contactsFor(place);
    const countyTitle = place.county ? place.county + " County" : "County not identified";
    const distTitle = place.district ? "Legislative District " + place.district : "Legislative district not identified";
    const regionTitle = c.rnum ? "Region " + (IDGOP.regions.find((r) => r.number === c.rnum) || {}).roman : "Region not identified";
    const locBits = [];
    if (place.label) locBits.push(place.label);
    if (place.address) locBits.push(place.address);
    if (place.lat != null) locBits.push(place.lat.toFixed(5) + ", " + place.lon.toFixed(5));
    const loc = locBits.join(" · ");

    let precinctNote;
    if (!place.county) {
      precinctNote = "<p class='empty'>A county is needed before a precinct can be identified.</p>";
    } else if (!c.precincts.length) {
      precinctNote = "<p class='empty'>Precinct committeemen for " + place.county + " County have not been compiled in the dataset yet.</p>";
    } else if (!place.precinct) {
      precinctNote =
        "<p class='empty'>" +
        place.county + " County has " + c.precincts.length +
        " precinct committeeman record" + (c.precincts.length === 1 ? "" : "s") +
        " in the dataset. This preview cannot yet assign an address to a precinct (precinct boundaries are not loaded).</p>";
    } else {
      const mine = c.precincts.filter((p) => String(p.precinct) === String(place.precinct));
      precinctNote = "<ul class='plist'>" + (mine.length ? mine : c.precincts.slice(0, 1)).map(personLine).join("") + "</ul>";
    }

    return (
      '<div class="place-head">' +
      "<h2>Your local party contacts</h2>" +
      (loc ? "<p class='place-loc'>" + loc + "</p>" : "") +
      "<p class='place-geo'>" + countyTitle + " · " + distTitle + " · " + regionTitle + "</p>" +
      "</div>" +
      section(regionTitle + " officers", c.regionOfficers, "Region officers are not yet in the dataset.") +
      section(countyTitle + " Central Committee", c.countyOfficers, "County central committee officers for this county have not been compiled yet.") +
      section(distTitle + " committee", c.districtOfficers, "Legislative district committee officers have not been compiled yet.") +
      section("State Senator, " + (place.district ? "LD " + place.district : "district unknown"), c.senators.filter((p) => p.role === "State Senator" || /Pro Tempore|Majority|Caucus/i.test(p.role) === false || p.role === "State Senator").length ? c.senators.filter((p) => p.role === "State Senator") : c.senators, "No Republican senator for this district is in the dataset.") +
      section("State Representatives, " + (place.district ? "LD " + place.district : "district unknown"), c.reps.filter((p) => /Representative/.test(p.role)), "No Republican representatives for this district are in the dataset.") +
      "<section class='contact-sec'><h3>Precinct committeeman</h3>" + precinctNote + "</section>" +
      (opts && opts.showStatewide
        ? section("Statewide elected Republicans (context)", c.statewide, "")
        : "<p class='muted footnote'>Elected Republicans are listed as a separate layer from party committee offices. Statewide and congressional names are in the dataset and can be shown from the records list.</p>")
    );
  }

  function parseCensusMatch(json) {
    const matches = (((json || {}).result) || {}).addressMatches || [];
    if (!matches.length) return null;
    const m = matches[0];
    const lon = m.coordinates && m.coordinates.x;
    const lat = m.coordinates && m.coordinates.y;
    const geogs = m.geographies || {};
    const counties = geogs["Counties"] || [];
    const sldl = geogs["2026 State Legislative Districts - Lower"] || geogs["2024 State Legislative Districts - Lower"] || geogs["118th State Legislative Districts - Lower"] || [];
    let county = counties[0] && (counties[0].NAME || counties[0].BASENAME);
    if (county) county = county.replace(/\s+County$/i, "");
    let district = null;
    const s = sldl[0] || {};
    const raw = s.BASENAME || s.NAME || s.SLDLST || "";
    const mm = String(raw).match(/(\d+)/);
    if (mm) district = +mm[1];
    return {
      label: m.matchedAddress || m.matchedAddress,
      address: m.matchedAddress,
      lat, lon, county, district,
      source: "U.S. Census Bureau Geocoder",
    };
  }

  function normalize(s) {
    return (s || "").toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9]+/g, " ").trim();
  }

  function searchOffline(q) {
    const nq = normalize(q);
    if (!nq) return null;
    // exact-ish sample address or label
    for (const s of IDGOP.samples) {
      const hay = normalize(s.label + " " + s.address + " " + s.id);
      if (hay.indexOf(nq) !== -1 || nq.indexOf(normalize(s.address).slice(0, 18)) !== -1) {
        return Object.assign({ kind: "address" }, s);
      }
    }
    // city
    const city = IDGOP.cities.find((c) => nq === normalize(c.name) || nq === normalize(c.name + " idaho") || nq === normalize(c.name + " id"));
    if (city) {
      const info = countyByName(city.county);
      return {
        kind: "city",
        label: city.name + ", Idaho" + (city.capital ? " (state capital)" : ""),
        county: city.county,
        region_number: info && info.region_number,
        region: info && info.region,
        lat: city.lat,
        lon: city.lon,
      };
    }
    // county
    const cty = IDGOP.counties.find((c) => nq === normalize(c.name) || nq === normalize(c.name + " county") || nq === normalize(c.name + " county idaho"));
    if (cty) {
      return { kind: "county", label: cty.name + " County", county: cty.name, region_number: cty.region_number, region: cty.region };
    }
    // district
    const dm = nq.match(/^(?:ld|legislative district|district)\s*(\d+)$/) || nq.match(/^(\d+)$/);
    if (dm && +dm[1] >= 1 && +dm[1] <= 35 && /ld|district/.test(nq)) {
      const d = +dm[1];
      return { kind: "district", label: "Legislative District " + d, district: d };
    }
    return null;
  }

  function jsonp(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      const cb = "idgop_geo_" + Date.now() + "_" + Math.floor(Math.random() * 1e6);
      const script = document.createElement("script");
      let done = false;
      const timer = setTimeout(function () {
        cleanup();
        reject(new Error("Geocoder timeout"));
      }, timeoutMs || 8000);
      function cleanup() {
        if (done) return;
        done = true;
        clearTimeout(timer);
        script.remove();
        try { delete window[cb]; } catch (e) { window[cb] = undefined; }
      }
      window[cb] = function (data) { cleanup(); resolve(data); };
      script.onerror = function () { cleanup(); reject(new Error("Geocoder JSONP failed")); };
      script.src = url + (url.indexOf("?") >= 0 ? "&" : "?") + "callback=" + encodeURIComponent(cb);
      document.head.appendChild(script);
    });
  }

  function withPip(parsed, source) {
    if (!parsed || parsed.lat == null) throw new Error("No match");
    const pip = locatePoint(parsed.lat, parsed.lon);
    if (!pip.county && !parsed.county) throw new Error("Not in Idaho");
    return Object.assign({ kind: "address", source: source }, parsed, {
      county: pip.county || parsed.county,
      district: pip.district || parsed.district,
      region_number: pip.region_number,
      region: pip.region,
    });
  }

  async function searchCensusFetch(q) {
    const url =
      "https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress?address=" +
      encodeURIComponent(q) +
      "&benchmark=Public_AR_Current&vintage=Current_Current&format=json";
    const resp = await fetch(url);
    if (!resp.ok) throw new Error("Geocoder HTTP " + resp.status);
    return withPip(parseCensusMatch(await resp.json()), "U.S. Census Bureau Geocoder");
  }

  async function searchCensusJsonp(q) {
    const url =
      "https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress?address=" +
      encodeURIComponent(q) +
      "&benchmark=Public_AR_Current&vintage=Current_Current&format=jsonp";
    return withPip(parseCensusMatch(await jsonp(url, 8000)), "U.S. Census Bureau Geocoder");
  }

  async function searchNominatim(q) {
    const url =
      "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&countrycodes=us&q=" +
      encodeURIComponent(q);
    const resp = await fetch(url, { headers: { Accept: "application/json" } });
    if (!resp.ok) throw new Error("Nominatim HTTP " + resp.status);
    const rows = await resp.json();
    const hit = rows && rows[0];
    if (!hit) throw new Error("No match");
    const addr = hit.address || {};
    const state = (addr.state || "").toLowerCase();
    if (state && state !== "idaho") throw new Error("Not in Idaho");
    const lat = parseFloat(hit.lat);
    const lon = parseFloat(hit.lon);
    let county = addr.county ? String(addr.county).replace(/\s+County$/i, "") : null;
    return withPip({
      label: hit.display_name,
      address: hit.display_name,
      lat: lat,
      lon: lon,
      county: county,
      district: null,
    }, "OpenStreetMap Nominatim");
  }

  async function searchLive(q) {
    const errors = [];
    const attempts = [searchCensusFetch, searchCensusJsonp, searchNominatim];
    for (let i = 0; i < attempts.length; i++) {
      try {
        return await attempts[i](q);
      } catch (err) {
        errors.push(err);
      }
    }
    throw errors[errors.length - 1] || new Error("No match");
  }

  const NEIGHBORS = [
    { name: "WASHINGTON", lat: 46.9, lon: -118.45 },
        { name: "OREGON", lat: 43.6, lon: -118.4 },
    { name: "NEVADA", lat: 41.85, lon: -116.55 },
    { name: "UTAH", lat: 41.85, lon: -113.15 },
    { name: "WYOMING", lat: 43.0, lon: -110.6 },
    { name: "MONTANA", lat: 44.85, lon: -111.15 },
    { name: "MONTANA", lat: 47.6, lon: -113.9 },
  ];

  function init(opts) {
    let refreshCities = function () {};
    const map = L.map(opts.mapEl, {
      zoomControl: false,
      minZoom: 5,
      maxZoom: 12,
      zoomSnap: 0,
      zoomDelta: 0.5,
      maxBounds: [[32, -128], [58, -100]],
      maxBoundsViscosity: 0.2,
      attributionControl: true,
      keyboard: true,
    });
    // Initialize a view immediately so the map becomes ready and overlays attach.
    // A later refit zooms to Idaho once the flex layout has a real size.
    map.setView([45.3, -114.5], 6, { animate: false });
    L.control.zoom({ position: opts.zoomPosition || "topleft" }).addTo(map);
    L.control.scale({ imperial: true, metric: true, position: "bottomleft" }).addTo(map);
    map.attributionControl.setPrefix("");
    map.attributionControl.addAttribution(opts.attribution || "Terrain: CGIAR-CSI SRTM v4.1 (NASA SRTM). Boundaries: U.S. Census Bureau 2023. Hydrography: Natural Earth. Geocoder: U.S. Census Bureau. Cities: U.S. Census Bureau Gazetteer 2026 and Vintage 2025 estimates.");

    L.imageOverlay(opts.terrainUrl, [SW, NE], { opacity: 1, interactive: false, zIndex: 1, className: "terrain-overlay" }).addTo(map);

    function refit() {
      map.invalidateSize({ animate: false });
      const size = map.getSize();
      if (size.x < 50 || size.y < 50) return;
      let padL, padR, padT, padB;
      if (typeof opts.getPadding === "function") {
        const custom = opts.getPadding(size) || {};
        padL = custom.padL; padR = custom.padR; padT = custom.padT; padB = custom.padB;
      }
      if (padL == null) {
        const narrow = size.x < 800;
        padL = narrow ? 12 : (opts.padLeft || 24);
        padR = narrow ? 12 : (opts.padRight || 24);
        padT = narrow ? 12 : (opts.padTop || 24);
        padB = narrow ? 40 : (opts.padBottom || 52);
      }
      // Leaflet cannot fit bounds if padding eats the whole map, but a
      // bottom sheet can legitimately cover more than 20% of the height.
      const maxL = Math.max(8, Math.floor(size.x * 0.45));
      const maxR = Math.max(8, Math.floor(size.x * 0.48));
      const maxT = Math.max(8, Math.floor(size.y * 0.25));
      const maxB = Math.max(8, Math.floor(size.y * 0.62));
      padL = Math.min(padL, maxL);
      padR = Math.min(padR, maxR);
      padT = Math.min(padT, maxT);
      padB = Math.min(padB, maxB);
      if (padL + padR > size.x - 80) {
        const scale = (size.x - 80) / (padL + padR);
        padL = Math.floor(padL * scale);
        padR = Math.floor(padR * scale);
      }
      if (padT + padB > size.y - 80) {
        padB = Math.max(8, size.y - 80 - padT);
      }
      const bounds = L.latLngBounds(IDAHO_SW, IDAHO_NE);
      let zoom = map.getBoundsZoom(bounds, false, L.point(padL + padR, padT + padB));
      zoom = Math.min(Math.max(zoom, map.getMinZoom()), 11);
      const idahoCenter = bounds.getCenter();
      const targetPx = L.point((padL + size.x - padR) / 2, (padT + size.y - padB) / 2);
      const viewCenterPx = L.point(size.x / 2, size.y / 2);
      const projected = map.project(idahoCenter, zoom).subtract(targetPx).add(viewCenterPx);
      const newCenter = map.unproject(projected, zoom);
      if (typeof map.stop === "function") map.stop();
      map.setView(newCenter, zoom, { animate: false });
      refreshCities();
    }
    function zoomClass() {
      const c = map.getContainer();
      c.classList.toggle("z-low", map.getZoom() < 7.4);
    }
    map.on("zoomend", zoomClass);
    refit();
    zoomClass();
    map.whenReady(function () {
      requestAnimationFrame(refit);
      setTimeout(refit, 120);
      setTimeout(refit, 400);
    });
    let resizeTimer;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        map.invalidateSize({ animate: false });
        refit();
      }, 150);
    });

    const styles = Object.assign({
      county: { color: "#3a2c1a", weight: 0.8, opacity: 0.7, fillColor: "#d9c9a0", fillOpacity: 0.05 },
      countyHover: { weight: 2, color: "#8a1e1e", fillOpacity: 0.12 },
      countySelected: { weight: 2.4, color: "#8a1e1e", fillColor: "#e6c26a", fillOpacity: 0.18 },
      district: { color: "#1e3f66", weight: 1, opacity: 0.85, fillColor: "#4a6fa5", fillOpacity: 0.06, dashArray: "4 3" },
      districtHover: { weight: 2.2, fillOpacity: 0.14, dashArray: null },
      districtSelected: { weight: 2.5, color: "#0b3a82", fillColor: "#d2b15a", fillOpacity: 0.16, dashArray: null },
      region: { color: "#5a3a10", weight: 2, opacity: 0.85, fillOpacity: 0, fill: false },
      hydroRiver: { color: "#5a7a88", weight: 1.1, opacity: 0.85 },
      hydroLake: { color: "#6a8a90", weight: 0.6, fillColor: "#8aa8b0", fillOpacity: 0.35 },
    }, opts.styles || {});

    const hydroLayer = L.geoJSON(GEO_HYDRO, {
      style(ft) {
        return ft.properties.kind === "lake" ? styles.hydroLake : styles.hydroRiver;
      },
      interactive: false,
    });

    function bindHover(layer, nameFn) {
      layer.on("mouseover", function (e) {
        const l = e.target;
        if (!l._selected) l.setStyle(l._hoverStyle);
        const tip = nameFn(l.feature.properties);
        l.bindTooltip(tip, { sticky: true, opacity: 0.95, className: "atlas-tip" }).openTooltip(e.latlng);
      });
      layer.on("mouseout", function (e) {
        const l = e.target;
        if (!l._selected) l.setStyle(l._baseStyle);
        l.closeTooltip();
      });
    }

    const countyLayer = L.geoJSON(GEO_COUNTIES, {
      style: styles.county,
      onEachFeature(ft, layer) {
        layer._baseStyle = styles.county;
        layer._hoverStyle = styles.countyHover;
        layer._selStyle = styles.countySelected;
        bindHover(layer, (p) => p.name + " County · " + (p.region || ""));
        layer.on("click", function () {
          selectPlace({ kind: "county", county: ft.properties.name, label: ft.properties.name + " County", region: ft.properties.region, region_number: ft.properties.region_number }, layer);
        });
      },
    });

    const districtLayer = L.geoJSON(GEO_DISTRICTS, {
      style: styles.district,
      onEachFeature(ft, layer) {
        layer._baseStyle = styles.district;
        layer._hoverStyle = styles.districtHover;
        layer._selStyle = styles.districtSelected;
        bindHover(layer, (p) => "Legislative District " + p.district);
        layer.on("click", function () {
          const n = parseInt(ft.properties.district, 10);
          selectPlace({ kind: "district", district: n, label: "Legislative District " + n }, layer);
        });
      },
    });

    const regionLayer = L.geoJSON(GEO_REGIONS, {
      style: styles.region,
      interactive: false,
      onEachFeature(ft, layer) {
        layer.bindTooltip("Region " + ft.properties.roman, { sticky: true, className: "atlas-tip", opacity: 0.9 });
      },
    });

    const peakLayer = L.layerGroup();
    IDGOP.peaks.forEach((pk) => {
      const mk = L.circleMarker([pk.lat, pk.lon], {
        radius: 3, color: "transparent", fillColor: opts.peakColor || "#2a2118", fillOpacity: 0.95, weight: 0, interactive: false,
      });
      const lab = L.marker([pk.lat, pk.lon], {
        interactive: false,
        icon: L.divIcon({ className: "peak-label", html: "<span>" + pk.name + "</span><i>" + pk.elev_ft.toLocaleString() + " ft</i>", iconSize: [0, 0] }),
      });
      peakLayer.addLayer(mk);
      peakLayer.addLayer(lab);
    });
    IDGOP.ranges.forEach((rg) => {
      peakLayer.addLayer(L.marker([rg.lat, rg.lon], {
        interactive: false,
        icon: L.divIcon({ className: "range-label", html: "<span>" + rg.name + "</span>", iconSize: [0, 0] }),
      }));
    });
    // hydro labels (subset)
    const hydroLabels = JSON.parse(document.getElementById("hydro-labels-data") ? document.getElementById("hydro-labels-data").textContent : "null") || [];
    // fallback from IDGOP if we attach them
    const labels = IDGOP.hydroLabels || hydroLabels;
    labels.forEach((lb) => {
      if (lb.lat < 41.7 || lb.lat > 49.2 || lb.lon < -117.9 || lb.lon > -110.5) return;
      peakLayer.addLayer(L.marker([lb.lat, lb.lon], {
        interactive: false,
        icon: L.divIcon({ className: "hydro-label hydro-label-" + lb.kind, html: "<span>" + lb.name + "</span>", iconSize: [0, 0] }),
      }));
    });

    const cityLayer = L.layerGroup();
    const cityRecords = (IDGOP.cities || []).filter(function (c) { return c.lat != null && c.lon != null; });
    const STAR_SVG = '<svg class="city-star" viewBox="0 0 12 12" aria-hidden="true"><polygon points="6,0.6 7.5,4.4 11.6,4.6 8.5,7.3 9.4,11.3 6,9.2 2.6,11.3 3.5,7.3 0.4,4.6 4.5,4.4"/></svg>';
    const cityMarkers = cityRecords.map(function (city) {
      const isCapital = !!city.capital;
      const cls = "city-label city-tier-" + (city.tier || 4) + (isCapital ? " is-capital" : "");
      const mark = isCapital ? STAR_SVG : '<i class="city-dot" aria-hidden="true"></i>';
      const marker = L.marker([city.lat, city.lon], {
        interactive: true,
        keyboard: true,
        zIndexOffset: isCapital ? 800 : 400 - (city.tier || 4) * 20,
        icon: L.divIcon({
          className: cls,
          html: '<button type="button" class="city-btn" aria-label="' + city.name + (isCapital ? ", Idaho state capital" : "") + '">' + mark + '<span class="city-name">' + city.name + "</span></button>",
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
      });
      marker.city = city;
      marker.on("click", function () {
        selectPlace({
          kind: "city",
          label: city.name + ", Idaho" + (isCapital ? " (state capital)" : ""),
          county: city.county,
          lat: city.lat,
          lon: city.lon,
        });
      });
      cityLayer.addLayer(marker);
      return marker;
    });

    function updateCityVisibility() {
      if (!state || !state.layers || !state.layers.cities) return;
      const zoom = map.getZoom();
      const placed = [];
      const swPt = map.latLngToLayerPoint(IDAHO_SW);
      const nePt = map.latLngToLayerPoint(IDAHO_NE);
      const minX = Math.min(swPt.x, nePt.x) + 8;
      const maxX = Math.max(swPt.x, nePt.x) - 8;
      const minY = Math.min(swPt.y, nePt.y) + 8;
      const maxY = Math.max(swPt.y, nePt.y) - 8;
      const ordered = cityMarkers.slice().sort(function (a, b) {
        const ac = a.city.capital ? 1 : 0, bc = b.city.capital ? 1 : 0;
        if (ac !== bc) return bc - ac;
        return (b.city.pop || 0) - (a.city.pop || 0);
      });
      function labelBox(pt, city, side) {
        const em = city.capital || city.tier === 1 ? 8.2 : city.tier === 2 ? 7.2 : 6.4;
        const w = Math.max(36, city.name.length * em + 22);
        const h = city.tier === 1 || city.capital ? 22 : 18;
        if (side === "left") return { x0: pt.x - w - 6, y0: pt.y - h / 2, x1: pt.x - 2, y1: pt.y + h / 2, side: side };
        if (side === "above") return { x0: pt.x - w / 2, y0: pt.y - h - 8, x1: pt.x + w / 2, y1: pt.y - 2, side: side };
        if (side === "below") return { x0: pt.x - w / 2, y0: pt.y + 2, x1: pt.x + w / 2, y1: pt.y + h + 8, side: side };
        return { x0: pt.x + 2, y0: pt.y - h / 2, x1: pt.x + w + 6, y1: pt.y + h / 2, side: "right" };
      }
      function overlaps(a, b) {
        return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
      }
      function inIdaho(b) {
        return b.x0 >= minX && b.x1 <= maxX && b.y0 >= minY && b.y1 <= maxY;
      }
      ordered.forEach(function (marker) {
        const city = marker.city;
        const minZ = city.minZoom != null ? city.minZoom : 8;
        let show = zoom + 0.05 >= minZ;
        let side = "right";
        let box = null;
        if (show) {
          const pt = map.latLngToLayerPoint([city.lat, city.lon]);
          const cands = ["right", "left", "above", "below"].map(function (s) { return labelBox(pt, city, s); });
          const open = cands.filter(function (b) {
            return !placed.some(function (p) { return overlaps(b, p.box); });
          });
          const inside = open.filter(inIdaho);
          box = inside[0] || open[0] || null;
          if (!box) show = false;
          else {
            side = box.side;
            placed.push({ box: box, city: city });
          }
        }
        const el = marker.getElement() || marker._icon;
        if (el) {
          el.classList.toggle("is-left", show && side === "left");
          el.classList.toggle("is-above", show && side === "above");
          el.classList.toggle("is-below", show && side === "below");
          el.classList.toggle("is-hidden", !show);
          el.style.display = show ? "" : "none";
          el.style.pointerEvents = show ? "auto" : "none";
        }
        marker.setOpacity(show ? 1 : 0);
      });
    }
        refreshCities = updateCityVisibility;

    if (opts.neighborLabels) {
      NEIGHBORS.forEach((n) => {
        L.marker([n.lat, n.lon], {
          interactive: false,
          icon: L.divIcon({ className: "neighbor-label", html: "<span>" + n.name + "</span>", iconSize: [0, 0] }),
        }).addTo(map);
      });
    }

    const state = {
      layers: { counties: true, districts: false, regions: true, labels: true, hydro: true, cities: true },
      selectedLayer: null,
      pin: null,
    };

    function applyLayers() {
      const add = (cond, layer) => { if (cond) { if (!map.hasLayer(layer)) layer.addTo(map); } else if (map.hasLayer(layer)) map.removeLayer(layer); };
      add(state.layers.hydro, hydroLayer);
      add(state.layers.regions, regionLayer);
      add(state.layers.counties, countyLayer);
      add(state.layers.districts, districtLayer);
      add(state.layers.labels, peakLayer);
      add(state.layers.cities, cityLayer);
      if (hydroLayer.bringToFront) hydroLayer.bringToBack();
      if (state.layers.cities) updateCityVisibility();
    }
    applyLayers();
    map.on("zoomend moveend", function () { updateCityVisibility(); });

    function clearSelected() {
      if (state.selectedLayer) {
        state.selectedLayer._selected = false;
        state.selectedLayer.setStyle(state.selectedLayer._baseStyle);
        state.selectedLayer = null;
      }
    }

    function highlight(layer) {
      clearSelected();
      if (!layer) return;
      layer._selected = true;
      layer.setStyle(layer._selStyle);
      layer.bringToFront();
      state.selectedLayer = layer;
    }

    function findLayer(kind, id) {
      let found = null;
      const group = kind === "district" ? districtLayer : countyLayer;
      group.eachLayer((ly) => {
        const p = ly.feature && ly.feature.properties;
        if (!p) return;
        if (kind === "district" && String(p.district) === String(id)) found = ly;
        if (kind === "county" && p.name === id) found = ly;
      });
      return found;
    }

    function zoomToLayer(layer) {
      if (!layer) return;
      const b = layer.getBounds();
      map.flyToBounds(b, { padding: [48, 48], duration: 0.85, maxZoom: 10 });
    }

    function setPin(lat, lon) {
      if (state.pin) map.removeLayer(state.pin);
      if (lat == null) { state.pin = null; return; }
      state.pin = L.circleMarker([lat, lon], {
        radius: 7, color: "#111", weight: 1.5, fillColor: "#e2b13c", fillOpacity: 1, className: "search-pin",
      }).addTo(map).bindTooltip("Searched location", { className: "atlas-tip" });
    }

    function showPanel(html) {
      if (!opts.panelEl) return;
      opts.panelEl.innerHTML = html;
      opts.panelEl.hidden = false;
      opts.panelEl.scrollTop = 0;
    }

    function selectPlace(place, layer) {
      const info = countyByName(place.county);
      if (info && !place.region_number) {
        place.region_number = info.region_number;
        place.region = info.region;
      }
      if (place.lat != null && (place.county == null || place.district == null)) {
        const pip = locatePoint(place.lat, place.lon);
        place.county = place.county || pip.county;
        place.district = place.district || pip.district;
        place.region_number = place.region_number || pip.region_number;
        place.region = place.region || pip.region;
      }
      if (layer) highlight(layer);
      else if (place.kind === "district" && place.district) {
        const ly = findLayer("district", place.district);
        if (ly) {
          if (!state.layers.districts) { state.layers.districts = true; applyLayers(); syncLayerToggles(); }
          highlight(ly);
          layer = ly;
        }
      } else if (place.county) {
        const ly = findLayer("county", place.county);
        if (ly) {
          if (!state.layers.counties) { state.layers.counties = true; applyLayers(); syncLayerToggles(); }
          highlight(ly);
          layer = ly;
        }
      }
      if (place.lat != null) {
        setPin(place.lat, place.lon);
        map.flyTo([place.lat, place.lon], Math.max(map.getZoom(), 9), { duration: 0.8 });
      } else if (layer) {
        setPin(null);
        zoomToLayer(layer);
      }
      showPanel(renderPanel(place, { showStatewide: false }));
      if (opts.onSelect) opts.onSelect(place);
    }

    function syncLayerToggles() {
      if (!opts.layerRoot) return;
      opts.layerRoot.querySelectorAll("[data-layer]").forEach((el) => {
        const k = el.getAttribute("data-layer");
        if (el.type === "checkbox") el.checked = !!state.layers[k];
        else el.setAttribute("aria-pressed", String(!!state.layers[k]));
      });
    }

    if (opts.layerRoot) {
      opts.layerRoot.addEventListener("change", (e) => {
        const t = e.target.closest("[data-layer]");
        if (!t || t.type !== "checkbox") return;
        state.layers[t.getAttribute("data-layer")] = t.checked;
        applyLayers();
      });
      opts.layerRoot.addEventListener("click", (e) => {
        const t = e.target.closest("button[data-layer]");
        if (!t) return;
        const k = t.getAttribute("data-layer");
        state.layers[k] = !state.layers[k];
        applyLayers();
        syncLayerToggles();
      });
      syncLayerToggles();
    }

    async function runSearch(q) {
      const query = (q || "").trim();
      if (!query) return;
      if (opts.statusEl) opts.statusEl.textContent = "Searching…";
      const local = searchOffline(query);
      if (local) {
        if (local.lat != null) {
          const pip = locatePoint(local.lat, local.lon);
          local.county = local.county || pip.county;
          local.district = local.district || pip.district;
          local.region_number = local.region_number || pip.region_number;
        }
        if (opts.statusEl) opts.statusEl.textContent = local.source ? "Matched a saved sample (Census Geocoder, 30 Nov 2026)." : "Matched a place in the directory.";
        selectPlace(local);
        return;
      }
      try {
        const live = await searchLive(query);
        if (opts.statusEl) opts.statusEl.textContent = "Matched with the U.S. Census Bureau Geocoder.";
        selectPlace(live);
      } catch (err) {
        if (opts.statusEl) {
          opts.statusEl.textContent =
            "No live geocoder match. Try a sample place, a county name (Ada County), or a city such as Boise or Coeur d\'Alene.";
        }
      }
    }

    if (opts.searchForm && opts.searchInput) {
      opts.searchForm.addEventListener("submit", (e) => {
        e.preventDefault();
        runSearch(opts.searchInput.value);
      });
    }
    if (opts.sampleRoot) {
      opts.sampleRoot.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-sample]");
        if (!btn) return;
        const s = IDGOP.samples.find((x) => x.id === btn.getAttribute("data-sample"));
        if (!s) return;
        if (opts.searchInput) opts.searchInput.value = s.address;
        runSearch(s.address);
      });
    }

    return {
      map, selectPlace, runSearch, refit, state, locatePoint, renderPanel,
      layers: { countyLayer, districtLayer, regionLayer, hydroLayer, peakLayer, cityLayer },
    };
  }

  function initAndStore(opts) {
    const inst = init(opts);
    global.IdahoAtlas.instance = inst;
    return inst;
  }
  global.IdahoAtlas = { init: initAndStore, locatePoint, renderPanel, formatDate, displayName, contactsFor, searchOffline };

})(window);
