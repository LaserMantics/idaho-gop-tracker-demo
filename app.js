(function () {
  L.Icon.Default.imagePath = "vendor/leaflet/images/";

  const chromeEl = document.getElementById("chrome");
  const sheetToggle = document.getElementById("sheet-toggle");

  function isMobileChrome() {
    return window.matchMedia("(max-width: 899px)").matches;
  }

  function sheetHeight() {
    if (!isMobileChrome() || !chromeEl) return 0;
    if (chromeEl.getAttribute("data-sheet") === "collapsed") return chromeEl.querySelector(".sheet-toolbar").getBoundingClientRect().height;
    return chromeEl.getBoundingClientRect().height;
  }

  function getPadding(size) {
    if (size.x < 900) {
      const sheet = sheetHeight();
      const padB = Math.min(Math.max(sheet + 8, 64), Math.floor(size.y * 0.58));
      return { padL: 16, padR: 16, padT: 16, padB: padB };
    }
    if (size.x < 1200) {
      return { padL: 200, padR: 340, padT: 20, padB: 48 };
    }
    return { padL: 270, padR: 400, padT: 24, padB: 52 };
  }

  function setTab(name) {
    chromeEl.setAttribute("data-tab", name);
    chromeEl.querySelectorAll(".tabs [data-tab]").forEach(function (btn) {
      const on = btn.getAttribute("data-tab") === name;
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  function setSheet(mode) {
    chromeEl.setAttribute("data-sheet", mode);
    if (sheetToggle) sheetToggle.setAttribute("aria-expanded", mode === "expanded" ? "true" : "false");
    const stage = document.querySelector(".stage");
    if (stage) stage.style.setProperty("--sheet-offset", sheetHeight() + "px");
    if (window.IdahoAtlas && IdahoAtlas.instance && IdahoAtlas.instance.refit) {
      requestAnimationFrame(function () { IdahoAtlas.instance.refit(); });
    }
  }
  // initialize offset
  requestAnimationFrame(function () {
    const stage = document.querySelector(".stage");
    if (stage) stage.style.setProperty("--sheet-offset", sheetHeight() + "px");
  });

  chromeEl.querySelectorAll(".tabs [data-tab]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setTab(btn.getAttribute("data-tab"));
      if (isMobileChrome() && chromeEl.getAttribute("data-sheet") === "collapsed") setSheet("peek");
    });
  });

  if (sheetToggle) {
    sheetToggle.addEventListener("click", function () {
      const cur = chromeEl.getAttribute("data-sheet") || "peek";
      setSheet(cur === "expanded" ? "peek" : cur === "peek" ? "expanded" : "peek");
    });
  }

  const terrainUrl = "assets/terrain.webp";
  // If WebP cannot be decoded, Leaflet will still have a jpeg sitting beside it;
  // swap on error after init if the overlay fails to load.


  IdahoAtlas.init({
    mapEl: "map",
    panelEl: document.getElementById("panel"),
    searchForm: document.getElementById("search-form"),
    searchInput: document.getElementById("q"),
    sampleRoot: document.getElementById("samples"),
    layerRoot: document.getElementById("layers"),
    statusEl: document.getElementById("search-status"),
    terrainUrl: terrainUrl,
    neighborLabels: true,
    zoomPosition: "bottomleft",
    peakColor: "#f0e6d0",
    getPadding: getPadding,
    styles: {
      county: { color: "#ead9b0", weight: 0.7, opacity: 0.55, fillColor: "#d4a44a", fillOpacity: 0.03 },
      countyHover: { weight: 2, color: "#d4a44a", fillOpacity: 0.1 },
      countySelected: { weight: 2.4, color: "#d4a44a", fillColor: "#d4a44a", fillOpacity: 0.16 },
      district: { color: "#7eb0a4", weight: 1.1, opacity: 0.85, fillColor: "#7eb0a4", fillOpacity: 0.06, dashArray: "4 3" },
      districtHover: { weight: 2.2, fillOpacity: 0.14, dashArray: null },
      districtSelected: { weight: 2.5, color: "#f6f1e6", fillColor: "#d4a44a", fillOpacity: 0.16, dashArray: null },
      region: { color: "#d4a44a", weight: 1.8, opacity: 0.8, fillOpacity: 0, fill: false },
      hydroRiver: { color: "#7eb0c4", weight: 1.15, opacity: 0.8 },
      hydroLake: { color: "#7eb0c4", weight: 0.6, fillColor: "#16323c", fillOpacity: 0.5 },
    },
    attribution: "Terrain: CGIAR-CSI SRTM v4.1 (NASA SRTM). Boundaries: U.S. Census Bureau 2023. Cities: Census 2026 Gazetteer &amp; Vintage 2025 estimates. Hydrography: Natural Earth. Geocoder: U.S. Census Bureau / Nominatim.",
    onSelect: function () {
      setTab("contacts");
      if (isMobileChrome()) setSheet("expanded");
    },
  });

  setSheet(chromeEl.getAttribute("data-sheet") || "peek");

  // After a search from the header on mobile, show contacts.
  const form = document.getElementById("search-form");
  form.addEventListener("submit", function () {
    if (isMobileChrome()) {
      setTab("contacts");
      setSheet("expanded");
    }
  });
})();
