// Ground relief for a city atlas: elevation tint, hillshade, 3D terrain and a
// point-height readout. Identical across the city atlases; each passes its own
// elevation steps. Source: AWS Open Data "Terrain Tiles" (terrarium PNG), a
// ~30 m surface model that includes some roofs and tree canopy. It is not a
// survey and not a flood model, and the panel says so.
(function () {
  "use strict";
  var TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
  var CREDIT = '<a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a> (SRTM and others)';
  var EXAGGERATION = 1.3;
  // The mesh stops at zoom 12: finer tiles raise hills under tower blocks,
  // because the source is a surface model.
  var MESH_ZOOM = 12;
  var RAMP = ["#1f4e5f", "#2f7270", "#4f9373", "#8fb174", "#cfc57e", "#d9a066", "#b9714f", "#8d5a50"];
  var TEXT = {
    en: ["Ground height", "Height tint", "3D ground", "metres above sea level", "Ground height ×1.3; buildings true to scale.", "About 30 m surface model. Includes some roofs and trees. Not a survey or flood map.", "Click the map for a height.", "Here: about {m} m", "Height unavailable here.", "Buildings in view", "{n} shapes · median {m} m · tallest {t} m", "Height from", "Tagged or floor count", "Satellite estimate", "Type default", "Zoom in to count buildings.", "Nothing to count in this view.", "Wider views leave out some small buildings.", "Height at map centre", "3D ground needs the 3D view.", "Counting buildings needs the 3D view."],
    ms: ["Ketinggian tanah", "Warna ketinggian", "Tanah 3D", "meter dari aras laut", "Ketinggian tanah ×1.3; bangunan ikut skala sebenar.", "Model permukaan kira-kira 30 m. Termasuk sebahagian bumbung dan pokok. Bukan data ukur tanah atau peta banjir.", "Klik peta untuk ketinggian.", "Di sini: kira-kira {m} m", "Ketinggian tidak tersedia di sini.", "Bangunan dalam paparan", "{n} bentuk · median {m} m · tertinggi {t} m", "Sumber ketinggian", "Tag atau bilangan tingkat", "Anggaran satelit", "Nilai lalai jenis", "Zum masuk untuk mengira bangunan.", "Tiada bangunan untuk dikira dalam paparan ini.", "Paparan luas tidak menunjukkan sebahagian bangunan kecil.", "Ketinggian di tengah peta", "Tanah 3D perlukan paparan 3D.", "Kiraan bangunan perlukan paparan 3D."],
    id: ["Ketinggian tanah", "Warna ketinggian", "Permukaan 3D", "meter di atas permukaan laut", "Tinggi tanah ×1,3; gedung sesuai skala asli.", "Model permukaan sekitar 30 m. Mencakup sebagian atap dan pohon. Bukan survei atau peta banjir.", "Klik peta untuk melihat ketinggian.", "Di sini: sekitar {m} m", "Ketinggian tidak tersedia di sini.", "Gedung di layar", "{n} bentuk · median {m} m · tertinggi {t} m", "Sumber tinggi", "Tag atau jumlah lantai", "Perkiraan satelit", "Nilai bawaan jenis", "Perbesar untuk menghitung gedung.", "Tidak ada gedung untuk dihitung di layar ini.", "Tampilan luas tidak memuat sebagian gedung kecil.", "Ketinggian di tengah peta", "Permukaan 3D memerlukan tampilan 3D.", "Penghitungan gedung memerlukan tampilan 3D."],
    vi: ["Cao độ mặt đất", "Tô màu cao độ", "Địa hình 3D", "mét trên mực nước biển", "Cao độ đất ×1,3; nhà theo đúng tỷ lệ.", "Mô hình bề mặt khoảng 30 m, có lẫn một phần mái nhà và tán cây. Không phải số đo khảo sát hay bản đồ ngập.", "Bấm vào bản đồ để xem cao độ.", "Tại đây: khoảng {m} m", "Không có cao độ tại đây.", "Công trình đang hiển thị", "{n} khối · trung vị {m} m · cao nhất {t} m", "Nguồn chiều cao", "Gắn thẻ hoặc số tầng", "Ước tính vệ tinh", "Mặc định theo loại", "Phóng to để đếm công trình.", "Không có công trình để đếm trong khung này.", "Khung nhìn rộng bỏ bớt một số nhà nhỏ.", "Cao độ tại tâm bản đồ", "Địa hình 3D cần chế độ 3D.", "Cần chế độ 3D để đếm công trình."],
    bn: ["ভূমির উচ্চতা", "উচ্চতার রং", "ত্রিমাত্রিক ভূমি", "সমুদ্রপৃষ্ঠ থেকে মিটার", "ভূমির উচ্চতা ×১.৩; ভবন প্রকৃত মাপে।", "প্রায় ৩০ মিটার পৃষ্ঠ-মডেল; কিছু ছাদ ও গাছ ধরা পড়ে। এটি জরিপ বা বন্যা মানচিত্র নয়।", "উচ্চতা দেখতে মানচিত্রে ক্লিক করুন।", "এখানে: প্রায় {m} মি", "এখানে উচ্চতা পাওয়া যায়নি।", "পর্দায় থাকা ভবন", "{n}টি আকৃতি · মধ্যক {m} মি · সর্বোচ্চ {t} মি", "উচ্চতার উৎস", "ট্যাগ বা তলা সংখ্যা", "উপগ্রহ অনুমান", "ধরনভিত্তিক ধরা মান", "ভবন গুনতে কাছে যান।", "এই দৃশ্যে গোনার মতো ভবন নেই।", "দূর থেকে দেখলে কিছু ছোট ভবন বাদ পড়ে।", "মানচিত্রের কেন্দ্রের উচ্চতা", "ত্রিমাত্রিক ভূমির জন্য ত্রিমাত্রিক দৃশ্য লাগবে।", "ভবন গুনতে ত্রিমাত্রিক দৃশ্য লাগবে।"]
  };
  function num(v) { var l = (document.documentElement.lang || "en").slice(0, 2); return v.toLocaleString(l === "bn" ? "bn-BD" : l); }
  function words() { return TEXT[(document.documentElement.lang || "en").slice(0, 2)] || TEXT.en; }

  var CSS = ".atlas-relief{background:var(--relief-bg,rgba(16,20,19,.92));color:var(--relief-ink,#f1efe8);font-family:inherit;font-size:var(--text-micro,12px);line-height:1.5;padding:6px 10px;max-width:236px;border:1px solid rgba(128,128,128,.5)}" +
    "html[data-theme=light] .atlas-relief{--relief-bg:rgba(250,248,240,.95);--relief-ink:#14201c}" +
    ".atlas-relief summary{cursor:pointer;line-height:44px;font-weight:600}" +
    ".atlas-relief label{display:flex;align-items:center;gap:8px;min-height:44px;cursor:pointer}.atlas-relief button{min-height:44px;width:100%;margin-top:6px;font:inherit;color:inherit;background:none;border:1px solid currentColor;cursor:pointer}" +
    ".atlas-relief__bar{display:flex;height:8px;margin-top:6px}.atlas-relief__bar i{flex:1}" +
    ".atlas-relief__ticks{display:flex;font-variant-numeric:tabular-nums}.atlas-relief__ticks span{flex:1;text-align:center}" +
    ".atlas-relief--compact{padding:0 8px}.atlas-relief--compact summary{line-height:32px}.atlas-relief--compact label,.atlas-relief--compact button{min-height:32px}.atlas-relief--compact details[open]{padding-bottom:6px}" +
    ".atlas-relief{overflow:auto}.atlas-relief h4{margin:8px 0 0;font-size:inherit}" +
    ".atlas-relief__row{display:grid;grid-template-columns:44px 1fr auto;gap:6px;align-items:center;font-variant-numeric:tabular-nums}.atlas-relief__row i{height:8px;background:#8fb174}.atlas-relief__row b{font-weight:400}" +
    ".atlas-relief p{margin:4px 0 0}.atlas-relief small{display:block;margin-top:4px;font-size:inherit;opacity:.82}";

  function install(map, options) {
    if (!map || map.__atlasRelief) return;
    var stops = options.stops;
    // A host may serve the tiles from its own origin.
    var tiles = options.tiles ? location.origin + options.tiles : TILES;
    var flat = Boolean(options.flat);
    // In a flat delta the surface model raises mounds under tower blocks, so
    // 3D ground starts off there and the visitor chooses it.
    var state = { tint: options.tint !== false, terrain: !flat, point: null, counts: null };

    map.addSource("relief-dem", { type: "raster-dem", tiles: [tiles], encoding: "terrarium", tileSize: 256, maxzoom: MESH_ZOOM });
    // Terrain and hillshade each need their own source, or MapLibre renders
    // the shading at the terrain mesh's coarser resolution.
    map.addSource("relief-shade-dem", { type: "raster-dem", tiles: [tiles], encoding: "terrarium", tileSize: 256, maxzoom: 14, attribution: CREDIT });

    // Sit above the basemap rasters and below every city layer.
    var layers = map.getStyle().layers;
    var above = layers.find(function (l) { return l.type !== "background" && l.type !== "raster"; });
    var before = above && above.id;
    var ramp = ["interpolate", ["linear"], ["elevation"]];
    stops.forEach(function (m, i) { ramp.push(m, RAMP[i]); });
    map.addLayer({ id: "relief-tint", type: "color-relief", source: "relief-shade-dem", paint: { "color-relief-color": ramp, "color-relief-opacity": 0.42 } }, before);
    map.addLayer({ id: "relief-shade", type: "hillshade", source: "relief-shade-dem", paint: { "hillshade-exaggeration": flat ? 0.2 : 0.45, "hillshade-shadow-color": "#07110e", "hillshade-highlight-color": "#fff4d6", "hillshade-accent-color": "#35584a" } }, before);

    function applyTerrain() {
      var want = state.terrain && map.getPitch() >= 1;
      var box = root && root.querySelector('[data-relief="terrain"]');
      if (box) { box.disabled = map.getPitch() < 1; box.parentNode.title = box.disabled ? words()[19] : ""; }
      if (want !== Boolean(map.getTerrain())) map.setTerrain(want ? { source: "relief-dem", exaggeration: EXAGGERATION } : null);
    }
    function applyTint() {
      ["relief-tint", "relief-shade"].forEach(function (id) { map.setLayoutProperty(id, "visibility", state.tint ? "visible" : "none"); });
    }
    function applySky() {
      var light = document.documentElement.dataset.theme === "light";
      map.setSky({ "sky-color": light ? "#a9c8d8" : "#0b1a24", "horizon-color": light ? "#eee6d2" : "#35505a", "fog-color": light ? "#eee6d2" : "#17262b", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.7, "fog-ground-blend": 0.85 });
    }

    var root, readout;
    function render() {
      var w = words();
      var open = root.querySelector("details") ? root.querySelector("details").open : false;
      var html = "<details" + (open ? " open" : "") + "><summary></summary>" +
        '<label><input type="checkbox" data-relief="tint"> <span></span></label>' +
        '<label><input type="checkbox" data-relief="terrain"> <span></span></label>' +
        '<p data-relief="failed" hidden></p><div class="atlas-relief__bar">' + RAMP.slice(0, stops.length).map(function (c) { return '<i style="background:' + c + '"></i>'; }).join("") + "</div>" +
        '<div class="atlas-relief__ticks">' + stops.map(function () { return "<span></span>"; }).join("") + '</div><small></small><p aria-live="polite"></p><button type="button"></button><small></small><small></small><div class="atlas-relief__count"></div></details>';
      root.innerHTML = html;
      root.querySelector("summary").textContent = w[0];
      var spans = root.querySelectorAll("label span");
      spans[0].textContent = w[1]; spans[1].textContent = w[2];
      root.querySelectorAll(".atlas-relief__ticks span").forEach(function (t, k) { t.textContent = num(stops[k]) + (k === stops.length - 1 ? "+" : ""); });
      var notes = root.querySelectorAll("small");
      notes[0].textContent = w[3]; notes[1].textContent = w[4]; notes[2].textContent = w[5];
      readout = root.querySelector("p:not([data-relief])");
      showFailed();
      var centre = root.querySelector("button");
      centre.textContent = w[18];
      centre.addEventListener("click", function () { state.point = map.getCenter(); showPoint(); });
      showPoint();
      root.querySelector("details").addEventListener("toggle", function () { fit(); showPoint(); count(); });
      showCounts();
      root.querySelectorAll("input").forEach(function (box) {
        box.checked = state[box.dataset.relief];
        if (box.dataset.relief === "terrain") box.disabled = map.getPitch() < 1;
        box.addEventListener("change", function () {
          state[box.dataset.relief] = box.checked;
          if (box.dataset.relief === "tint") applyTint(); else applyTerrain();
          showFailed();
        });
      });
    }
    function showFailed() {
      var el = root.querySelector('[data-relief="failed"]');
      el.hidden = !state.failed || !(state.tint || state.terrain);
      el.textContent = words()[8];
    }
    // The open panel stops short of the controls along the top of the map.
    function fit() {
      var box = root.getBoundingClientRect(), frame = map.getContainer().getBoundingClientRect();
      if (!box.height) return; // hidden behind the inspect card: nothing to measure
      root.style.maxHeight = Math.max(96, Math.min(window.innerHeight * 0.56, box.bottom - frame.top - 56)) + "px";
    }
    var counted = "", countedAt = 0;
    // Counts what is drawn on screen right now: no model, no extrapolation.
    function count() {
      var d = root.querySelector("details");
      if (!d || !d.open) return;
      var ids = (options.layers || []).filter(function (id) { return map.getLayer(id); });
      state.flatView = ids.length > 0 && ids.every(function (id) { return map.getLayoutProperty(id, "visibility") === "none"; });
      // Querying a dense view is slow; do not repeat it for an unchanged one.
      var view = [map.getCenter().lng, map.getCenter().lat, map.getZoom(), map.getPitch(), map.getBearing(), state.flatView, JSON.stringify(ids.map(function (id) { return map.getFilter(id); }))].join();
      if (view === counted && state.counts && Date.now() - countedAt < 5000) return;
      counted = view; countedAt = Date.now();
      var seen = new Map();
      (ids.length && map.getZoom() >= 13 ? map.queryRenderedFeatures({ layers: ids }) : []).forEach(function (f) {
        var p = f.properties || {};
        var h = Number(p.h || p.height_m || p.render_height || p.height);
        // Use the same rule as the host map for what counts as a known height.
        if (!(h >= 1 && h <= (options.ceiling || 700))) return;
        if ((options.unknownSources || []).indexOf(p.hs || p.height_method) >= 0) return;
        var g = f.geometry && f.geometry.coordinates;
        while (g && Array.isArray(g[0])) g = g[0];
        // Tiles cut one building into pieces; keep one per id or first corner.
        var key = f.id !== undefined ? f.id : String(g) + ":" + h;
        seen.set(key, { h: h, s: p.hs || p.height_method });
      });
      var all = Array.from(seen.values());
      var marks = (options.landmarks || []).filter(function (id) { return map.getLayer(id); });
      var top = (marks.length && map.getZoom() >= 13 ? map.queryRenderedFeatures({ layers: marks }) : []).reduce(function (m, f) { var h = Number(f.properties.height); return h <= 700 && h > m ? h : m; }, 0);
      var heights = all.map(function (b) { return b.h; }).sort(function (a, b) { return a - b; });
      var bands = [0, 0, 0, 0, 0];
      heights.forEach(function (h) { bands[h < 10 ? 0 : h < 20 ? 1 : h < 40 ? 2 : h < 80 ? 3 : 4] += 1; });
      var groups = [0, 0, 0];
      all.forEach(function (b) {
        if (/^(measured|floors|osm-height-tag|published-project-height|estimated-from-.*levels)$/.test(b.s)) groups[0] += 1;
        else if (b.s === "google" || b.s === "ghsl" || b.s === "satellite") groups[1] += 1;
        else if (b.s === "estimated") groups[2] += 1;
      });
      state.counts = heights.length ? { n: heights.length, median: heights[Math.floor(heights.length / 2)], tallest: Math.max(top, heights[heights.length - 1]), bands: bands, groups: groups } : null;
      showCounts();
    }
    function showCounts() {
      var box = root.querySelector(".atlas-relief__count"), w = words(), c = state.counts;
      if (!box || !options.layers) return;
      box.textContent = "";
      function add(tag, text, cls) { var el = document.createElement(tag); el.textContent = text; if (cls) el.className = cls; box.appendChild(el); return el; }
      function bar(label, value, total) {
        var row = add("div", "", "atlas-relief__row");
        var a = document.createElement("span"), i = document.createElement("i"), b = document.createElement("b");
        a.textContent = label; i.style.width = (value / total * 72) + "px"; b.textContent = num(value);
        row.append(a, i, b);
      }
      add("h4", w[9]);
      if (!c) { add("p", state.flatView ? w[20] : map.getZoom() < 13 ? w[15] : w[16]); return; }
      add("p", w[10].replace("{n}", num(c.n)).replace("{m}", num(Math.round(c.median))).replace("{t}", num(Math.round(c.tallest))));
      if (map.getZoom() < 15) add("p", w[17]);
      var most = Math.max.apply(null, c.bands);
      ["<10 m", "10–20", "20–40", "40–80", "80+"].forEach(function (label, k) { bar(label, c.bands[k], most); });
      var known = c.groups[0] + c.groups[1] + c.groups[2];
      if (!known) return;
      add("h4", w[11]);
      [w[12], w[13], w[14]].forEach(function (label, k) { if (c.groups[k]) add("p", label + " · " + num(Math.round(c.groups[k] / known * 100)) + "%"); });
    }
    // Read the height straight from the elevation tile, so it works with 3D
    // ground off and is not affected by the drawn exaggeration.
    function heightAt(lngLat) {
      var n = Math.pow(2, MESH_ZOOM), lat = lngLat.lat * Math.PI / 180;
      var x = (lngLat.lng + 180) / 360 * n;
      var y = (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 * n;
      var url = tiles.replace("{z}", MESH_ZOOM).replace("{x}", Math.floor(x)).replace("{y}", Math.floor(y));
      return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); })
        .then(function (blob) { return createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" }); })
        .then(function (image) {
          // Median of the 5x5 cells around the point (about 190 m): one cell of a
          // surface model can be a roof, a tree or a hole.
          var size = 5, c = document.createElement("canvas"); c.width = c.height = size;
          var ctx = c.getContext("2d", { willReadFrequently: true });
          var left = Math.min(image.width - size, Math.max(0, Math.floor((x % 1) * image.width) - 2));
          var top = Math.min(image.height - size, Math.max(0, Math.floor((y % 1) * image.height) - 2));
          ctx.drawImage(image, left, top, size, size, 0, 0, size, size);
          var d = ctx.getImageData(0, 0, size, size).data, v = [];
          for (var i = 0; i < d.length; i += 4) v.push(d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768);
          return v.sort(function (a, b) { return a - b; })[Math.floor(v.length / 2)];
        });
    }
    // A host with its own ground-height reading passes it in, so one point
    // never gets two answers.
    function readHeight(point) {
      if (options.height) return options.height(point);
      return heightAt(point).then(function (m) {
        var res = 156543.03392 * Math.cos(point.lat * Math.PI / 180) / Math.pow(2, MESH_ZOOM);
        return { metres: m, resolution: res, median: true };
      });
    }
    function showPoint() {
      var w = words(), point = state.point;
      if (!point) { readout.textContent = w[6]; return; }
      readHeight(point).then(function (r) {
        if (point !== state.point) return;
        if (!r) throw new Error("no height");
        readout.textContent = words()[7].replace("{m}", num(Math.round(r.metres))) + " · Terrain Tiles (SRTM), " + num(Math.round(r.resolution)) + " m/px" + (r.median ? ", 5×5 median" : "");
      }).catch(function () { if (point === state.point) readout.textContent = words()[8]; });
    }

    var style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);
    map.addControl({
      onAdd: function () {
        root = document.createElement("div");
        root.className = "maplibregl-ctrl atlas-relief" + (options.compact ? " atlas-relief--compact" : "");
        // The page's own reading face, not the map library's.
        root.style.fontFamily = getComputedStyle(document.body).fontFamily;
        render();
        return root;
      },
      onRemove: function () { root.remove(); }
    }, "bottom-right");

    map.on("click", function (e) { state.point = e.lngLat; if (root.querySelector("details").open) showPoint(); });
    map.on("resize", fit);
    map.on("data", function (e) { if (state.failed && e.tile && /^relief-/.test(e.sourceId || "") && e.tile.state === "loaded") { state.failed = false; showFailed(); } });
    map.on("error", function (e) { if (/^relief-/.test(e.sourceId || "")) { state.failed = true; showFailed(); } });
    // Step aside while the host's inspect card is on screen.
    var card = options.yieldTo && document.querySelector(options.yieldTo);
    if (card) new MutationObserver(function () { root.style.display = card.hidden ? "" : "none"; fit(); }).observe(card, { attributes: true, attributeFilter: ["hidden"] });
    map.on("pitchend", applyTerrain);
    map.on("idle", count);
    new MutationObserver(function () { render(); applySky(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang", "data-theme"] });
    applySky();
    applyTint();
    applyTerrain();
    map.__atlasRelief = state;
  }

  window.AtlasRelief = { install: install };
})();
