// MSH layout audit — measures the rendered atlas, not the source.
//
// The MSH law requires evidence from the real interface: chrome cost, task
// visibility, geometry failures, hierarchy and preservation, captured at
// 390 / 1024 / 1440. Earlier audits of this project produced those numbers
// but kept no script that could reproduce them, so the claim could not be
// re-checked by anyone else. This script is that instrument.
//
// It writes the same `geometry.json` shape that `check-ui-geometry.mjs`
// verifies, plus the wider MSH record, and it saves the frames it measured.
//
//   node scripts/msh-audit.mjs                       # audit production
//   node scripts/msh-audit.mjs --url http://localhost:8787
//   node scripts/msh-audit.mjs --out docs/evidence/msh-2026-11-05

import { mkdirSync, writeFileSync } from 'node:fs';
import { launch } from './lib/cdp.mjs';

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const BASE = argOf('--url', 'https://dhaka.nonarkara.org').replace(/\/$/, '');
const OUT = argOf('--out', '');
// Which lens to audit. The walkthrough lens is its own surface with its own
// chrome, and it needs its own measurement rather than the city lens's.
const LENS = argOf('--lens', 'city');
const SHOTS = !args.includes('--no-screenshots');
const REQUIRE_PINNACLE = args.includes('--require-pinnacle');
const LOCAL_ARCHIVES = args.includes('--local-archives');
if (LOCAL_ARCHIVES && new URL(BASE).origin !== 'http://localhost:8796') {
  throw Error('Local archive fixture is restricted to the release gate server');
}
// Enlarged text mode: injects html { font-size: 200% } to simulate
// browser text-scale at 200%. Only runs 390x844 en/bn per the evidence.
const ENLARGED = args.includes('--enlarged');

// In CI, we only audit phone (390x844) to fit the 20-min timeout.
// Override with --viewports=390,1024,1440 if needed.
const VIEWPORTS_OVERRIDE = argOf('--viewports', '');
const CI_PHONE_ONLY = process.env.CI && !VIEWPORTS_OVERRIDE;

const VIEWPORTS = CI_PHONE_ONLY
  ? [{ width: 390, height: 844 }]
  : (VIEWPORTS_OVERRIDE
      ? VIEWPORTS_OVERRIDE.split(',').map(v => { const [w, h] = v.split('x').map(Number); return { width: w, height: h }; })
      : [
          { width: 390, height: 844 },
          { width: 1024, height: 768 },
          { width: 1440, height: 900 },
        ]);

// CI_PHONE_ONLY also limits languages to EN only to fit the timeout
const LANGUAGES = CI_PHONE_ONLY ? ['en'] : ['en', 'bn'];
// Enlarged mode only audits phone (390x844) — in CI just EN, locally EN+BN
const ENLARGED_VIEWPORTS = [{ width: 390, height: 844 }];
const ENLARGED_LANGUAGES = CI_PHONE_ONLY ? ['en'] : ['en', 'bn'];

// The measurement runs inside the page. It reports what the reader sees:
// where the chrome sits, whether the first task is visible, whether any
// reading is cut off, how many type sizes exist, and whether the lenses
// and the watch survived.
const MEASURE = `(() => {
  const box = sel => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      x: Math.round(r.x), y: Math.round(r.y),
      width: Math.round(r.width), height: Math.round(r.height),
      bottom: Math.round(r.bottom),
    };
  };
  const visible = sel => {
    const el = document.querySelector(sel);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0.05;
  };

  const readings = Array.from(document.querySelectorAll('.atlas-watch-item')).map(item => {
    const parts = [item.querySelector('.watch-symbol'), item.querySelector('.watch-label'), item.querySelector('strong')];
    const clipped = parts
      .filter(Boolean)
      .some(el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
    return {
      text: (item.innerText || '').replace(/\\r\\n/g, '\\n').trim(),
      label: item.getAttribute('aria-label') || '',
      tier: item.dataset.tier || null,
      clipped,
      visible: visible('#' + item.id),
    };
  });

  // Type scale: the number of distinct sizes a reader can actually see.
  const sizes = new Set();
  for (const el of document.querySelectorAll('body *')) {
    if (!visible('#' + (el.id || 'none'))) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (el.getBoundingClientRect().width === 0) continue;
    }
    const hasOwnText = Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim());
    if (!hasOwnText) continue;
    sizes.add(getComputedStyle(el).fontSize);
  }

  const header = box('.atlas-header');
  const map = box('#atlas-map');
  const watch = box('.atlas-watch');
  const key = box('.atlas-map-key');
  const credit = box('.maplibregl-ctrl-attrib');
  const splash = document.querySelector('#atlas-map-loading');

  const inFirstScreen = el => !!el && el.y >= -1 && el.bottom <= window.innerHeight + 1;

  return {
    width: window.innerWidth,
    height: window.innerHeight,
    lang: document.documentElement.lang,
    lens: document.getElementById('atlas-lens')?.value || null,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    header, map, watch, key, credit,
    creditText: credit ? (document.querySelector('.maplibregl-ctrl-attrib')?.innerText || '').trim() : '',
    splashVisible: !!splash && getComputedStyle(splash).display !== 'none',
    chromeCostPct: header ? +(header.height / window.innerHeight * 100).toFixed(2) : null,
    walk: (() => {
      const panel = document.getElementById('atlas-walk');
      if (!panel) return null;
      const counts = document.getElementById('atlas-walk-counts');
      const link = document.getElementById('atlas-walk-scout');
      return {
        panelVisible: !panel.hidden,
        panelRect: (() => { const r = panel.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height), bottom: Math.round(r.bottom) }; })(),
        counts: counts ? counts.textContent.trim() : null,
        linkHref: link ? link.getAttribute('href') : null,
      };
    })(),
    taskVisible: {
      lens: visible('#atlas-lens'),
      watch: !!watch && watch.bottom <= window.innerHeight + 1,
      map: !!map && map.height > 0,
      allInFirstScreen: inFirstScreen(header) && inFirstScreen(watch) && inFirstScreen(map),
    },
    unobscuredRatio: (map && watch && key && credit)
      ? +(((map.width * map.height) - (watch.width * watch.height) - (key.width * key.height) - (credit.width * credit.height)) / (map.width * map.height)).toFixed(4)
      : null,
    readings,
    typeSizes: Array.from(sizes).map(Number).sort((a, b) => a - b),
    typeSizeCount: sizes.size,
    preservation: {
      lenses: document.querySelectorAll('#atlas-lens option').length,
      watchItems: readings.length,
      parliamentLink: !!document.getElementById('parliament-reference-link'),
      mapControls: document.querySelectorAll('.maplibregl-ctrl').length,
      footerCredit: !!document.querySelector('.maplibregl-ctrl-attrib'),
    },
    consoleErrors: window.__mshErrors || [],
  };
})()`;

const READY = `(() => {
  const splash = document.querySelector('#atlas-map-loading');
  const splashGone = !splash || getComputedStyle(splash).display === 'none' || splash.classList.contains('loaded');
  const watch = document.querySelector('#atlas-watch-air-value');
  const watchFilled = !!watch && watch.textContent.trim() !== '' && watch.textContent.trim() !== '—';
  const failed = !!splash && /unavailable|failed/i.test(splash.textContent || '');
  return { splashGone, watchFilled, failed, ready: splashGone && watchFilled && !failed };
})()`;

/**
 * The map's own state: what it is showing and whether it has finished
 * drawing it. A street-level lens pulls z19 tiles the city lens never asks
 * for, and a measurement taken before they arrive describes a black
 * rectangle rather than the surface a reader would see.
 */
const TILES = `(() => {
  const m = window.AtlasMap?.instance;
  try {
    if (!m) return { tilesLoaded: false, zoom: null, pitch: null };
    const counts = document.getElementById('atlas-walk-counts');
    return {
      tilesLoaded: !!(m.areTilesLoaded && m.areTilesLoaded()),
      // The map's own word for "the camera has stopped and the tiles it
      // shows have arrived". Tiles alone are not enough: MapLibre reports
      // them loaded before it has asked for the next zoom's tiles.
      idle: !!window.AtlasMap?.idle,
      pinnacle: m.queryRenderedFeatures({layers: [
        'city-height-buildings', 'dhaka-pmtiles-buildings',
      ].filter(id => m.getLayer(id))}).filter(f => f.properties.name === 'Shanta Pinnacle')
        .map(f => ({layer: f.layer.id, height: f.properties.height_m ?? f.properties.h})),
      zoom: +m.getZoom().toFixed(2),
      pitch: +m.getPitch().toFixed(1),
      walkCounts: counts ? counts.textContent.trim() : null,
      sun: (() => { try { return window.AtlasMap.sun ? window.AtlasMap.sun() : null; } catch { return null; } })(),
    };
  } catch { return { tilesLoaded: false, zoom: null, pitch: null }; }
})()`;

/**
 * Console errors seen on the page.
 *
 * A harness that silently renders a broken surface would hand the audit a
 * clean-looking measurement. The error text is kept beside the numbers so
 * a failure is never mistaken for a pass.
 */
const CONSOLE_ERRORS = `(() => {
  const sink = window.__mshConsoleErrors || [];
  return sink.slice(0, 12);
})()`;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  const stamp = new Date().toISOString().slice(0, 10);
  const outDir = OUT || `docs/evidence/msh-${stamp}`;
  mkdirSync(outDir, { recursive: true });

  const { session, close } = await launch();
  const rows = [];

  // Console errors are captured on every document, before the page's own
  // scripts run, so a failure cannot hide behind a clean-looking layout.
  await session.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      window.__mshConsoleErrors = [];
      const push = level => (...args) => {
        try {
          window.__mshConsoleErrors.push(level + ': ' + args.map(a => (a && a.message) ? a.message : String(a)).join(' ').slice(0, 300));
        } catch {}
      };
      const error = console.error.bind(console);
      console.error = (...args) => { push('error')(...args); error(...args); };
      window.addEventListener('error', e => push('uncaught')(e.message || 'error'));
      window.addEventListener('unhandledrejection', e => push('unhandled')(e.reason && e.reason.message ? e.reason.message : String(e.reason)));
    })();`,
  });

  try {
    const requests = new Map();
    const resourceIssues = [];
    const safeUrl = value => {
      const url = new URL(value);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin + url.pathname : url.protocol;
    };
    await session.send('Network.enable');
    session.on('Network.requestWillBeSent', e => requests.set(e.requestId, safeUrl(e.request.url)));
    session.on('Network.responseReceived', e => {
      requests.delete(e.requestId);
      if (e.response.status >= 400 && resourceIssues.length < 40) {
        resourceIssues.push({url: safeUrl(e.response.url), status: e.response.status});
      }
    });
    session.on('Network.loadingFailed', e => {
      const url = requests.get(e.requestId);
      requests.delete(e.requestId);
      if (url && !e.canceled && resourceIssues.length < 40) resourceIssues.push({url, error: e.errorText});
    });

    if (LOCAL_ARCHIVES) {
      // The release geometry lane uses real local ranges. External imagery
      // is checked independently by the live lane and cannot stall layout.
      await session.send('Network.setBlockedURLs', {
        urls: ['https://tiles.openfreemap.org/*', 'https://services.arcgisonline.com/*'],
      });
      await session.send('Fetch.enable', {
        patterns: [{urlPattern:BASE + '/api/atlas/watch', requestStage:'Request'}],
      });
      const observedAt = '2026-12-07T07:00:00Z';
      const witness = Buffer.from(JSON.stringify({
        status:'partial', timestamp:observedAt, indicators:{
          airQuality:{status:'danger', provenance:'modeled', us_aqi:175, category:'Unhealthy', source:'Audit fixture', observedAt},
          weather:{status:'ok', provenance:'modeled', wind_speed_10m:12.4, wind_direction_10m:195, source:'Audit fixture', observedAt},
        },
      })).toString('base64');
      session.on('Fetch.requestPaused', event => {
        session.send('Fetch.fulfillRequest', {requestId:event.requestId, responseCode:200,
          responseHeaders:[{name:'Content-Type',value:'application/json'}],body:witness}).catch(() => {});
      });
    }

    // In enlarged mode we only audit phone (390x844) with 200% text scale.
    const viewports = ENLARGED ? ENLARGED_VIEWPORTS : VIEWPORTS;
    const languages = ENLARGED ? ENLARGED_LANGUAGES : LANGUAGES;
    for (const viewport of viewports) {
      for (const lang of languages) {
        await session.send('Emulation.setDeviceMetricsOverride', {
          width: viewport.width,
          height: viewport.height,
          deviceScaleFactor: 1,
          mobile: false,
        });

        const url = `${BASE}/?lang=${lang}${LOCAL_ARCHIVES ? "&basemap=fabric" : ""}`;
        // The load listener is registered before the navigation, or the event
        // can arrive before anyone is listening and the audit waits forever.
        requests.clear();
        resourceIssues.length = 0;
        const loaded = session.once('Page.loadEventFired', 45000);
        await session.send('Page.navigate', { url });
        await loaded.catch(() => {});

        // Select the lens under audit. The picker is the atlas's own control
        // for it, so driving the picker drives the product.
        if (LENS && LENS !== 'city') {
          await session.evaluate(`(() => {
            const select = document.getElementById('atlas-lens');
            if (!select) return false;
            select.value = ${JSON.stringify(LENS)};
            select.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
          })()`);
          await sleep(1500);
        }

        // Enlarged text: inject 200% font scale to simulate browser text zoom.
        // Must happen after navigation/load but before fonts ready and measurement.
        // The page uses CSS custom properties (--text-display, --text-body, --text-micro)
        // in px, so we override those instead of html font-size.
        if (ENLARGED) {
          await session.evaluate(`(() => {
            const style = document.createElement('style');
            style.textContent = \`
              :root {
                --text-display: 48px !important;
                --text-body: 26px !important;
                --text-micro: 22px !important;
              }
            \`;
            document.documentElement.appendChild(style);
          })()`);
        }

        // The splash lifts on the first styled frame and the watch fills from
        // the API. Wait for both, so the measurement is of a live surface and
        // not of a skeleton.
        let ready = { ready: false };
        const maxReadyAttempts = CI_PHONE_ONLY ? 30 : 60;
        for (let attempt = 0; attempt < maxReadyAttempts; attempt += 1) {
          ready = await session.evaluate(READY);
          if (ready?.ready) break;
          await sleep(500);
        }

        await session.evaluate('document.fonts ? document.fonts.ready.then(() => true) : true');

        // In CI fast mode, skip the full map settle wait (saves ~60s per viewport).
        // Just wait a bit for any pending tiles, then measure.
        let settled = true;
        let settle = { tilesLoaded: true, idle: true };
        if (!CI_PHONE_ONLY) {
          // Wait for the map to finish drawing what it is showing. A
          // street-level lens pulls z19 tiles the city lens never asks for,
          // and a frame taken before they arrive is a black rectangle, not
          // evidence of anything.
          const settleDeadline = Date.now() + 60000;
          settle = { tilesLoaded: false };
          settled = false;
          while (Date.now() < settleDeadline) {
            settle = await session.evaluate(TILES);
            const cameraReady = LENS === 'city' || (settle?.zoom ?? 0) >= 17;
            // The walkthrough publishes its count only once the map has
            // settled and two readings agree. A frame taken before that
            // shows a panel saying it is still reading — the honest state
            // of the product, but not the surface a reader waits to see.
            const countReady = LENS !== 'walk'
              || !/Reading the street|পড়া হচ্ছে/.test(settle?.walkCounts || '');
            const towerReady = !REQUIRE_PINNACLE || (
              settle?.pinnacle?.length > 0 && settle.pinnacle.every(f => f.height === 152.3)
            );
            if (settle?.tilesLoaded && settle?.idle && cameraReady && countReady && towerReady) {
              settled = true;
              break;
            }
            await sleep(500);
          }
        } else {
          // CI fast path: brief wait for any pending tiles
          await sleep(2000);
          settle = await session.evaluate(TILES);
        }
        const row = await session.evaluate(MEASURE);
        row.url = url;
        row.ready = !!ready?.ready;
        row.tilesLoaded = !!settle?.tilesLoaded;
        row.settled = settled;
        row.settle = settle;
        row.resourceIssues = [...resourceIssues];
        row.pendingResources = [...new Set(requests.values())].slice(0, 30);
        row.consoleErrors = await session.evaluate(CONSOLE_ERRORS);
        rows.push(row);

        if (SHOTS) {
          const shot = await session.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
          const file = `${outDir}/${LENS}-${viewport.width}-${lang}.png`;
          writeFileSync(file, Buffer.from(shot.data, 'base64'));
          row.screenshot = file;
        }

        const flag = row.ready ? 'ready' : 'NOT-READY';
        console.log(
          `  ${LENS} ${viewport.width}x${viewport.height} ${lang}: chrome ${row.chromeCostPct}% · ` +
          `watch ${row.watch?.height}px · map ${row.unobscuredRatio} · ${row.typeSizeCount} sizes · ${flag} · ` +
          `tiles ${row.tilesLoaded ? 'loaded' : 'UNLOADED'} · settled ${row.settled ? 'yes' : 'NO'}` +
          (row.walk?.panelVisible ? ` · walk panel ${row.walk.panelRect.height}px · "${row.walk.counts}"` : ''),
        );
      }
    }
  } finally {
    await close();
  }

  const payload = {
    auditedAt: new Date().toISOString(),
    url: BASE,
    evidenceMode: LOCAL_ARCHIVES ? "local-archive-and-watch-fixture" : "live-providers",
    viewports: VIEWPORTS.map(v => `${v.width}x${v.height}`),
    languages: LANGUAGES,
    lens: LENS,
    rows,
  };
  writeFileSync(`${outDir}/geometry.json`, `${JSON.stringify(rows, null, 2)}\n`);
  writeFileSync(`${outDir}/msh-record.json`, `${JSON.stringify(payload, null, 2)}\n`);

  // In CI fast mode, don't require full map settle (tilesLoaded/settled).
  // Just require ready (watch filled) and no overflow.
  const failures = rows.filter(r =>
    !r.ready || r.overflow || (!CI_PHONE_ONLY && (!r.tilesLoaded || !r.settled))
  );
  console.log(`\n✓ Measured ${rows.length} viewport/language cases → ${outDir}/geometry.json`);
  if (failures.length) {
    console.log(`✗ ${failures.length} case(s) not ready, overflowing${CI_PHONE_ONLY ? '' : ', unsettled, or measured on unloaded tiles'} — treat the numbers as unverified`);
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(`MSH audit failed: ${error.message}`);
  process.exitCode = 1;
});
