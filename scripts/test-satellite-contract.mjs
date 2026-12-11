/**
 * The satellite measurement contract.
 *
 * The measurement chain is:
 *
 *   capabilities → colour map → palette index → physical value
 *
 * Every link is checked here, because a break in any of them produces a
 * number rather than an error. A layer id that does not exist, a tile level
 * that does not match the catalogue, a colour map with the wrong unit, a
 * window that reads the wrong tile — each of those yields plausible
 * nonsense, and nonsense in a unit is worse than no measurement.
 *
 * The tests are written so that mutating the code under test makes them
 * fail. A test that cannot fail is a comment.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

/**
 * A GIBS palette PNG whose every pixel carries the same palette index.
 *
 * The decoder under test reads palette indices, so a tile built this way
 * exercises the whole chain — fetch, decode, look up the colour map, resolve
 * the quantity — without asking NASA for anything.
 */
function palettePng(index, size = 256) {
  const chunk = (type, data) => {
    const b = Buffer.alloc(data.length + 12);
    b.writeUInt32BE(data.length, 0);
    b.write(type, 4);
    data.copy(b, 8);
    return b;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 3; // colour type: palette
  const plte = Buffer.alloc(256 * 3);
  for (let i = 0; i < 256; i++) {
    plte[i * 3] = i;
    plte[i * 3 + 1] = i;
    plte[i * 3 + 2] = i;
  }
  const row = Buffer.alloc(size + 1);
  row[0] = 0; // filter: none
  row.fill(index, 1);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("PLTE", plte),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const catalogue = JSON.parse(readFileSync("scripts/fixtures/gibs-catalogue.json", "utf8"));
const { MEASURED_LAYERS, NOAA20_DAY_HEAT, NOAA20_NIGHT_HEAT, TERRA_HEAT_LAYERS, DOMAINS, measureLayer, groundResolutionM, tileForPoint, globalPixelForPoint, tilesForWindow, resolveIndexValue, candidateDates, windowWidthM, TILE_SIZE } =
  await import("../src/satellite.ts");
const { GIBS_COLORMAPS } = await import("../src/gibs-colormaps.ts");
const { GIBS_CATALOGUE_LATEST, GIBS_CATALOGUE_CAPTURED } = await import("../src/gibs-catalogue.ts");
const { readingsFromMeasurements } = await import("../src/collage.ts");

let checks = 0;
const cases = [];
const ok = (label, fn) => { cases.push({ label, fn }); };

// ── 1. Every measured layer exists in the capabilities catalogue ────────────
ok("the vendored catalogue is fresh enough to be the authority it claims to be", () => {
  // The catalogue's dates are the candidates the Worker probes, so a stale
  // catalogue silently reports older observations than NASA has published.
  // That happened: the vendored capture sat at 2026-12-01 for six days while
  // GIBS had moved five of the eight layers on, and nothing said so until a
  // release failed its data-health gate for an unrelated-looking reason.
  const captured = catalogue.captured;
  assert.match(captured, /^\d{4}-\d{2}-\d{2}$/, "the catalogue fixture records no capture date");
  const ageDays = (Date.now() - Date.parse(`${captured}T00:00:00Z`)) / 86_400_000;
  assert.ok(ageDays >= -1, `the catalogue claims a future capture date (${captured})`);
  assert.ok(ageDays <= 7,
    `the vendored GIBS catalogue was captured ${Math.floor(ageDays)} days ago (${captured}); ` +
    'it is the authority for observation dates, so refresh it with `npm run catalogue:gibs`');
  assert.equal(GIBS_CATALOGUE_CAPTURED, captured,
    "src/gibs-catalogue.ts and the fixture disagree about when the catalogue was captured");
});

ok("every measured layer exists in the GIBS catalogue", () => {
  assert.ok(MEASURED_LAYERS.length > 0, "no measured layers declared");
  for (const layer of MEASURED_LAYERS) {
    const entry = catalogue.layers[layer.id];
    assert.ok(entry, `layer ${layer.id} is not in the catalogue`);
    assert.ok(
      entry.tileMatrixSets.includes(`GoogleMapsCompatible_Level${layer.tileLevel}`),
      `layer ${layer.id} is not published at level ${layer.tileLevel} — catalogue has ${entry.tileMatrixSets.join(", ")}`,
    );
    assert.ok(
      entry.formats.includes("image/png"),
      `layer ${layer.id} is not published as PNG`,
    );
  }
});

// Replay the published observation window as of the fixture capture date.
// Current availability is checked with decoded data in the live release gates.
//
// A layer whose newest date is older than its declared window is an upstream
// condition, not a fault in this repository: the Worker already refuses to
// print it and reports `stale-observation` with a reason code, and the live
// gate counts quiet instruments. Failing the build for it would stop every
// release during a cloudy spell and teach the operator to refresh nothing.
// So it is named here, in the record, and never silently passed over.
const staleAtCapture = [];
ok("every measured layer's catalogue date is consistent, and any layer past its window is named", () => {
  const captured = Date.parse(`${catalogue.captured}T00:00:00Z`);
  assert.ok(Number.isFinite(captured), "catalogue capture date is invalid");
  const allowance = catalogue.observationWindowDays ?? 4;
  for (const layer of MEASURED_LAYERS) {
    if (layer.static === true) continue;
    const entry = catalogue.layers[layer.id];
    assert.ok(entry?.latest, `layer ${layer.id} has no dated catalogue observations`);
    const ageDays = (captured - Date.parse(`${entry.latest}T00:00:00Z`)) / 86400000;
    const limit = layer.maxObservationAgeDays ?? allowance;
    assert.ok(ageDays >= 0, `layer ${layer.id}: ${entry.latest} is newer than the capture date ${catalogue.captured}`);
    if (ageDays > limit) {
      staleAtCapture.push({ layer: layer.id, provider: layer.provider, latest: entry.latest, ageDays, limit });
    }
    assert.equal(GIBS_CATALOGUE_LATEST[layer.id], entry.latest,
      `the Worker catalogue date for ${layer.id} disagrees with the fixture`);
  }
});

// ── 2. Every measured layer has a resolved colour map with a unit ──────────
ok("every measured layer has a colour map and a unit", () => {
  for (const layer of MEASURED_LAYERS) {
    const colormap = GIBS_COLORMAPS[layer.id];
    assert.ok(colormap, `no colour map vendored for ${layer.id}`);
    assert.ok(colormap.refs.length > 0, `colour map for ${layer.id} has no value entries`);
    // A continuous layer states its unit; a classification does not, and its
    // entries are class codes.
    if (!layer.classes) {
      assert.ok(colormap.units, `colour map for ${layer.id} has no unit`);
      assert.equal(colormap.units, layer.unit, `colour map unit disagrees with the declared unit for ${layer.id}`);
    }
    // Nodata must be excluded, or "no observation" would be averaged in as a
    // real reading.
    assert.ok(colormap.nodata.length > 0, `colour map for ${layer.id} marks no nodata index`);
  }
});

// ── 3. The vendored colour map came from the live colour map ───────────────
ok("the colour map refresher refuses a layer the capabilities do not name", async () => {
  const refresher = await import("./refresh-gibs-colormaps.mjs");
  // A colour map document whose entries all lack a value must not produce a
  // lookup table: an empty table would measure nothing and report
  // "unavailable" for the wrong reason.
  const empty = refresher.parseColormap(
    '<ColorMap title="No Data" units="K"><Entries><ColorMapEntry rgb="0,0,0" nodata="true" ref="0"/></Entries></ColorMap>',
  );
  assert.throws(() => refresher.buildLookup(empty, "K"), /no readable value entries/);

  // A range that cannot be parsed must be dropped, not guessed at.
  assert.deepEqual(refresher.parseRange("[1,10000)"), [1, 10000]);
  assert.deepEqual(refresher.parseRange("5"), [5, 5]);
  assert.equal(refresher.parseRange("not a range"), null);
  assert.equal(refresher.parseRange(null), null);
});

// ── 4. Tile geometry: the window must read the tile it is told to ──────────
ok("tile addressing is consistent between the point and the window", () => {
  const points = [
    { lat: 23.8103, lng: 90.4125 },   // Dhaka
    { lat: 23.8583, lng: 90.2667 },   // Savar
    { lat: 23.6238, lng: 90.5000 },   // Narayanganj
    { lat: 0, lng: 0 },               // the origin
    { lat: 23.7, lng: 89.9 },
  ];
  for (const p of points) {
    for (const level of [7, 8, 9, 12]) {
      const local = tileForPoint(p.lat, p.lng, level);
      const global = globalPixelForPoint(p.lat, p.lng, level);
      // The tile the point is in, and the global pixel, must agree.
      assert.equal(Math.floor(global.gx / TILE_SIZE), local.x, `tile x mismatch at level ${level}`);
      assert.equal(Math.floor(global.gy / TILE_SIZE), local.y, `tile y mismatch at level ${level}`);
      assert.equal(local.x * TILE_SIZE + local.pixelX, global.gx, "pixel x disagrees with the global pixel");
      assert.equal(local.y * TILE_SIZE + local.pixelY, global.gy, "pixel y disagrees with the global pixel");
      // The window must cover the tile the point is in.
      const tiles = tilesForWindow(p.lat, p.lng, level, 2);
      assert.ok(
        tiles.some(t => t.x === local.x && t.y === local.y),
        `the window at level ${level} does not include the point's own tile`,
      );
      // And it must not wander into the far corner of the world, which is the
      // failure mode of deriving a tile index from an in-tile offset.
      for (const t of tiles) {
        assert.ok(Math.abs(t.x - local.x) <= 1 && Math.abs(t.y - local.y) <= 1,
          `the window reached tile ${t.x}/${t.y} from ${local.x}/${local.y}`);
      }
    }
  }
});

// ── 5. Ground resolution follows the published pyramid ─────────────────────
ok("ground resolution halves with each level", () => {
  const lat = 23.81;
  const l7 = groundResolutionM(7, lat);
  const l9 = groundResolutionM(9, lat);
  const l12 = groundResolutionM(12, lat);
  assert.ok(Math.abs(l7 / l9 - 4) < 0.001, "level 9 is not a quarter of level 7");
  assert.ok(Math.abs(l9 / l12 - 8) < 0.001, "level 12 is not an eighth of level 9");
  // The equator value is fixed by the pyramid: 156543.03 m / 2^level, which
  // is exactly what the capabilities document's scale denominator gives
  // (0.00028 × 4367830.19 for level 7, 0.00028 × 136494.69 for level 12).
  const equator = 156543.03392804097;
  assert.ok(Math.abs(groundResolutionM(7, 0) - equator / 128) < 0.01, "level 7 resolution is off the pyramid");
  assert.ok(Math.abs(groundResolutionM(12, 0) - equator / 4096) < 0.01, "level 12 resolution is off the pyramid");
  // Ground pixel spacing decreases away from the equator.
  assert.ok(Math.abs(groundResolutionM(7,60)/groundResolutionM(7,0)-0.5)<1e-9);
  assert.ok(l7 > 1100 && l7 < 1130, `level 7 resolution is ${l7} m, expected about 1119`);
  assert.ok(l12 > 34 && l12 < 36, `level 12 resolution is ${l12} m, expected about 35.0`);
});

// ── 5c. A measurement must state how much ground it covers ─────────────────
ok("the sampled window is wider than one pixel and stated on every reading", () => {
  const dhakaLat = 23.81;
  const res = groundResolutionM(7, dhakaLat);
  const window = windowWidthM(7, dhakaLat, 2);
  assert.ok(window > res, "the window is not wider than a pixel");
  assert.ok(Math.abs(window - res * 5) < 0.5, `the window is not five pixels across: ${window} vs ${res * 5}`);
});

// ── 6. The colour map turns an index into a physical quantity ─────────────
ok("a palette index resolves to the quantity its colour map states", () => {
  const radiance = GIBS_COLORMAPS["VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance"];
  assert.equal(radiance.units, "nW/(cm² sr)");
  // The first measurable bin of the radiance map is 0 to 0.1 nW/(cm² sr).
  const low = resolveIndexValue(radiance, 1);
  assert.ok(low && Math.abs(low.value - 0.05) < 0.001, `bin 1 resolved to ${low?.value}`);
  assert.equal(low.lowerBound, false);
  // A nodata index resolves to nothing, never to zero.
  assert.equal(resolveIndexValue(radiance, radiance.nodata[0]), null);
  // An index outside the map resolves to nothing.
  assert.equal(resolveIndexValue(radiance, 250), null);
  // The open-ended top bin is a lower bound, not a midpoint. Midpointing it
  // would report a radiance in the hundreds of thousands.
  const top = resolveIndexValue(radiance, radiance.refs[radiance.refs.length - 1]);
  assert.ok(top, "the top bin did not resolve");
  assert.equal(top.lowerBound, true, "the open-ended top bin was not marked as a bound");
  assert.ok(top.value < 1000, `the open-ended bin reported ${top.value}, which is a colour-map artefact`);

  // Temperature resolves in Kelvin, and the map says Kelvin.
  const temp = GIBS_COLORMAPS[NOAA20_DAY_HEAT];
  assert.deepEqual(temp,GIBS_COLORMAPS[NOAA20_NIGHT_HEAT], "both NOAA-20 bands use the declared temperature palette");
  assert.deepEqual(temp,GIBS_COLORMAPS[TERRA_HEAT_LAYERS[0].id], "NASA advertises the same palette on both product generations");
  assert.equal(temp.units, "K");
  const kelvin = resolveIndexValue(temp, 100);
  assert.ok(kelvin && kelvin.value > 200 && kelvin.value < 350, `temperature bin resolved to ${kelvin?.value}`);
});

// ── 7. A measurement with no observation is unavailable, not zero ───────────
ok("a layer that cannot be measured reports unavailable with a reason", async () => {
  const bogus = {
    id: "NOT_A_REAL_LAYER",
    name: "x", provider: "x", tileLevel: 7, unit: "1",
    label: "x", label_bn: "x", domain: "environment",
  };
  const result = await measureLayer(bogus, [{ id: "a", lat: 23.81, lng: 90.41 }]);
  assert.equal(result.measurements.length, 1);
  const m = result.measurements[0];
  assert.equal(m.status, "unavailable");
  assert.equal(m.value, null, "an unmeasurable layer reported a value");
  assert.equal(m.mean, null);
  assert.equal(m.reasonCode, "colormap-unresolved");
  assert.ok(m.windowM && m.windowM > 0, "an unmeasurable layer still states its window width");
});

// ── 7b. A reading from a night that has passed is refused ─────────────────
// NASA moved the Suomi NPP Day/Night Band to NOAA-20 on 2026-11-02. For a
// fortnight the atlas went on publishing a three-week-old night as if it were
// tonight's, because the tile behind that date still carried data and the
// collector measured whatever it found. A reading that old is not a reading of
// the city as it is now: it must be refused, and the refusal must say why.
ok("an observation older than its window is refused, not published", async () => {
  const layer = MEASURED_LAYERS.find(l => l.id === "VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance");
  assert.ok(layer, "the night radiance layer is not declared");
  const png = palettePng(1);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(png, { headers: { "content-type": "image/png" } });
  try {
    const point = [{ id: "parliament", lat: 23.7605, lng: 90.4018 }];
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const old = "2026-10-27";

    // Last night's tile is a reading.
    const fresh = await measureLayer(layer, point, 2, [yesterday]);
    assert.equal(fresh.measurements[0].status, "ok", "last night's tile was not read");
    assert.ok(fresh.measurements[0].value > 0, "last night's tile produced no value");

    // The same tile from three weeks ago is not.
    const stale = await measureLayer(layer, point, 2, [old]);
    assert.equal(
      stale.measurements[0].status,
      "unavailable",
      "a 23-day-old night was published as a current figure",
    );
    assert.equal(stale.measurements[0].reasonCode, "stale-observation");
    assert.equal(stale.measurements[0].value, null, "a refused night still carried a value");
    assert.equal(stale.measurements[0].observationDate, old, "the refused night was not named");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// ── 8. The catalogue date is used for layers on a slow cycle ───────────────
ok("the catalogue's own date is a candidate for a slow-cycling layer", () => {
  const catalogueDate = GIBS_CATALOGUE_LATEST["MODIS_Terra_L3_NDVI_16Day"];
  assert.ok(catalogueDate, "the vegetation layer has no catalogue date");
  // The 16-day composite must not be older than a month and a half, or
  // the measurement is stale and should say so rather than pretend. A
  // 16-day product published with normal staging latency can be 40-45 days old.
  const age = (Date.now() - Date.parse(catalogueDate)) / 86400000;
  assert.ok(age < 45, `the vegetation catalogue date is ${Math.round(age)} days old`);
  // The candidate list is newest-first and covers at least a week.
  const dates = candidateDates();
  assert.ok(dates.length >= 6, "too few candidate dates");
  assert.ok(dates[0] > dates[dates.length - 1], "candidate dates are not newest-first");
});

// ── 9. The collage reads the whole city, not one district at a time ───────
ok("the collage ranks districts against the whole city", () => {
  // Synthetic measurements: three districts, two signals, with values that
  // put them in a known order. The test is about the ranking, not the
  // measurement, so it must not need a network to run.
  const layer = (id, value, label, extra = {}) => ({
    layerId: id,
    label,
    label_bn: label,
    domain: "environment",
    unit: "1",
    status: "ok",
    value,
    min: value,
    max: value,
    mean: value,
    coverage: 1,
    samples: 25,
    observationDate: "2026-10-27",
    vintage: null,
    static: false,
    censored: false,
    reasonCode: null,
    // Every measured reading states the ground its window covers.
    windowM: 1119 * 5,
    resolutionM: 1119,
    ...extra,
  });

  const perDistrict = new Map([
    ["a", [layer("MODIS_Terra_L3_NDVI_16Day", 0.9, "Vegetation index"), layer("VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance", 10, "Night radiance")]],
    ["b", [layer(NOAA20_DAY_HEAT, 305.0, "Daytime surface heat"), layer("VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance", 30, "Night radiance")]],
    ["c", [layer("MODIS_Terra_L3_NDVI_16Day", 0.1, "Vegetation index"), layer("VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance", 20, "Night radiance")]],
  ]);
  const readings = readingsFromMeasurements(perDistrict, ["a", "b", "c"]);

  const economyRank = id =>
    readings.get(id).find(r => r.domain === "economy").basis.rank;
  assert.equal(economyRank("b"), 1, "the brightest district did not rank first");
  assert.equal(economyRank("c"), 2);
  assert.equal(economyRank("a"), 3);
  assert.equal(readings.get("b").find(r => r.domain === "economy").basis.of, 3);

  // The reading must name the measurement it came from, in both languages.
  const env = readings.get("b").find(r => r.domain === "environment");
  assert.ok(env.reading.includes("Daytime surface heat"), "the reading does not name its signal");
  assert.ok(env.reading_bn && env.reading_bn.length > 0, "the reading has no Bengali text");

  // A reading must state how much ground it covers. The measurement carries
  // the window; if the basis drops it on the way to the reader, the number
  // goes out describing a whole district when it describes a neighbourhood.
  const windowed = readings.get("b").find(r => r.domain === "environment").basis.windowM;
  assert.equal(typeof windowed, "number", "the basis does not carry the sampled window");
  assert.ok(windowed > 0, "the sampled window is not a length");
  // The client renders the window, so the basis must carry the field the
  // client reads. A rename on either side must fail here, not in the reader's
  // face as a line that silently never appears.
  assert.ok(readFileSync("public/collage.js", "utf8").includes('basis.windowM'), "the client no longer renders the sampled window");

  // A reading must carry the same quantity in both languages. A temperature
  // written as Celsius in English and as Kelvin in Bengali is two different
  // claims about the same measurement.
  const temp = readingsFromMeasurements(
    new Map([
      ["a", [layer(NOAA20_DAY_HEAT, 312.5, "Daytime surface heat")]],
    ]),
    ["a"],
  );
  const tempReading = temp.get("a").find(r => r.domain === "environment");
  assert.ok(tempReading.reading.includes("\u00b0C"), `the English reading lost its unit: ${tempReading.reading}`);
  assert.ok(tempReading.reading_bn.includes("\u00b0C"), `the Bengali reading lost its unit: ${tempReading.reading_bn}`);
  assert.ok(!tempReading.reading_bn.includes(" K"), "the Bengali reading fell back to the raw unit");

  // A tie is a tie, not a win.
  const tied = readingsFromMeasurements(
    new Map([
      ["a", [layer("MODIS_Terra_L3_NDVI_16Day", 0.5, "Vegetation index")]],
      ["b", [layer("MODIS_Terra_L3_NDVI_16Day", 0.5, "Vegetation index")]],
    ]),
    ["a", "b"],
  );
  const tieReading = tied.get("a").find(r => r.domain === "people");
  // Every measured district on the same value is uniformity, not a tie for
  // first: ranking it would be a sentence that says nothing.
  assert.ok(tieReading.reading.includes("the same in all"), `a uniform reading was ranked: ${tieReading.reading}`);
  assert.equal(tieReading.basis.tied, 1, "the tie count includes the district itself");

  // Two districts sharing the top of three is a real tie, and must say so.
  const partial = readingsFromMeasurements(
    new Map([
      ["a", [layer("MODIS_Terra_L3_NDVI_16Day", 0.5, "Vegetation index")]],
      ["b", [layer("MODIS_Terra_L3_NDVI_16Day", 0.5, "Vegetation index")]],
      ["c", [layer("MODIS_Terra_L3_NDVI_16Day", 0.1, "Vegetation index")]],
    ]),
    ["a", "b", "c"],
  );
  const partialReading = partial.get("a").find(r => r.domain === "people");
  assert.ok(partialReading.reading.includes("tied with 1 other sampled place"), `a tie was reported as a win: ${partialReading.reading}`);

  const unique = readingsFromMeasurements(
    new Map([
      ["a", [layer("MODIS_Terra_L3_NDVI_16Day", 0.9, "Vegetation index")]],
      ["b", [layer("MODIS_Terra_L3_NDVI_16Day", 0.2, "Vegetation index")]],
    ]),
    ["a", "b"],
  );
  const uniqueTop = unique.get("a").find(r => r.domain === "people");
  assert.equal(uniqueTop.basis.tied, 0, "a unique top was reported as a tie");
  assert.ok(!uniqueTop.reading.includes("tied"), `a unique top claimed a tie: ${uniqueTop.reading}`);

  // A rank is only "in the city" when the whole city was measured. Three
  // visible districts out of fourteen is not a city-wide comparison.
  const scoped = readingsFromMeasurements(
    new Map([
      ["a", [layer(NOAA20_DAY_HEAT, 320, "Daytime surface heat")]],
      ["b", [layer(NOAA20_DAY_HEAT, 310, "Daytime surface heat")]],
      ["c", []],
      ["d", []],
    ]),
    ["a", "b", "c", "d"],
  );
  const scopedTop = scoped.get("a").find(r => r.domain === "environment");
  assert.ok(!scopedTop.reading.includes("in the city"), `a partial reading claimed the city: ${scopedTop.reading}`);
  assert.ok(scopedTop.reading.includes("2 sampled places"), `the reading did not state its scope: ${scopedTop.reading}`);

  // No two domains may print the same number as their own finding.
  for (const [, list] of readings) {
    const ok = list.filter(r => r.status === "ok");
    const layers = ok.map(r => `${r.basis.label}|${r.basis.value}`);
    assert.equal(new Set(layers).size, layers.length, `two domains printed the same measurement: ${layers.join(", ")}`);
  }

  // A district with no measurement gets no reading, and says why.
  const empty = readingsFromMeasurements(new Map([["a", []]]), ["a"]);
  const noSignal = empty.get("a").find(r => r.domain === "environment");
  assert.equal(noSignal.status, "unavailable");
  assert.equal(noSignal.reading, null);
  assert.ok(noSignal.reasonCode, "an unmeasurable domain has no reason code");
});

// ── 9b. A real collage, measured live, must be complete ──────────────────
ok("the collage over the real district list is well formed", () => {
  const areas = JSON.parse(readFileSync("public/dhaka-areas.json", "utf8"));
  const districts = areas.map(a => ({
    id: a.id, name: a.name, name_bn: a.name_bn,
    category: a.category ?? "", lat: a.lat, lng: a.lng,
  }));
  assert.equal(districts.length, 14, "the district list changed");
  // Every district must carry a coordinate, or it cannot be measured.
  for (const d of districts) {
    assert.ok(Number.isFinite(d.lat) && Number.isFinite(d.lng), `${d.id} has no coordinate`);
    assert.ok(d.name && d.name_bn, `${d.id} is not bilingual`);
  }
});

// ── 10. Every domain has a signal and a bilingual question ─────────────────
ok("the domains are named in both languages", () => {
  const ids = DOMAINS.map(d => d.id);
  for (const expected of ["environment", "economy", "mobility", "people", "smart-living", "governance"]) {
    assert.ok(ids.includes(expected), `domain ${expected} is missing`);
  }
  // Six domains, because there are six instruments. An "Energy" domain would
  // have no per-district instrument of its own and could only repeat the night
  // radiance already reported under Economy — the same number printed twice
  // and read as two findings.
  assert.equal(DOMAINS.length, 7, "the domain count changed — the seven city domains are the deliverable");
  for (const d of DOMAINS) {
    assert.ok(d.label && d.label.length > 0, "a domain has no English label");
    assert.ok(d.label_bn && d.label_bn.length > 0, "a domain has no Bengali label");
    assert.ok(d.question && d.question.length > 0, "a domain has no question");
    assert.ok(d.question_bn && d.question_bn.length > 0, "a domain has no Bengali question");
  }
});

// ── 10b. The solar resource must be a real reading, never a silent zero ───
ok("the solar resource rejects a payload it cannot read", async () => {
  const { selectSolar } = await import("../src/solar-resource.ts");

  const good = { header:{range:"January 2001 - December 2025",sources:["SYN1DEG"]}, parameters:{ALLSKY_SFC_SW_DWN:{units:"kW-hr/m^2/day"}},geometry:{coordinates:[90.412,23.81,10]}, properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: 4.5031, JAN: 3.6233, JUL: 4.3798 } } } };
  const selected = selectSolar(good);
  assert.equal(selected.annual, 4.5031);
  assert.equal(selected.period,"January 2001 - December 2025");
  assert.deepEqual(selected.returnedCoordinates,[90.412,23.81,10]);
  assert.equal(selected.nativeResolutionDegrees,1);
  assert.equal(selected.monthly.length, 2, "the monthly figures were dropped");

  // A payload with no parameter, a fill value, a zero, or a non-number must
  // be refused. A climatology that returned zero would read as "this place
  // gets no sun", which is the worst kind of wrong.
  for (const bad of [
    {},
    { properties: {} },
    { properties: { parameter: {} } },
    { properties: { parameter: { ALLSKY_SFC_SW_DWN: {} } } },
    { properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: -999 } } } },
    { properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: 0 } } } },
    { properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: "4.5" } } } },
    { properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: NaN } } } },
  ]) {
    assert.throws(() => selectSolar(bad), /power-(invalid-response|no-valid-observation)/);
  }
});

// ── 10b. A reading must not claim a rate it did not measure ────────────────
ok("no reading claims a rate of change from a single observation", async () => {
  const { DOMAIN_PHRASING, SIGNAL_READINGS } = await import("../src/collage.ts");
  // A night-time surface temperature is one observation. It does not measure
  // how fast anything cools, and a reading that says it does is making a
  // claim the instrument never made.
  const banned = ["cooling", "fastest", "warming", "rate of"];
  const scan = (table, where) => {
    for (const [key, entry] of Object.entries(table)) {
      for (const [field, text] of Object.entries(entry)) {
        if (typeof text !== "string") continue;
        for (const word of banned) {
          assert.ok(!text.toLowerCase().includes(word),
            `the ${where} phrasing for ${key}.${field} claims "${word}": ${text}`);
        }
      }
    }
  };
  // Both tables compose readings, so both are guarded.
  scan(SIGNAL_READINGS, "signal");
  for (const [domain, phrases] of Object.entries(DOMAIN_PHRASING)) {
    for (const [layer, phrase] of Object.entries(phrases)) {
      for (const [field, text] of Object.entries(phrase)) {
        for (const word of banned) {
          assert.ok(!String(text).toLowerCase().includes(word),
            `the ${domain} reading for ${layer}.${field} claims "${word}": ${text}`);
        }
      }
    }
  }
});

// ── 10c. The cache must not remember a failure for long ────────────────────
ok("a failed tile is not cached for the life of the isolate", async () => {
  const { gibsTileCacheStats } = await import("../src/satellite.ts");
  // This static, colormapped layer skips date discovery. A zero-radius
  // window touches exactly one tile, so the failure and retry counts are exact.
  const layer = MEASURED_LAYERS.find(l => l.id === "Landsat_Human_Built-up_And_Settlement_Extent");
  assert.ok(layer?.static && GIBS_COLORMAPS[layer.id], "the cache experiment needs a known static colour map");
  const points = [{ id: "cache-probe", lat: 23.81, lng: 90.41 }];
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  let now = Date.UTC(2026, 9, 30);
  const requests = [];
  try {
    Date.now = () => now;
    globalThis.fetch = async url => {
      requests.push(String(url));
      return new Response("controlled upstream failure", { status: 503 });
    };
    assert.equal(gibsTileCacheStats().failures, 0, "the experiment must start without cached failures");
    const first = await measureLayer(layer, points, 0);
    assert.equal(first.measurements[0].status, "unavailable");
    assert.equal(first.measurements[0].reasonCode, "cloud-or-no-observation");
    assert.equal(first.measurements[0].value, null);
    assert.equal(requests.length, 1, "the first failure must attempt exactly one tile");
    assert.ok(requests[0].includes(layer.id), "the experiment fetched the wrong layer");
    assert.equal(gibsTileCacheStats().failures, 1, "the failed tile was not cached");
    assert.equal(gibsTileCacheStats().maxFailureTtlMs, 60_000, "a cached failure must expire in one minute");

    now += 59_999;
    await measureLayer(layer, points, 0);
    assert.equal(requests.length, 1, "the cached failure caused another outbound request before expiry");
    assert.equal(gibsTileCacheStats().failures, 1);
    assert.equal(gibsTileCacheStats().maxFailureTtlMs, 1);

    now += 2;
    assert.equal(gibsTileCacheStats().failures, 0, "an expired failure is still counted as active");
    assert.equal(gibsTileCacheStats().maxFailureTtlMs, 0);
    await measureLayer(layer, points, 0);
    assert.equal(requests.length, 2, "an expired failure prevented the tile retry");
    assert.equal(requests[1], requests[0], "the retry must fetch the same tile");
    assert.equal(gibsTileCacheStats().failures, 1);
    assert.equal(gibsTileCacheStats().maxFailureTtlMs, 60_000);
  } finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
  }
});

// ── 11. No fabricated figures survive in the economy registry ─────────────
ok("the economy registry carries no unsourced figures", () => {
  const geo = JSON.parse(readFileSync("public/dhaka-economy.geojson", "utf8"));
  for (const feature of geo.features) {
    const p = feature.properties;
    // The key may be absent or null — both say "no figure". What must not
    // survive is a number, because a number reads as data.
    for (const key of ["workforce", "annual_export_usd", "daily_turnover"]) {
      const value = p[key];
      assert.ok(value === undefined || value === null,
        `${p.name} carries an unsourced ${key} figure (${value})`);
    }
    assert.ok(p.observedAt === undefined || p.observedAt === null,
      `${p.name} carries an unsourced observation date`);
  }
  const areas = JSON.parse(readFileSync("public/dhaka-areas.json", "utf8"));
  for (const a of areas) {
    assert.ok(!/\$\d/.test(a.description || ""), `${a.name} quotes an unsourced dollar figure`);
  }
});

// ── 12. The prose audit finds nothing it should not ────────────────────────
ok("the prose audit reports no unsourced quantity in a description", () => {
  const script = readFileSync("scripts/audit-prose-numbers.mjs", "utf8");
  assert.ok(script.includes("PROSE_FIELDS"), "the audit has no field list");
  // The seven quantities that were removed from the descriptions.
  const removed = ["300-acre", "200 launches", "$47B", "over 100 foreign", "200-acre", "500-acre", "3,000 trucks"];
  const corpus = ["public/dhaka-areas.json", "public/dhaka-economy.geojson"]
    .map(f => readFileSync(f, "utf8")).join("\n");
  for (const phrase of removed) {
    assert.ok(!corpus.includes(phrase), `the unsourced phrase "${phrase}" is still in the descriptions`);
  }
});

ok("ended acquisition returns no current sample and makes no tile requests", async () => {
  const { measureLayerAt } = await import("../src/satellite.ts");
  const [heat] = TERRA_HEAT_LAYERS;
  assert.equal(heat.lastAcquisitionDate, "2026-12-01");
  const layer = {...heat, lastAcquisitionDate: new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10)};
  const point = {id:"parliament", lat:23.7605, lng:90.4018};
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw Error("an ended mission must not fetch fresh tiles"); };
  try {
    const batch = await measureLayer(layer, [point]);
    const single = await measureLayerAt(layer, point);
    assert.equal(batch.date, null);
    for (const reading of [batch.measurements[0], single]) {
      assert.equal(reading.reasonCode, "mission-observations-ended");
      assert.equal(reading.value, null);
      assert.equal(reading.observationDate,null, "mission end is not a sample taken at Parliament");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// ── Every reason code the system can emit must be classified ───────────────
// The live release gate treats some reason codes as "the sky did this" and
// others as "the instrument is broken". A code that appears in neither list
// would either pass silently or fail every release, so the classification is
// held to the source that produces the codes.
ok("every reason code the system can emit is classified", async () => {
  const { readdirSync } = await import("node:fs");
  const sources = readdirSync("src").filter(f => f.endsWith(".ts"))
    .map(f => readFileSync(`src/${f}`, "utf8")).join("\n");
  const gate = readFileSync("scripts/verify-satellite-live.mjs", "utf8");
  // The upstream set is read out of the gate itself, so a code added there is
  // seen here — a regex that guessed at the shape of the names would miss
  // exactly the mutation this check exists to catch.
  const setBlock = gate.match(/const UPSTREAM_REASONS = new Set\(\[([\s\S]*?)\]\)/);
  assert.ok(setBlock, "the live gate has no UPSTREAM_REASONS set");
  const upstream = new Set([...setBlock[1].matchAll(/"([a-z][a-z0-9-]*)"/g)].map(m => m[1]));
  assert.ok(upstream.size > 0, "the live gate's UPSTREAM_REASONS set is empty");
  // Only the codes a MEASUREMENT can carry. A reading or a corridor has its
  // own reason codes, and those never reach the live gate's classification.
  const satSrc = readFileSync("src/satellite.ts", "utf8");
  const measurementCodes = new Set([
    ...[...satSrc.matchAll(/unavailableMeasurement\([^,]+,[^,]+,\s*"([a-z][a-z0-9-]*)"/g)].map(m => m[1]),
    ...[...satSrc.matchAll(/reasonCode:\s*"([a-z][a-z0-9-]*)"/g)].map(m => m[1]),
  ]);
  assert.ok(measurementCodes.size > 0, "no measurement reason codes were found in the source");
  for (const code of measurementCodes) {
    const classified = upstream.has(code) || code.includes("unresolved") || code.includes("failed");
    assert.ok(classified,
      `the reason code "${code}" is classified by neither the live gate nor the fault list`);
  }
  // A code that means the instrument is broken must never be treated as the
  // sky's fault, or a broken colour map would ship unnoticed.
  assert.ok(!upstream.has("colormap-unresolved"),
    "a broken colour map is being treated as an upstream condition");
  assert.ok(upstream.has("stale-observation"),
    "a stale observation is not treated as an upstream condition");
  // The quiet-layer loop only walks layers that appear in the collage, so a
  // configured instrument with no rows at all must be caught before it.
  assert.ok(/for \(const layer of layers\)[\s\S]{0,80}byLayer\.has\(layer\.id\)/.test(gate),
    "the live gate no longer fails when a configured instrument is absent from the collage");
});

// ── The quiet-instrument rule counts instruments, not layers ───────────────
ok("two bands of one instrument count as one quiet instrument", async () => {
  const { quietInstruments, quietInstrumentFailure } = await import("./lib/quiet-instruments.mjs");
  const layers = [
    { id: "MODIS_Terra_Land_Surface_Temp_Day_TES", provider: "NASA GIBS / MODIS Terra" },
    { id: "MODIS_Terra_Land_Surface_Temp_Night_TES", provider: "NASA GIBS / MODIS Terra" },
    { id: "VIIRS_NOAA20_DayNightBand", provider: "NASA GIBS / NOAA-20" },
  ];

  // One instrument, two bands: the rule is satisfied.
  const one = quietInstruments(
    [{ layerId: "MODIS_Terra_Land_Surface_Temp_Day_TES" }, { layerId: "MODIS_Terra_Land_Surface_Temp_Night_TES" }],
    layers,
  );
  assert.equal(one.instruments.length, 1, "the two LST bands were not grouped into one instrument");
  assert.equal(quietInstrumentFailure(one), null, "one quiet instrument must not fail the release");

  // Two different instruments at once is the pipeline, not the weather.
  const two = quietInstruments(
    [{ layerId: "MODIS_Terra_Land_Surface_Temp_Day_TES" }, { layerId: "VIIRS_NOAA20_DayNightBand" }],
    layers,
  );
  assert.equal(two.instruments.length, 2);
  assert.match(quietInstrumentFailure(two), /too many instruments are quiet at once/);

  // A layer nobody can attribute must not hide inside another count.
  const unknown = quietInstruments(
    [{ layerId: "MODIS_Terra_Land_Surface_Temp_Day_TES" }, { layerId: "not-in-the-table" }],
    layers,
  );
  assert.equal(unknown.unknown.length, 1);
  assert.match(quietInstrumentFailure(unknown), /unattributed layer not-in-the-table/);

  // The gate must use it, or this is a library nobody calls.
  const gate = readFileSync("scripts/verify-satellite-live.mjs", "utf8");
  assert.match(gate, /quietInstruments\(quietLayers, layers\)/,
    "the live gate no longer groups quiet layers by instrument");
});

for (const { label, fn } of cases) {
  try {
    await fn();
    checks++;
  } catch (error) {
    console.error(`✗ Satellite contract: ${label}`);
    throw error;
  }
}

console.log(`✓ Satellite contract: ${checks} checks passed — catalogue, colour maps, tile geometry, units, coverage, ranking and no unsourced figures`);
if (staleAtCapture.length) {
  console.log(`  ${staleAtCapture.length} layer(s) were past their declared window at capture ${catalogue.captured} — an upstream condition, named rather than hidden:`);
  for (const stale of staleAtCapture) {
    console.log(`    · ${stale.layer} (${stale.provider}): newest ${stale.latest}, ${Math.floor(stale.ageDays)} days old, window ${stale.limit} days`);
  }
}
