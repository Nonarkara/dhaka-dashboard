import { setTimeout as delay } from 'node:timers/promises';

export const TASKS = ['city-inspection', 'sun', 'walk', 'people', 'economy', 'air', 'rivers'];
export const TASK_VIEWPORTS = [
  {width: 390, height: 844, scale: 100},
  {width: 1024, height: 768, scale: 100},
  {width: 1440, height: 900, scale: 100},
  {width: 320, height: 568, scale: 200},
  {width: 390, height: 844, scale: 200},
];

export async function waitFor(session, expression, label, timeoutMs = 32000) {
  const end = Date.now() + timeoutMs;
  do {
    const result = await session.evaluate(expression);
    if (result) return result;
    await delay(180);
  } while (Date.now() < end);
  throw Error(label + ' did not settle');
}

// Runs in the page. Compare application output and a layer or refusal, as
// changing the select alone establishes neither.
export function lensWitness(lens, lang) {
  const map = window.AtlasMap?.instance;
  const get = id => document.getElementById(id);
  const shown = id => !!get(id)?.checkVisibility();
  const layer = id => !!map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none';
  const status = get('atlas-layer-status')?.textContent;
  if (!map || map.isMoving() || document.documentElement.lang !== lang ||
      get('atlas-lens').value !== lens ||
      (new URL(location.href).searchParams.get('lens') || 'city') !== lens) return null;

  const reference = {
    city: 'city-height-buildings', confidence: 'dhaka-pmtiles-buildings',
    economy: 'economy-hubs', heritage: 'landmarks-points', transit: 'transit-stations',
  }[lens];
  if (reference && layer(reference)) return {status: 'ready', layer: reference};
  if (lens === 'walk' && layer('walk-massing') && shown('atlas-walk-next') &&
      get('atlas-walk-place').textContent.trim() !== '—') return {status: 'ready', layer: 'walk-massing'};
  if (lens === 'people') {
    if (layer('people-cells') && shown('people-key')) return {status: 'ready', layer: 'people-cells'};
    const {status, reasonCode, checkedAt} = get('people-key')?.dataset || {};
    if (status === 'unavailable' && reasonCode && checkedAt && shown('people-key')) return {status, reasonCode, checkedAt};
  }
  if (lens === 'air' || lens === 'rivers') {
    if (layer('outlook-cells') && shown('forecast-player') &&
        get('forecast-time')?.textContent && map.isSourceLoaded('outlook')) return {status: 'ready', layer: 'outlook-cells'};
    const refusal = get('forecast-retry')?.previousElementSibling?.textContent?.split(' · ');
    if (shown('forecast-retry') && refusal?.length === 2 && Number.isFinite(Date.parse(refusal[0]))) {
      return {status: 'unavailable', reasonCode: refusal[1], checkedAt: refusal[0]};
    }
  }
  const overlay = {cloud:'nasa-cloud', water:'nasa-water', aerosol:'nasa-aerosol', night:'nasa-night',
    radar:'rain-radar', rain:'catchment-rain-circles'}[lens];
  if (overlay && layer(overlay) && shown('atlas-layer-status') && status) return {status:'ready', layer:overlay};
  if (lens === 'haze' && shown('atlas-layer-status') && /^(Surface wind:|ভূপৃষ্ঠের বাতাস:)/u.test(status || '')) return {status:'ready', detail:status};
  if ((overlay || lens === 'haze') && shown('atlas-layer-status') && /unavailable|অনুপলব্ধ|উপাত্ত নেই/u.test(status || '')) {
    return {status:'unavailable', reasonCode:status.match(/reasonCode ([\w-]+)/)?.[1] || 'lens-source-unavailable',
      checkedAt:new Date().toISOString(), detail:status};
  }
  return null;
}

export const inPage = (fn, ...args) => '(' + fn.toString() + ')(' + args.map(x => JSON.stringify(x)).join(',') + ')';

export function setLens(lens) {
  const control = document.querySelector('#atlas-lens');
  control.value = lens;
  control.dispatchEvent(new Event('change', {bubbles:true}));
}

function controlBox(selector, scroll = false, includeDisabled = false) {
  const control = document.querySelector(selector);
  if (!control || (control.disabled && !includeDisabled) || !control.checkVisibility()) return null;
  if (scroll) control.scrollIntoView({block:'nearest', inline:'nearest'});
  const {x, y, width, height} = control.getBoundingClientRect();
  // A wrapped link's enclosing rectangle can have its centre between two
  // lines. Hit-test the actual line rectangles of the interactive element.
  const target = [...control.getClientRects()].map(rect => ({
    x:rect.x + rect.width / 2,
    y:rect.y + rect.height / 2,
  })).find(point => control.contains(document.elementFromPoint(point.x, point.y)));
  return {selector, x, y, width, height, target, reachable:!!target};
}

async function clickAt(session, x, y) {
  await session.send('Input.dispatchMouseEvent', {type:'mousePressed', x, y, button:'left', clickCount:1});
  await session.send('Input.dispatchMouseEvent', {type:'mouseReleased', x, y, button:'left', clickCount:1});
}

async function click(session, selector, boxes) {
  const box = await waitFor(session, inPage(controlBox, selector, true), selector, 4000);
  boxes.push(box);
  if (!box.reachable) throw Error(selector + ' centre is obscured');
  await clickAt(session, box.target.x, box.target.y);

}

async function key(session, key, virtualKey) {
  const params = {key, windowsVirtualKeyCode:virtualKey};
  await session.send('Input.dispatchKeyEvent', {type:'rawKeyDown', ...params});
  await session.send('Input.dispatchKeyEvent', {type:'keyUp', ...params});
}

function renderedPoint(layer, featureId) {
  const m = window.AtlasMap.instance;
  const canvas = m.getCanvas();
  const rect = canvas.getBoundingClientRect();
  const features = m.queryRenderedFeatures({layers:[layer]});
  for (const f of features) {
    if (featureId && f.properties.osm_id !== featureId) continue;
    if (f.geometry.type === 'Point') {
      const p = m.project(f.geometry.coordinates);
      if (document.elementFromPoint(rect.x+p.x, rect.y+p.y) === canvas) {
        return {x:rect.x+p.x, y:rect.y+p.y, name:f.properties.name, nameBn:f.properties.name_bn, id:f.properties.id};
      }
    }
  }
  for (let y = 10; y < rect.height; y += 10) for (let x = 10; x < rect.width; x += 10) {
    if (document.elementFromPoint(rect.x+x, rect.y+y) !== canvas) continue;
    const f = m.queryRenderedFeatures([x,y], {layers:[layer]})[0];
    if (f && featureId && f.properties.osm_id !== featureId) continue;
    if (f) return {x:rect.x+x, y:rect.y+y, name:f.properties.name, nameBn:f.properties.name_bn, id:f.properties.id};
  }
  return null;
}

// Measure the coverage of the data itself. DOM hit-testing alone cannot tell
// whether the map still exposes a forecast cell or a model reach.
export function forecastCoverage() {
  const m = window.AtlasMap.instance, canvas = m.getCanvas();
  const rect = canvas.getBoundingClientRect(), panel = document.querySelector('#forecast-player');
  const counts = {covered:0, reachable:0};
  for (let y=10; y<rect.height; y+=20) for(let x=10; x<rect.width; x+=20) {
    if (!m.queryRenderedFeatures([x,y], {layers:['outlook-cells']}).length) continue;
    const hit = document.elementFromPoint(rect.x+x, rect.y+y);
    if (panel.contains(hit)) counts.covered++;
    if (hit === canvas) counts.reachable++;
  }
  const panelBox = panel.getBoundingClientRect();
  return {selector:'#forecast-player', ...counts, panelHeight:panelBox.height,
    panelBounds:{left:panelBox.left, right:panelBox.right, top:panelBox.top, bottom:panelBox.bottom}};
}

export function verifyForecastMap(coverage, viewport) {
  if (coverage.reachable < 1) throw Error('No rendered forecast data is reachable: ' + JSON.stringify(coverage));
  if (viewport.width > 600) return;
  const maximum = viewport.scale === 200 ? 100 : 80;
  if (coverage.panelHeight > maximum) {
    throw Error('Initial phone forecast exceeds its ' + maximum + ' px height budget: ' + JSON.stringify(coverage));
  }
}

export async function falsifyLensWitness(session, lang) {
  const selector = '#atlas-lens';
  const inspect = (selector, lang, switchLens, witness) => {
    const input = document.querySelector(selector);
    const block = event => event.stopImmediatePropagation();
    input.addEventListener('change', block, {capture:true, once:true});
    switchLens('walk');
    const detected = input.value === 'walk' && witness('walk', lang) === null;
    switchLens('city');
    return detected;
  };
  const falsified = await session.evaluate(`(${inspect})(${JSON.stringify(selector)},${JSON.stringify(lang)},${setLens},${lensWitness})`);
  if (!falsified) throw Error('The state witness accepted a blocked lens transition');
}

export async function performTask(session, task, witness, capture, viewport, falsifyForecast = false) {
  const boxes = [];
  const open = selector => click(session, selector, boxes);
  const evalPage = (fn, ...args) => session.evaluate(inPage(fn, ...args));
  const wait = (fn, label) => waitFor(session, inPage(fn), label, 12000);
  const hud = '#atlas-observation-hud';
  const readHud = owner => evalPage(owner => {
    const node = document.querySelector('#atlas-observation-hud');
    return node.checkVisibility() && node.dataset.owner === owner && node.innerText;
  }, owner);
  if (witness.status === 'unavailable') {
    if (task === 'people') await open('#people-key > summary');
    await capture('refusal');
    return {status:'unavailable', witness, boxes};
  }

  switch (task) {
    case 'city-inspection': {
      const point = await waitFor(session, inPage(renderedPoint, 'city-height-buildings', 'relation/12770867'), 'Pinnacle hit');
      await clickAt(session, point.x, point.y);
      const pointer = await readHud('feature');
      await open(hud + ' .modal-close-btn');
      await open('.atlas-lens-story > summary');
      const box = await evalPage(controlBox, '#atlas-centre-inspection', true);
      if (!box?.reachable) throw Error('Centre inspection action is obscured');
      boxes.push(box);
      await session.evaluate('document.querySelector("#atlas-centre-inspection").focus()');
      await key(session, ' ', 32);
      const keyboard = await waitFor(session, inPage(() => {
        const h = document.querySelector('#atlas-observation-hud');
        const s = document.querySelector('#atlas-centre-inspection-status');
        return h.checkVisibility() ? h.innerText : (s.textContent || null);
      }), 'Pinnacle keyboard inspection', 3500);
      if (![pointer, keyboard].every(detail => detail && /152\.3 m/.test(detail) && /120 m/.test(detail))) {
        throw Error('Pinnacle inspection differs: ' + JSON.stringify({pointer, keyboard}));
      }
      await capture('inspection');
      await open(hud + ' .modal-close-btn');
      return {status:'ready', boxes, detail:keyboard, point};
    }
    case 'sun': {
      await open('.atlas-lens-story > summary');
      const read = () => evalPage(() => ({
        time:document.querySelector('#atlas-sun-readout').textContent,
        light:window.AtlasMap.instance.getLight().position,
      }));
      const initial = await read();
      const box = await waitFor(session,
        inPage(() => {
          const slider = document.querySelector('#atlas-sun-scrubber');
          if (!slider?.checkVisibility()) return null;
          slider.focus({preventScroll:true});
          slider.scrollIntoView({block:'center', inline:'nearest'});
          return true;
        }), 'sun control', 4000) && await evalPage(controlBox, '#atlas-sun-scrubber');
      if (!box?.reachable) throw Error('Sun scrubber is obscured');
      boxes.push(box);
      await session.evaluate('document.querySelector("#atlas-sun-scrubber").focus()');
      await key(session, 'Home', 36);
      const manual = await read();
      if (manual.time === initial.time || JSON.stringify(manual.light) === JSON.stringify(initial.light)) throw Error('Sun scrub did not change the time and light');
      await capture('manual');
      await open('#atlas-sun-live');
      const live = await read();
      if (live.time !== initial.time) throw Error('Live sun failed to reset');
      return {status:'ready', boxes, initial, manual, live};
    }
    case 'walk': {
      const place = () => ({
        label:document.querySelector('#atlas-walk-place').textContent,
        camera:window.AtlasMap.camera.center,
      });
      const first = await evalPage(place);
      await open('#atlas-walk-next');
      const next = await waitFor(session, '(function(){const p='+inPage(place)+';return p.label!=='+JSON.stringify(first.label)+'&&!window.AtlasMap.instance.isMoving()&&p})()', 'next viewpoint');
      await capture('next');
      await open('#atlas-walk-prev');
      const restored = await waitFor(session, '(function(){const p='+inPage(place)+';return p.label==='+JSON.stringify(first.label)+'&&!window.AtlasMap.instance.isMoving()&&p})()', 'previous viewpoint');
      if (JSON.stringify(first.camera) !== JSON.stringify(restored.camera) ||
          JSON.stringify(next.camera) === JSON.stringify(first.camera)) throw Error('Walk camera did not follow the stop');
      return {status:'ready', boxes, first, next, restored};
    }
    case 'people': {
      await open('#people-key > summary');
      const box = await evalPage(controlBox, '#people-cell', true);
      if (!box?.reachable) throw Error('People cell selector is obscured');
      boxes.push(box);
      const cell = await evalPage(() => {
        const s = document.querySelector('#people-cell');
        s.selectedIndex = 2;
        s.dispatchEvent(new Event('change', {bubbles:true}));
        return s.value;
      });
      const detail = await readHud('people');
      if (!cell || !detail || !detail.includes(cell) || !detail.includes('WorldPop') || !detail.includes('OSM')) throw Error('People cell source or coverage did not render');
      await capture('cell');
      await open('#people-close');
      if (await readHud('people')) throw Error('People cell detail did not close');
      return {status:'ready', boxes, cell, detail};
    }
    case 'economy': {
      const point = await waitFor(session, inPage(renderedPoint, 'economy-hubs'), 'reachable economic hub');
      await clickAt(session, point.x, point.y);
      const detail = await readHud('feature');
      if (!detail || ![point.name,point.nameBn].some(name => name && detail.includes(name))) throw Error('Selected economic hub detail did not render');
      await open(hud + ' .modal-close-btn');
      const opener = '#atlas-watch-traffic';
      await open(opener);
      const corridor = await wait(() => {
        const grid = document.querySelector('#economy-corridors-grid');
        return grid.checkVisibility() && !/Loading|লোড/u.test(grid.innerText) && grid.innerText.trim().slice(0,500);
      }, 'corridor evidence');
      await capture('corridors');
      await key(session, 'Escape', 27);
      if (!(await session.evaluate('document.activeElement.id === "atlas-watch-traffic" && !document.querySelector("#economy-dialog").open'))) {
        throw Error('Closing corridor evidence did not restore focus');
      }
      return {status:'ready', boxes, detail, corridor, point};
    }
    case 'air':
    case 'rivers': {
      const readCoverage = `(() => {const counts = ${inPage(forecastCoverage)}; return counts.covered + counts.reachable ? counts : null})()`;
      const coverage = await waitFor(session, readCoverage, 'painted forecast cells', 12000);
      verifyForecastMap(coverage, viewport);
      if (viewport.width <= 600) {
        for (const selector of ['.atlas-lens-story > summary', '.maplibregl-ctrl-zoom-out']) {
          const box = await evalPage(controlBox, selector, false, true);
          const bounds = coverage.panelBounds;
          const overlaps = box && bounds.left < box.x + box.width && bounds.right > box.x &&
            bounds.top < box.y + box.height && bounds.bottom > box.y;
          if (!box?.reachable || overlaps) {
            throw Error('SP-04 ' + selector + ' covered by the initial forecast: ' + JSON.stringify({box,bounds}));
          }
          boxes.push(box);
        }
      }
      if (falsifyForecast) {
        await session.evaluate('document.querySelector("#forecast-disclosure").open = true');
        const expanded = await evalPage(forecastCoverage);
        await session.evaluate('document.querySelector("#forecast-disclosure").open = false');
        let rejected = false;
        try { verifyForecastMap(expanded, viewport); } catch { rejected = true; }
        if (!rejected) throw Error('Forecast map budget accepted the original expanded phone layout');
      }
      const point = await waitFor(session, inPage(renderedPoint, 'outlook-cells'), 'reachable forecast feature');
      await capture('map');
      if (task === 'rivers') {
        await clickAt(session, point.x, point.y);
        const reach = await readHud('outlook');
        if (!reach || !reach.includes('m³/s')) throw Error('Selected model reach did not open');
        await capture('reach');
        await open('#forecast-inspection-close');
        if (!(await session.evaluate('document.activeElement === window.AtlasMap.instance.getCanvas()'))) {
          throw Error('Closing the model reach did not return focus to the map');
        }
      }
      if (await session.evaluate('document.querySelector("#forecast-disclosure").open === false')) await open('#forecast-disclosure > summary');
      const range = await waitFor(session, inPage(controlBox, '#forecast-range', true), '#forecast-range', 4000);
      if (!range?.reachable) throw Error('Forecast slider is obscured: ' + JSON.stringify(range));
      boxes.push(range);
      const first = await session.evaluate('document.querySelector("#forecast-time").textContent');
      await session.evaluate('document.querySelector("#forecast-range").focus()');
      await key(session, 'ArrowRight', 39);
      const next = await session.evaluate('document.querySelector("#forecast-time").textContent');
      if (next === first) throw Error('Forecast time did not advance');
      await open('.forecast-sources > summary');
      const source = await waitFor(session, inPage(controlBox, '.forecast-sources a', true), 'forecast source', 4000);
      if (!source?.reachable) throw Error('Forecast source is obscured: ' + JSON.stringify(source));
      boxes.push(source);
      await capture('source');
      return {status:'ready', boxes, coverage, point, first, next, falsifiedExpanded:falsifyForecast};
    }
  }
}
