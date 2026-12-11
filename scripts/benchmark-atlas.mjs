// Paired Chromium lab run. Serve the baseline and candidate Workers locally
// with the same two R2 archives before calling this script.
import { launch } from './lib/cdp.mjs';

const targets = process.argv.slice(2).map(raw => new URL(raw));
if (targets.length !== 2 || targets.some(url => url.protocol !== 'http:' || url.hostname !== 'localhost')) {
  throw Error('Usage: node scripts/benchmark-atlas.mjs http://localhost:<baseline> http://localhost:<candidate>');
}
const towerLongitude = 90.4075;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function measure(session, target, run, replicate, metrics) {
  const url = new URL(target);
  const id = replicate + '-' + run;
  url.search = new URLSearchParams({lang:'en', basemap:'fabric', benchmark:id});
  // Returning to the same origin lets the warm navigation reuse site assets.
  await session.send('Page.navigate', {url:url.href});
  let first;
  for (let n = 0; n < 150; n++) {
    first = await session.evaluate(`(() => {
      if (new URLSearchParams(location.search).get('benchmark') !== ${JSON.stringify(id)}) return null;
      const atlas = window.AtlasMap, m = atlas?.instance;
      if (!m?.getLayer('city-height-buildings')) return null;
      // Exercise the same centre-inspection entry point as a keyboard reader.
      const control = document.querySelector('#atlas-centre-inspection');
      const position = m.getCenter();
      if (!control || Math.abs(position.lng - ${towerLongitude}) > 0.001) return null;
      const at = m.project(position);
      if (!m.queryRenderedFeatures(at, {layers:['city-height-buildings']}).some(f => f.properties.osm_id === 'relation/12770867')) return null;
      control.click();
      const hud = document.querySelector('#atlas-observation-hud');
      if (hud.hidden || !hud.textContent.includes('152.3 m') || !hud.textContent.includes('Shanta Pinnacle')) return null;
      return {
        firstInspectionMs:Math.round(performance.now()),
        longTasks:window.benchmarkLongTasks,
      };
    })()`).catch(() => null);
    if (first) break;
    await sleep(100);
  }
  if (!first) throw Error('Correct first inspection never arrived for ' + target.origin + ' ' + id);

  let settled = false;
  for (let n = 0; n < 50 && !settled; n++) {
    settled = await session.evaluate(`(() => {
      const map = window.AtlasMap.instance;
      return !map.isMoving() && ['dhaka-pmtiles', 'city-heights', 'dhaka-waterways'].every(id =>
        map.getSource(id) && map.isSourceLoaded(id));
    })()`);
    if (!settled) await sleep(100);
  }
  const outcome = {...first, bytes:metrics.bytes, rangeResponses:metrics.ranges, archiveHeads:metrics.heads};
  if (!settled) return {...outcome, frames:0, panP95Ms:null, reason:'local-source-tiles-unsettled'};
  const pan = await session.evaluate(`new Promise(resolve => {
    const map = window.AtlasMap.instance;
    document.querySelector('#atlas-observation-hud').hidden = true;
    const frameTimes = [], start = performance.now();
    let previous = start;
    map.panBy([80,0], {duration:850});
    const record = now => {
      if (now > previous) frameTimes.push(now - previous);
      previous = now;
      if (now - start < 950) requestAnimationFrame(record);
      else {
        frameTimes.sort((a,b) => a-b);
        resolve({frames:frameTimes.length, panP95Ms:frameTimes.length >= 15 ? Math.round(frameTimes[Math.floor((frameTimes.length-1)*0.95)]) : null});
      }
    };
    requestAnimationFrame(record);
  })`);
  return {...outcome,...pan};
}

for (let replicate = 1; replicate <= 3; replicate++) {
  for (const target of (replicate % 2 ? targets : [...targets].reverse())) {
    const {session, close} = await launch();
    try {
      await session.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
      await session.send('Network.enable');
      await session.send('Network.setBlockedURLs',{urls:['https://tiles.openfreemap.org/*','https://services.arcgisonline.com/*']});
      await session.send('Network.emulateNetworkConditions',{offline:false,latency:80,downloadThroughput:1500000,uploadThroughput:750000});
      await session.send('Page.addScriptToEvaluateOnNewDocument', {
        source:`window.benchmarkLongTasks = 0;
          new PerformanceObserver(list => window.benchmarkLongTasks += list.getEntries().length).observe({entryTypes:['longtask']});`,
      });
      const requests = new Set();
      const metrics = {bytes:0,ranges:0,heads:0};
      session.on('Network.requestWillBeSent', e => {
        if (!e.request.url.startsWith(target.origin + '/')) return;
        requests.add(e.requestId);
        if (e.request.method === 'HEAD' && e.request.url.endsWith('/dhaka-buildings.pmtiles')) metrics.heads++;
      });
      session.on('Network.responseReceived', e => {
        if (requests.has(e.requestId) && e.response.status === 206 && e.response.url.endsWith('.pmtiles')) metrics.ranges++;
      });
      session.on('Network.loadingFinished', e => {
        if (requests.delete(e.requestId)) metrics.bytes += e.encodedDataLength;
      });
      for (const run of ['cold','warm']) {
        requests.clear();
        Object.assign(metrics, {bytes:0,ranges:0,heads:0});
        console.log(JSON.stringify({site:targets.indexOf(target),replicate,run,...await measure(session,target,run,replicate,metrics)}));
      }
    } finally {
      await close();
    }
  }
}
