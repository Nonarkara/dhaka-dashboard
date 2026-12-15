// Dhaka domain reads: rivers, shelters, ffwc, economy, population, facilities, transit.
import type { RouteContext } from "./context.js";
import { validateRainfall24h } from "../current-model.js";
import { CITY_CENTER, CITY_BBOX, haversineDistanceKm } from "../geo.js";
import { jsonResponse } from "../http.js";
import { fetchWithCache } from "../upstream.js";
import { getCollage } from "../upstream.js";
import { getInstruments } from "../instruments.js";
import { publicShelterRegister } from "../planning.js";
import { MACRO_INDICATORS, RIVER_STATIONS, AIR_STATIONS, DHAKA_STUDY_BOUNDARY, FLOOD_SCENARIO_TYPES, DDM_SHELTER_SOURCE, SHELTER_REGISTER, SHELTER_SCENARIO_TYPES } from "../dhaka-data.js";

export async function handleRivers(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/dhaka/rivers ────────────────────────────────────────────────────
    // Preserve point rainfall forecasts; no calibrated flood assessment exists.
    if (url.pathname === "/api/dhaka/rivers") {
      const cacheKey = "rivers:rainfall-reference-v2";
      const { data, error } = await fetchWithCache(
        cacheKey,
        20 * 60 * 1000,
        async () => {
          // Five geographic query points, not catchment-wide rainfall estimates.
          const points = [
            { id: "buriganga", name: "Buriganga query point", name_bn: "বুড়িগঙ্গা অনুসন্ধান বিন্দু", lat: 23.7001, lng: 90.4150 },
            { id: "turag", name: "Turag query point", name_bn: "তুরাগ অনুসন্ধান বিন্দু", lat: 23.7980, lng: 90.3420 },
            { id: "balu", name: "Balu Corridor", name_bn: "বালু অনুসন্ধান বিন্দু", lat: 23.7140, lng: 90.5050 },
            { id: "tongi", name: "Tongi North", name_bn: "টঙ্গী উত্তর অনুসন্ধান বিন্দু", lat: 23.8890, lng: 90.4010 },
            { id: "savar", name: "Savar West", name_bn: "সাভার পশ্চিম অনুসন্ধান বিন্দু", lat: 23.8583, lng: 90.2667 },
          ];
          const rainfall = await Promise.all(
            points.map(async (p) => {
              try {
                const r = await fetch(
                  `${env.OPEN_METEO_BASE ?? "https://api.open-meteo.com"}/v1/forecast?latitude=${p.lat}&longitude=${p.lng}&current=precipitation,rain&hourly=precipitation,rain&forecast_hours=24&timezone=Asia%2FDhaka`,
                  { signal: AbortSignal.timeout(10000), headers: { "user-agent": "dhaka-3d-atlas/1.0" } },
                );
                if (!r.ok) throw new Error(`upstream-http-${r.status}`);
                const j = await r.json();
                return { ...p, status: "ok" as const, provenance: "modeled", source: "Open-Meteo Weather API",
                  retrievedAt: new Date().toISOString(), ...validateRainfall24h(j) };

              } catch (error) {
                const message = error instanceof Error ? error.message : "";
                const reasonCode = message === "upstream-http-429" ? "provider-rate-limited" : message.startsWith("invalid-rainfall") ? message : "upstream-unreachable";
                return { ...p, status: "unavailable" as const, reasonCode, retrievedAt: new Date().toISOString(), validFrom: null, validTo: null, unit: "mm", rain_24h_sum_mm: null };
              }
            }),
          );
          const rainById = new Map(rainfall.map(p => [p.id, p]));

          // Map catchment ids to river station ids
          const catchmentToStation: Record<string, string> = {
            buriganga: "buriganga-mill-barrage",
            turag: "turag-mirpur",
            balu: "balu-demra",
            tongi: "tongi-khal-tongi",
            savar: "dhaleshwari-rekabi-bazar",
          };

          const stations = RIVER_STATIONS.map(st => {
            const rain = rainById.get(Object.keys(catchmentToStation).find(k => catchmentToStation[k] === st.id) || "");
            const rain24h = rain?.rain_24h_sum_mm ?? null;
            const rainfall = {
              status: rain?.status ?? "unavailable", provenance: rain?.status === "ok" ? "modeled" : "unavailable",
              reasonCode: rain?.status === "ok" ? null : rain?.reasonCode ?? "rainfall-query-not-mapped",
              value: rain24h, unit: "mm", source: "Open-Meteo Weather API", sourceUrl: "https://open-meteo.com/en/docs",
              retrievedAt: rain?.retrievedAt ?? null, validFrom: rain?.validFrom ?? null, validTo: rain?.validTo ?? null,
              query: rain ? { latitude: rain.lat, longitude: rain.lng, name: rain.name } : null,
              spatialScope: "query-point-not-catchment", stationMatchStatus: "unvalidated",
            };

            return {
              ...st,
              current_level_m: null, // no live gauge feed
              trend: "unavailable",
              status: "unavailable",
              readingsStatus: "unavailable",
              reasonCode: "river-observations-not-connected",
              rainfall,
              floodRisk: {
                status: "unavailable", provenance: "unavailable", tier: null,
                reasonCode: "validated-flood-assessment-not-connected",
                timestamp: new Date().toISOString(),
                note: "Point rainfall is not a calibrated river flood assessment. Gauge observations and validated warning thresholds are not connected.",
              },
            };
          });

          const anyRain = rainfall.some(r => r.status === "ok");

          return {
            status: anyRain ? "partial" : "unavailable",
            provenance: anyRain ? "modeled" : "unavailable",
            readingsStatus: "unavailable",
            reasonCode: anyRain ? null : "river-observations-not-connected",
            observedAt: null,
            timestamp: new Date().toISOString(),
            stations,
            studyBoundary: DHAKA_STUDY_BOUNDARY,
            scenarioTypes: FLOOD_SCENARIO_TYPES,
            summary: {
              assessed: 0, unavailable: stations.length,
              rainfallAvailable: stations.filter(s => s.rainfall.status === "ok").length,
              rainfallUnavailable: stations.filter(s => s.rainfall.status !== "ok").length,
            },
            note: "Registry danger levels are unverified reference values. Point rainfall forecasts do not establish river levels, catchment saturation or flood warnings. Scenario types are classifications only; none establishes a warning, evacuation route or shelter assignment.",
          };
        },
        null,
      );

      if (!data) {
        return jsonResponse({
          status: "unavailable",
          reasonCode: "upstream-unreachable",
          provenance: "unavailable",
          observedAt: null,
          readingsStatus: "unavailable",
          stations: RIVER_STATIONS.map(s => ({ ...s, rainfall: { status: "unavailable", value: null, unit: "mm", reasonCode: "upstream-unreachable", retrievedAt: new Date().toISOString() }, floodRisk: { status: "unavailable", tier: null, reasonCode: "validated-flood-assessment-not-connected", timestamp: new Date().toISOString() } })),
          studyBoundary: DHAKA_STUDY_BOUNDARY,
          scenarioTypes: FLOOD_SCENARIO_TYPES,
          timestamp: new Date().toISOString(),
          error: error || null,
        }, { status: 503 });
      }

      return jsonResponse(data, { status: data.status === "unavailable" ? 503 : 200 });
    }
  return null;
}

export async function handleShelters(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/dhaka/shelters ────────────────────────────────────────────────────
    // DDM shelter register: reviewable inventory only. No shelter pin is
    // created without source geometry or a reviewed building-level match.
    // Operational readiness, capacity and accessibility are separate from the
    // source listing. DDM source page is publicly accessible; reuse terms
    // pending review — not treated as open data.
    if (url.pathname === "/api/dhaka/shelters") {
      const register=publicShelterRegister(SHELTER_REGISTER);
      return jsonResponse({
        status: "unreviewed",
        city: "Dhaka",
        provenance: "reference",
        reasonCode: "shelter-register-pending-review",
        timestamp: new Date().toISOString(),
        retrievedAt: DDM_SHELTER_SOURCE.retrievedAt,
        observedAt: null,
        source: DDM_SHELTER_SOURCE,
        register,
        registerCount: register.length,
        mappableCount: register.filter(s => s.mappable).length,
        studyBoundary: DHAKA_STUDY_BOUNDARY,
        inventoryStatus: "not-imported",
        readinessStatus: "not-derived-from-listing",
        scenarioTypes: SHELTER_SCENARIO_TYPES,
        note: "The DDM page embeds structured coordinates. Source-structure counts do not establish individual location accuracy, municipal coverage or operational readiness. No records are imported and no shelter pins are published pending location and publication review.",
        note_bn: "DDM পাতায় কাঠামোবদ্ধ স্থানাঙ্ক রয়েছে। উৎসের রেকর্ডের সংখ্যা দিয়ে প্রতিটি অবস্থানের নির্ভুলতা, পৌর এলাকার আওতা বা কার্যকর প্রস্তুতি প্রতিষ্ঠিত হয় না। অবস্থান ও প্রকাশের পর্যালোচনা না হওয়া পর্যন্ত কোনো রেকর্ড আমদানি বা আশ্রয়কেন্দ্রের চিহ্ন প্রকাশ করা হয়নি।",
      }, { headers: { "cache-control": "no-store" } });
    }
  return null;
}

export async function handleFfwc(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/dhaka/ffwc ────────────────────────────────────────────────────
    // FFWC station observations and forecasts. The official FFWC API advertises
    // current water levels, warnings and short-term forecasts, but requires
    // registration for developer documentation and was unreachable from this
    // environment. The endpoint structure below follows the recommended data
    // contract; it returns unavailable until a live payload can be validated.
    // River observations remain river observations — they are not interpolated
    // into street flood depths or evacuation instructions.
    if (url.pathname === "/api/dhaka/ffwc") {
      return jsonResponse({
        status: "unavailable",
        city: "Dhaka",
        provenance: "unavailable",
        reasonCode: "ffwc-api-not-validated",
        retrievedAt: new Date().toISOString(),
        source: {
          name: "Bangladesh Water Development Board / Flood Forecasting & Warning Centre",
          name_bn: "বাংলাদেশ পানি উন্নয়ন বোর্ড / বন্যা পূর্বাভাস ও সতর্কতা কেন্দ্র",
          sourceUrl: "https://api3.ffwc.gov.bd/",
          note: "API documentation requires registration. Live payload, timestamps, units and station geometry not yet validated.",
          note_bn: "এপিআই নথিপত্রের জন্য নিবন্ধন প্রয়োজন। লাইভ পেলোড, সময়স্ট্যাম্প, একক ও স্টেশন জ্যামিতি এখনও যাচাই করা হয়নি।",
        },
        stations: RIVER_STATIONS.map(st => ({
          ...st,
          current_level_m: null,
          trend: "unavailable",
          status: "unavailable",
          readingsStatus: "unavailable",
          reasonCode: "ffwc-api-not-validated",
          observation: null,
          forecast: null,
        })),
        timestamp: new Date().toISOString(),
        note: "No live FFWC gauge feed connected. Station registry entries remain unverified reference values until the API is tested and calibrated.",
        note_bn: "কোনো সরাসরি এফডব্লুসি গেজ পাঠন সংযুক্ত নয়। স্টেশন নিবন্ধন নিবন্ধ পর্যালোচনা এবং ক্যালিব্রেশন না হওয়া পর্যন্ত রেফারেন্স মান থাকে।",
      }, { headers: { "cache-control": "no-store" } });
    }
  return null;
}

export async function handleEconomy(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/dhaka/economy ───────────────────────────────────────────────────
    // Combines Bangladesh-specific reference indicators (RMG, DSEX, EPZs) with
    // dated World Bank WDI observations where they overlap (CPI, remittance,
    // exports, FX rate). Corridor workforce/export figures are unsourced
    // constants and remain labeled reference-only.
    if (url.pathname === "/api/dhaka/economy") {
      const instruments = await getInstruments(env);
      const wbById = new Map(instruments.macro.map((m: any) => [m.id, m]));

      const indicators = MACRO_INDICATORS.map(ind => {
        const wb = (wbById.get({
          "worker-remittance": "remittance",
          "cpi-inflation-general": "inflation",
          "usd-bdt-rate": "fx-period",
        }[ind.id] || "") as any);
        if (wb && wb.status === "ok" && wb.value !== null) {
          return {
            ...ind,
            value: wb.value,
            period: wb.period,
            provenance: "reference" as const,
            source: "World Bank WDI · " + ind.source,
            source_url: wb.sourceUrl || ind.source_url,
            note: ind.note + ` (World Bank ${wb.period})`,
            note_bn: ind.note_bn,
          };
        }
        return ind;
      });

      // The corridors carry measured night-time radiance, not registry
      // figures. Workforce, export value and daily turnover were hardcoded
      // constants with no upstream and no date — they looked like data and
      // were invented. The satellite cannot count workers either, but it can
      // measure how much light a corridor leaves on, on a stated night, at a
      // stated resolution, and that is a fact with a source.
      //
      // The measurement is shared with the collage, which measures the
      // corridors and the districts in the same pass and caches the result.
      const collage = await getCollage(env, request);
      const corridors = collage?.corridors ?? [];

      const anyOk = instruments.status !== "unavailable";
      // An empty corridor list is not a city with no corridors. It is a
      // measurement that did not happen, and it says so.
      const corridorsReason = corridors.length ? null : "no-corridors-measured";
      return jsonResponse({
        status: anyOk ? "ok" : "unavailable",
        city: "Dhaka",
        country: "Bangladesh",
        provenance: instruments.status === "ok" ? "reference" : "unavailable",
        statusReason: anyOk ? "World Bank WDI annual series connected; Bangladesh-specific indicators remain reference registry." : "No dated bulletin connected.",
        reasonCode: anyOk ? null : "dated-bulletin-not-connected",
        corridorsReasonCode: corridorsReason,
        observedAt: instruments.timestamp,
        indicators,
        corridors,
        timestamp: new Date().toISOString(),
        fx: instruments.currency,
      }, { status: anyOk ? 200 : 503 });
    }
  return null;
}

export async function handlePopulation(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/dhaka/population ───────────────────────────────────────────────
    // WorldPop 2025 R2025A gridded population model, aggregated into 1 km cells.
    // Modeled estimate — not census, not current residents, not capacity.
    if (url.pathname === "/api/dhaka/population") {
      const cacheKey = "population:grid-v1";
      const { data, error } = await fetchWithCache(
        cacheKey,
        24 * 60 * 60 * 1000,
        async () => {
          const res = await env.ASSETS.fetch(new URL('/data/people-grid.json', request.url));
          if (!res.ok) throw Error('population-grid-unavailable');
          return res.json();
        },
        null,
      );
      if (!data) {
        return jsonResponse({status: 'unavailable', reasonCode: 'population-grid-unavailable', timestamp: new Date().toISOString()}, {status: 503, headers:{'cache-control':'no-store'}});
      }
      const grid = data as { columns?: string[]; cells?: unknown[][] };
      // The shape is checked before the count is published. A grid file of the
      // wrong shape must not be reported as a city of zero cells.
      if (!Array.isArray(grid.cells) || !Array.isArray(grid.columns)) {
        return jsonResponse({status: 'unavailable', reasonCode: 'population-grid-invalid', timestamp: new Date().toISOString()}, {status: 503, headers:{'cache-control':'no-store'}});
      }
      return jsonResponse({
        status: 'reference',
        provenance: 'modeled',
        source: 'WorldPop Global Demographic Data R2025A v1',
        sourceUrl: 'https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2025/BGD/v1/100m/constrained/bgd_pop_2025_CN_100m_R2025A_v1.tif',
        doi: '10.5258/SOTON/WP00839',
        license: 'CC BY 4.0',
        year: 2025,
        note: 'Modeled estimate for 2025, not census or current residents. Nodata remains unknown; valid-pixel share is not accuracy or confidence.',
        note_bn: '২০২৫ সালের মডেলভিত্তিক অনুমান, জনগণনা বা বর্তমান বাসিন্দা নয়। নোডাটা অজানা আছে; বৈধ-পিক্সেল শেয়ার নির্ভুলতা বা বিশ্বাস নয়।',
        cells: grid.cells.length,
        grid: grid.columns,
        data: grid.cells,
      }, {headers: {'cache-control': 'public, max-age=86400, stale-while-revalidate=604800'}});
    }
  return null;
}

export async function handleFacilities(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/dhaka/facilities ───────────────────────────────────────────────
    // Dated OSM school, hospital and clinic objects from Geofabrik Bangladesh extract.
    // Mapped objects only — no capacity, opening status or service catchments.
    if (url.pathname === "/api/dhaka/facilities") {
      const cacheKey = "facilities:osm-v1";
      const { data, error } = await fetchWithCache(
        cacheKey,
        24 * 60 * 60 * 1000,
        async () => {
          const res = await env.ASSETS.fetch(new URL('/data/facilities.geojson', request.url));
          if (!res.ok) throw Error('facilities-grid-unavailable');
          return res.json();
        },
        null,
      );
      if (!data) {
        return jsonResponse({status: 'unavailable', reasonCode: 'facilities-grid-unavailable', timestamp: new Date().toISOString()}, {status: 503, headers:{'cache-control':'no-store'}});
      }
      const geo = data as { features?: unknown[] };
      // The shape is checked before the count is published. A file of the wrong
      // shape must not be reported as a country of zero facilities.
      if (!Array.isArray(geo.features)) {
        return jsonResponse({status: 'unavailable', reasonCode: 'facilities-grid-invalid', timestamp: new Date().toISOString()}, {status: 503, headers:{'cache-control':'no-store'}});
      }
      const featureCount = geo.features.length;
      return jsonResponse({
        status: 'reference',
        provenance: 'community_mapped',
        source: 'OpenStreetMap contributors via Geofabrik Bangladesh extract (261028)',
        sourceUrl: 'https://download.geofabrik.de/asia/bangladesh-261028.osm.pbf',
        license: 'ODbL 1.0',
        observedAt: '2026-10-28T21:21:02Z',
        note: 'Mapped school, hospital and clinic objects only. Campus objects may duplicate institutions. Incomplete mapping; no capacity, opening status or service catchments. Ways and relations use bounding-box centres.',
        note_bn: 'শুধুমাত্র স্কুল, হাসপাতাল ও ক্লিনিক অবজেক্টের মানচিত্র। ক্যাম্পাস অবজেক্ট প্রতিষ্ঠান ডুপ্লিকেট করতে পারে। অসম্পূর্ণ মানচিত্রণ; ক্ষমতা, খোলার অবস্থা বা সেবা কভারেজ নেই। ওয়ে ও রিলেশন বাউন্ডিং-বক্স সেন্টার ব্যবহার করে।',
        objects: featureCount,
        data: geo,
      }, {headers: {'cache-control': 'public, max-age=86400, stale-while-revalidate=604800'}});
    }
  return null;
}

export async function handleTransit(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url } = ctx;
    // ── /api/dhaka/transit ───────────────────────────────────────────────────
    if (url.pathname === "/api/dhaka/transit") {
      const transitUrl = new URL("/dhaka-mrt.geojson", request.url);
      const res = await env.ASSETS.fetch(transitUrl.toString());
      if (res.ok) {
        const transit = await res.json();
        return jsonResponse({
          status: "ok",
          city: "Dhaka",
          provenance: "reference",
          transit,
        });
      }
      return jsonResponse({ status: "unavailable", reasonCode: "transit-missing" }, { status: 503 });
    }
  return null;
}
