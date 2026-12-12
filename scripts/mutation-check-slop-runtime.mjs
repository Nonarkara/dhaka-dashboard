#!/usr/bin/env node
/**
 * Mutation check for the runtime design lane.
 *
 * `test-design-slop-runtime.mjs` proves the judge fires on a planted value.
 * This proves the instrument sees a planted defect in a real rendered frame —
 * the same battery (`slop-measure.mjs`) and the same judge
 * (`design-evidence.mjs`) the audit uses, driven against a live page.
 *
 * Every mutation must produce a finding the unplanted frame does not have. A
 * plant that cannot be distinguished from the baseline proves nothing, so it is
 * reported as a failure rather than quietly skipped. Controls plant what the
 * law deliberately permits and must stay silent.
 *
 * The page is only mutated inside a headless browser; nothing is written to
 * the server.
 *
 *   node scripts/mutation-check-slop-runtime.mjs
 *   node scripts/mutation-check-slop-runtime.mjs --url http://127.0.0.1:8796
 *   node scripts/mutation-check-slop-runtime.mjs --only SP-06,SP-18
 */
import { setTimeout as delay } from 'node:timers/promises';
import { launch } from './lib/cdp.mjs';
import {
  measureExpression, READY, SWEEP_MEASURE, STRESS_APPLY, STRESS_MEASURE,
  REFUSAL_MEASURE, SCROLL_READ, attachHttpRecorder,
} from './lib/slop-measure.mjs';
import { findDesignIssues } from './lib/design-evidence.mjs';
import { waitFor, inPage, setLens, lensWitness } from './lib/atlas-audit-states.mjs';

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const BASE = argOf('--url', 'https://dhaka.nonarkara.org').replace(/\/$/, '');
const ONLY = argOf('--only', '').split(',').filter(Boolean);
const VIEWPORT = {width: 390, height: 844, scale: 100};
const LANG = 'en';
const MEASURE = measureExpression();
const OUTLOOK_PATTERN = [{urlPattern: BASE + '/api/atlas/outlook?kind=*', requestStage: 'Request'}];

const { session, close } = await launch();
const http = attachHttpRecorder(session, new URL(BASE).origin);
await session.send('Network.enable');

let outlookMode = 'pass';
session.on('Fetch.requestPaused', event => {
  const request = outlookMode === 'refuse'
    ? session.send('Fetch.fulfillRequest', {
      requestId: event.requestId, responseCode: 503,
      responseHeaders: [{name: 'Content-Type', value: 'application/json'}],
      body: Buffer.from(JSON.stringify({status: 'unavailable', reasonCode: 'mutation-forced-refusal'})).toString('base64'),
    })
    : session.send('Fetch.continueRequest', {requestId: event.requestId});
  request.catch(() => {});
});

let navigation = 0;
async function open(lens = 'city') {
  navigation += 1;
  const url = new URL(BASE);
  url.searchParams.set('lang', LANG);
  url.searchParams.set('mutation', String(navigation));
  if (url.hostname === 'localhost') url.searchParams.set('basemap', 'fabric');
  await session.send('Emulation.setDeviceMetricsOverride', {
    width: VIEWPORT.width, height: VIEWPORT.height, deviceScaleFactor: 1, mobile: false,
  });
  await session.send('Page.navigate', {url: url.href});
  await waitFor(session, '(' + READY + ').ready && new URL(location.href).searchParams.get("mutation") === ' +
    JSON.stringify(String(navigation)), 'Atlas shell');
  await session.evaluate('document.fonts.ready.then(() => true)');
  await session.evaluate(inPage(setLens, lens));
  await waitFor(session, inPage(lensWitness, lens, LANG), lens, 32000);
  http.sameOrigin.length = 0;
  http.thirdParty.length = 0;
}

const measurementsOf = async () => {
  const measured = await session.evaluate(MEASURE);
  return Object.fromEntries(Object.entries(measured)
    .filter(([key]) => key !== 'viewport' && key !== 'interactiveCount')
    .map(([key, value]) => [key, {status: 'ok', value}]));
};

/** Judge the current frame, with whatever record-level sections a pass adds. */
const judge = async (extra = {}) => {
  const measurements = await measurementsOf();
  return findDesignIssues({
    cases: [{viewport: VIEWPORT, lang: LANG, lens: 'city', ready: true,
      witness: {status: 'ready', layer: 'city'}, measurements}],
    tasks: [], sweeps: [], stress: [], refusals: [], scroll: [],
    http: {sameOrigin: [...http.sameOrigin], thirdParty: [...http.thirdParty]},
    ...extra,
  }).map(finding => `${finding.pattern}|${finding.severity}|${finding.selector}`);
};

const plant = fn => session.evaluate(inPage(fn));

const MUTATIONS = [
  {
    name: 'a sideways bleed is caught', expect: ['SP-01'],
    run: async () => {
      await plant(() => {
        const host = document.createElement('div');
        host.style.cssText = 'position:absolute;left:0;top:0;width:150vw;height:8px;';
        document.body.appendChild(host);
      });
      return judge();
    },
  },
  {
    name: 'a ten-screen page is caught', expect: ['SP-02'],
    run: async () => {
      await plant(() => {
        const host = document.createElement('div');
        host.style.cssText = 'height:12000px;';
        document.body.appendChild(host);
      });
      return judge();
    },
  },
  {
    name: 'a control buried under a panel is caught', expect: ['SP-04'],
    run: async () => {
      await plant(() => {
        const target = document.querySelector('#atlas-lens');
        const r = target.getBoundingClientRect();
        const cover = document.createElement('div');
        cover.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;background:#000;z-index:99999;`;
        document.body.appendChild(cover);
      });
      return judge();
    },
  },
  {
    name: 'a map buried under chrome is caught', expect: ['SP-04'],
    run: async () => {
      await plant(() => {
        const cover = document.createElement('div');
        cover.style.cssText = 'position:fixed;inset:0;background:#000;z-index:99999;';
        document.body.appendChild(cover);
      });
      return judge();
    },
  },
  {
    name: 'a layer above the toast tier is caught', expect: ['SP-05'],
    run: async () => {
      await plant(() => {
        const host = document.createElement('div');
        host.style.cssText = 'position:absolute;left:0;top:0;width:10px;height:10px;z-index:9999;';
        document.body.appendChild(host);
      });
      return judge();
    },
  },
  {
    name: 'a stranded last row is caught', expect: ['SP-06'],
    run: async () => {
      await plant(() => {
        const grid = document.createElement('div');
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px;width:360px;';
        for (let index = 0; index < 4; index += 1) {
          const cell = document.createElement('div');
          cell.style.cssText = 'height:40px;background:#333;';
          grid.appendChild(cell);
        }
        document.body.appendChild(grid);
      });
      return judge();
    },
  },
  {
    name: 'content wider than its box is caught', expect: ['SP-07'],
    run: async () => {
      await plant(() => {
        const box = document.createElement('div');
        box.style.cssText = 'width:200px;overflow:visible;';
        const wide = document.createElement('div');
        wide.style.cssText = 'width:900px;height:10px;';
        box.appendChild(wide);
        document.body.appendChild(box);
      });
      return judge();
    },
  },
  {
    name: 'a distorted image is caught', expect: ['SP-11'],
    run: async () => {
      await plant(() => {
        const image = document.createElement('img');
        image.id = 'mutation-image';
        image.src = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'></svg>";
        image.style.cssText = 'width:300px;height:100px;';
        document.body.appendChild(image);
      });
      await session.evaluate(`new Promise(resolve => {
        const image = document.querySelector('#mutation-image');
        if (image.complete) resolve(true); else image.addEventListener('load', () => resolve(true));
      })`);
      return judge();
    },
  },
  {
    name: 'a duplicated section is caught', expect: ['SP-03'],
    run: async () => {
      await plant(() => {
        const text = 'The river reaches carry the modelled forecast for the next three days.';
        for (const id of ['mutation-a', 'mutation-b']) {
          const section = document.createElement('section');
          section.id = id;
          section.textContent = text;
          document.body.appendChild(section);
        }
      });
      return judge();
    },
  },
  {
    name: 'container drift between sections is caught', expect: ['SP-09'],
    run: async () => {
      await plant(() => {
        const a = document.createElement('section');
        a.id = 'mutation-wide';
        a.style.maxWidth = '900px';
        a.textContent = 'One section is deliberately wide.';
        const b = document.createElement('section');
        b.id = 'mutation-narrow';
        b.style.maxWidth = '300px';
        b.textContent = 'Another is narrow.';
        document.body.append(a, b);
      });
      return judge();
    },
  },
  {
    name: 'a control the reader cannot reach is caught', expect: ['SP-13'],
    run: async () => {
      await plant(() => {
        const button = document.createElement('button');
        button.id = 'mutation-phantom';
        button.textContent = 'phantom';
        button.style.cssText = 'position:fixed;left:-9999px;top:0;';
        document.body.appendChild(button);
      });
      return judge();
    },
  },
  {
    name: 'spacing entropy is caught', expect: ['SP-18'],
    run: async () => {
      await plant(() => {
        const host = document.createElement('div');
        for (let index = 1; index <= 24; index += 1) {
          const cell = document.createElement('div');
          cell.style.padding = index + 'px';
          cell.textContent = 'x';
          host.appendChild(cell);
        }
        document.body.appendChild(host);
      });
      return judge();
    },
  },
  {
    name: 'a framework-default palette is caught', expect: ['ST-01', 'ST-09'],
    run: async () => {
      await plant(() => {
        const style = document.createElement('style');
        const defaults = ['#667eea', '#764ba2', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef', '#ec4899',
          '#3b82f6', '#10b981', '#22d3ee'];
        // Paint the defaults throughout the visible chrome. Declaring unused
        // custom properties cannot change the painted-color ratio.
        style.textContent = 'body *{color:#667eea!important;background-color:#764ba2!important;border-color:#6366f1!important}';
        const host = document.createElement('div');
        for (const value of defaults) {
          const sample = document.createElement('span');
          sample.textContent = 'sample';
          sample.style.setProperty('background-color', value, 'important');
          host.appendChild(sample);
        }
        document.body.appendChild(host);
        document.head.appendChild(style);
      });
      return judge();
    },
  },
  {
    name: 'glass is caught', expect: ['ST-03'],
    run: async () => {
      await plant(() => {
        const host = document.createElement('div');
        host.style.cssText = 'position:absolute;left:0;top:0;width:80px;height:40px;backdrop-filter:blur(6px);';
        document.body.appendChild(host);
      });
      return judge();
    },
  },
  {
    name: 'a radius is caught', expect: ['ST-04'],
    run: async () => {
      await plant(() => {
        const host = document.createElement('div');
        host.style.cssText = 'width:80px;height:40px;border-radius:16px;background:#333;';
        document.body.appendChild(host);
      });
      return judge();
    },
  },
  {
    name: 'a banned face as the voice is caught', expect: ['ST-05'],
    run: async () => {
      await plant(() => { document.body.style.fontFamily = 'Inter'; });
      return judge();
    },
  },
  {
    name: 'a fourth type size is caught', expect: ['ST-05'],
    run: async () => {
      await plant(() => {
        const host = document.createElement('p');
        host.style.fontSize = '9px';
        host.textContent = 'a fourth size';
        document.body.appendChild(host);
      });
      return judge();
    },
  },
  {
    name: 'a target below the floor is caught', expect: ['AX-02'],
    run: async () => {
      await plant(() => {
        const button = document.createElement('button');
        button.textContent = 'x';
        button.style.cssText = 'width:10px;height:10px;padding:0;';
        document.body.appendChild(button);
      });
      return judge();
    },
  },
  {
    name: 'a control with no accessible name is caught', expect: ['AX-05'],
    run: async () => {
      await plant(() => {
        const button = document.createElement('button');
        button.style.cssText = 'width:32px;height:32px;';
        document.body.appendChild(button);
      });
      return judge();
    },
  },
  {
    name: 'Bengali set below the line-height floor is caught', expect: ['AX-07'],
    run: async () => {
      await plant(() => {
        document.documentElement.style.lineHeight = '1';
        const paragraph = document.createElement('p');
        paragraph.lang = 'bn';
        paragraph.style.cssText = 'line-height:1;width:300px;';
        paragraph.textContent = 'ঢাকার নদীর অববাহিকা এবং শহরের জলবায়ু সম্পর্কে এই পর্যায়ে বিস্তারিত বিবরণ দেওয়া হয়েছে যা পর্যায়ক্রমে পরিবর্তিত হতে পারে।';
        document.body.appendChild(paragraph);
      });
      return judge();
    },
  },
  {
    name: 'a dead first-party reference is caught', expect: ['SP-17'],
    run: async () => {
      await session.evaluate(`fetch('/mutation-missing-${Date.now()}').catch(() => {})`);
      await delay(600);
      return judge();
    },
  },
  {
    name: 'a break that exists only between the measured widths is caught', expect: ['SP-01'],
    run: async () => {
      await plant(() => {
        const style = document.createElement('style');
        style.textContent = '@media (min-width:912px) and (max-width:912px) { body { width:150vw } }';
        document.head.appendChild(style);
      });
      const offenders = [];
      for (const width of [896, 912, 928]) {
        await session.send('Emulation.setDeviceMetricsOverride', {
          width, height: 900, deviceScaleFactor: 1, mobile: false,
        });
        await delay(120);
        const measured = await session.evaluate(SWEEP_MEASURE);
        if (measured.overflowX > 2 || measured.occluded.length || measured.unreachable.length || measured.blowouts.length) {
          offenders.push({width, height: 900, overflowX: measured.overflowX,
            occluded: measured.occluded, unreachable: measured.unreachable, blowouts: measured.blowouts});
        }
      }
      return judge({sweeps: [{lang: LANG, checked: 3, offenders}]});
    },
  },
  {
    name: 'a stressed frame that clips is caught', expect: ['SP-12'],
    run: async () => {
      await plant(() => {
        const box = document.createElement('div');
        box.style.cssText = 'width:120px;overflow:visible;';
        box.textContent = 'short';
        document.body.appendChild(box);
      });
      await session.evaluate(STRESS_APPLY['long-string']);
      await delay(250);
      const measured = await session.evaluate(STRESS_MEASURE);
      return judge({stress: [{viewport: VIEWPORT, lang: LANG, state: 'long-string', status: 'ok', ...measured}]});
    },
  },
  {
    name: 'a list that collapses when emptied is caught', expect: ['SP-20'],
    run: async () => {
      await plant(() => {
        const list = document.createElement('ul');
        list.style.cssText = 'margin:0;padding:0;';
        for (const text of ['a', 'b', 'c']) {
          const item = document.createElement('li');
          item.textContent = text;
          list.appendChild(item);
        }
        document.body.appendChild(list);
      });
      await session.evaluate(STRESS_APPLY['empty-list']);
      await delay(250);
      const measured = await session.evaluate(STRESS_MEASURE);
      return judge({stress: [{viewport: VIEWPORT, lang: LANG, state: 'empty-list', status: 'ok', ...measured}]});
    },
  },
  {
    name: 'a refusal that hides its row is caught', expect: ['SP-21'],
    run: async () => {
      await open('air');
      const available = await session.evaluate(REFUSAL_MEASURE);
      outlookMode = 'refuse';
      await session.send('Fetch.enable', {patterns: OUTLOOK_PATTERN});
      await open('air');
      await waitFor(session, inPage(lensWitness, 'air', LANG), 'forced refusal', 32000);
      await plant(() => { document.querySelector('#forecast-player').style.display = 'none'; });
      const refused = await session.evaluate(REFUSAL_MEASURE);
      outlookMode = 'pass';
      await session.send('Fetch.disable').catch(() => {});
      return judge({refusals: [{viewport: VIEWPORT, lang: LANG, status: 'ok', available, refused}]});
    },
  },
  {
    name: 'a scroll trap is caught', expect: ['SP-14'],
    run: async () => {
      await plant(() => {
        document.documentElement.style.cssText = 'overflow:auto;height:auto;position:static;';
        document.body.style.cssText = 'overflow:visible;height:auto;position:static;margin:0;';
        const tall = document.createElement('div');
        tall.id = 'mutation-tall';
        tall.style.cssText = 'height:4000px;width:100%;background:#222;';
        document.body.appendChild(tall);
      });
      await delay(200);
      const range = await session.evaluate(SCROLL_READ);
      if (range.height - range.inner <= 1) throw Error('the plant did not create a scroll range');
      await plant(() => { document.documentElement.style.overflow = 'hidden'; });
      const steps = [];
      let trapped = false;
      for (let index = 0; index < 6; index += 1) {
        const before = await session.evaluate(SCROLL_READ);
        await session.send('Input.dispatchMouseEvent', {
          type: 'mouseWheel', x: Math.round(VIEWPORT.width / 2), y: Math.round(VIEWPORT.height / 2),
          deltaX: 0, deltaY: 400,
        });
        await delay(120);
        const after = await session.evaluate(SCROLL_READ);
        steps.push({from: before.top, to: after.top});
        if (after.top === before.top && after.top < after.height - after.inner - 1) { trapped = true; break; }
      }
      const monotonic = steps.every((step, index) => index === 0 || step.to >= steps[index - 1].to);
      return judge({scroll: [{viewport: VIEWPORT, lang: LANG, status: 'ok', monotonic, trapped, steps}]});
    },
  },
];

const CONTROLS = [
  {
    name: 'a max-width clamp is not a bleed', silent: ['SP-01'],
    run: async () => {
      await plant(() => {
        const host = document.createElement('div');
        host.style.cssText = 'width:100%;max-width:calc(100vw - 20px);height:8px;';
        document.body.appendChild(host);
      });
      return judge();
    },
  },
  {
    name: 'a true circle is not a radius', silent: ['ST-04'],
    run: async () => {
      await plant(() => {
        const host = document.createElement('div');
        host.style.cssText = 'width:40px;height:40px;border-radius:50%;background:#333;';
        document.body.appendChild(host);
      });
      return judge();
    },
  },
  {
    name: 'a deliberate span is not a stranded row', silent: ['SP-06'],
    run: async () => {
      await plant(() => {
        const grid = document.createElement('div');
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px;width:360px;';
        for (let index = 0; index < 4; index += 1) {
          const cell = document.createElement('div');
          cell.style.cssText = 'height:40px;background:#333;' + (index === 3 ? 'grid-column:1 / -1;' : '');
          grid.appendChild(cell);
        }
        document.body.appendChild(grid);
      });
      return judge();
    },
  },
  {
    name: 'a skip link that focus reveals is not a phantom', silent: ['SP-13'],
    run: async () => {
      await plant(() => {
        const style = document.createElement('style');
        style.textContent = '#mutation-skip { position:fixed; left:-9999px; top:0; } #mutation-skip:focus { left:8px; }';
        document.head.appendChild(style);
        const link = document.createElement('a');
        link.id = 'mutation-skip';
        link.href = '#atlas-map';
        link.textContent = 'Skip to the map';
        document.body.appendChild(link);
      });
      return judge();
    },
  },
  {
    name: 'a faithful image is not distortion', silent: ['SP-11'],
    run: async () => {
      await plant(() => {
        const image = document.createElement('img');
        image.id = 'mutation-faithful';
        image.src = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'></svg>";
        image.style.cssText = 'width:100px;height:100px;';
        document.body.appendChild(image);
      });
      await session.evaluate(`new Promise(resolve => {
        const image = document.querySelector('#mutation-faithful');
        if (image.complete) resolve(true); else image.addEventListener('load', () => resolve(true));
      })`);
      return judge();
    },
  },
  {
    name: 'an honest refusal keeps its row', silent: ['SP-21'],
    run: async () => {
      await open('air');
      const available = await session.evaluate(REFUSAL_MEASURE);
      outlookMode = 'refuse';
      await session.send('Fetch.enable', {patterns: OUTLOOK_PATTERN});
      await open('air');
      await waitFor(session, inPage(lensWitness, 'air', LANG), 'forced refusal', 32000);
      const refused = await session.evaluate(REFUSAL_MEASURE);
      outlookMode = 'pass';
      await session.send('Fetch.disable').catch(() => {});
      return judge({refusals: [{viewport: VIEWPORT, lang: LANG, status: 'ok', available, refused}]});
    },
  },
];

let failures = 0;
const record = (ok, name, detail) => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${ok ? '' : `\n      ${detail}`}`);
};

try {
  await open();
  const baseline = new Set(await judge());
  console.log(`==> Runtime design mutation check against ${BASE}`);
  console.log(`  baseline findings: ${[...baseline].join(', ') || 'none'}`);

  console.log('  mutations — the instrument must catch the defect:');
  for (const mutation of MUTATIONS) {
    if (ONLY.length && !mutation.expect.some(pattern => ONLY.includes(pattern))) continue;
    try {
      await open();
      const found = await mutation.run();
      const fresh = found.filter(signature => !baseline.has(signature));
      const missing = mutation.expect.filter(pattern => !fresh.some(signature => signature.startsWith(pattern + '|')));
      const indistinguishable = mutation.expect.filter(pattern =>
        !missing.includes(pattern) && !fresh.some(signature => signature.startsWith(pattern + '|')));
      record(missing.length === 0 && !indistinguishable.length, mutation.name,
        `expected a new ${mutation.expect.join(' + ')}; new findings were ${fresh.join(', ') || 'none'}`);
    } catch (error) {
      record(false, mutation.name, `the plant failed to run: ${error.message}`);
    }
  }

  console.log('  controls — the law permits these, so the instrument must stay silent:');
  for (const control of CONTROLS) {
    try {
      await open();
      const found = await control.run();
      const wrong = found.filter(signature => !baseline.has(signature) &&
        control.silent.some(pattern => signature.startsWith(pattern + '|')));
      record(wrong.length === 0, control.name, `reported ${wrong.join(', ')} on something the law permits`);
    } catch (error) {
      record(false, control.name, `the control failed to run: ${error.message}`);
    }
  }
} finally {
  await close().catch(() => {});
}

console.log(failures === 0
  ? '✓ Runtime design mutation check: every planted defect caught, every permitted control silent'
  : `✗ Runtime design mutation check: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
