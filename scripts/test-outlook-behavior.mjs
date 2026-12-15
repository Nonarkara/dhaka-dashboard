import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const nativeRequire = createRequire(import.meta.url);
// Fresh module graph per load() call (see test-instruments-behavior.mjs).
function load(name = 'outlook') {
  const modules = new Map();
  const evaluate = modName => {
    if (modules.has(modName)) return modules.get(modName);
    const m = { exports: {} };
    modules.set(modName, m.exports);
    const js = ts.transpileModule(readFileSync(`src/${modName}.ts`, 'utf8'), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText;
    new Function('require', 'module', 'exports', js)(path => path.startsWith('.') ? evaluate(path.replace('./', '').replace('.js', '')) : nativeRequire(path), m, m.exports);
    return m.exports;
  };
  return evaluate(name);
}
const { normalizeOutlook, getOutlook } = load();
const now=Date.parse('2026-10-28T00:00Z');
const air={latitude:24,longitude:90.4,hourly_units:{pm2_5:'μg/m³'},hourly:{time:['2026-10-27T21:00','2026-10-28T00:00','2026-10-28T01:00','2026-10-28T03:00','2026-10-28T06:00'],pm2_5:[99,0,3,null,42]}};
const output=normalizeOutlook([air,air],'air',now);
assert.equal(output.frames.length,3); assert.equal(output.frames[0].cells.length,1); assert.equal(output.frames[0].cells[0].value,0); assert.equal(output.frames[1].cells[0].value,null);
assert.throws(()=>normalizeOutlook({...air,hourly_units:{pm2_5:'ppm'}},'air',now));
assert.throws(()=>normalizeOutlook(air,'air',now+10*86400000));
const flood={latitude:25.075,longitude:91.375,daily_units:{river_discharge:'m³/s',river_discharge_p25:'m³/s',river_discharge_p75:'m³/s'},daily:{time:['2026-10-28','2026-10-29'],river_discharge:[450,430],river_discharge_p25:[440,null],river_discharge_p75:[470,450]}};
const f=normalizeOutlook(flood,'flood',now);assert.equal(f.frames[0].cells[0].p25,440);assert.equal(f.frames[1].cells[0].p25,null);
assert.equal(f.frames[0].cells[0].place,'Sunamganj Sadar');
assert.equal(f.frames[0].cells[0].stationMatchStatus,'unvalidated');
assert.equal(f.frames[0].cells[0].seriesMaximum,450);
assert.equal(f.frames[0].cells[0].bankfull_q,null);
assert.equal(f.frames[0].cells[0].harvestGuidanceStatus,'unavailable');
assert.equal(f.reaches[0].warningStatus,'unavailable');
for(const reading of [...f.frames.flatMap(x=>x.cells),...f.reaches]) {
  for(const unsafe of ['riskLevel','peakLeadHours','arrivalLeadHours','harvestAdvisory'])assert.equal(reading[unsafe],undefined,unsafe);
}
const late={...flood,daily:{...flood.daily,time:['2026-10-28','2026-11-04'],river_discharge:[100,1000]}};
const delayed=normalizeOutlook(late,'flood',now);
assert.equal(delayed.reaches[0].seriesMaximumValidAt,'2026-11-04T00:00:00Z');
assert.equal(delayed.reaches[0].warningStatus,'unavailable','a seven-day maximum is not a72h warning');
const empty=normalizeOutlook([flood,{...flood,latitude:24.925,longitude:91.875,daily:{...flood.daily,river_discharge:[null,null]}}],'flood',now);
assert.equal(empty.reaches[1].seriesMaximum,null);assert.equal(empty.reaches[1].warningStatus,'unavailable','missing data is never safe');
const zero=normalizeOutlook({...flood,daily:{...flood.daily,river_discharge:[0,0]}},'flood',now);
assert.equal(zero.reaches[0].seriesMaximum,0,'a real zero is retained');
const original=globalThis.fetch;globalThis.fetch=async()=>{throw Error('offline')};
const missing=await getOutlook('flood'); assert.equal(missing.status,'unavailable');assert.ok(missing.reasonCode&&missing.timestamp);assert.deepEqual(missing.frames,[]);globalThis.fetch=original;
const context={document:{addEventListener(){}}};
// Exercise the actual classifier, including Parliament government tags and unknown native tiles.
const win={addEventListener(){}};vm.runInNewContext(readFileSync('public/design.js','utf8'),{window:win,document:context.document});
for(const [tags,kind] of [[{building:'yes'},'unknown'],[{office:'government',building:'yes'},'civic'],[{building:'apartments'},'apartments'],[{amenity:'school',building:'yes'},'education'],[{building:'hospital'},'healthcare'],[{building:'mosque'},'mosque'],[{building:'warehouse'},'industry'],[{building:'office'},'commerce']])assert.equal(win.DhakaDesign.classify(tags),kind);
console.log('✓ Outlook behavior: native steps, valid horizon, duplicate cells, real zero vs missing, units, ensemble quartiles, offline envelope and mapped-use classification');
const nodes=new Map();
function element(id) { if(!nodes.has(id))nodes.set(id,{id,hidden:true,open:true,dataset:{},style:{},value:0,textContent:'',innerHTML:'',getBoundingClientRect:()=>({height:26}),addEventListener(name,fn){this[name]=fn;}}); return nodes.get(id); }
const requests=[],ticks=new Map(),events={},framesDrawn=[],focuses=[];
let tickId=0;
const doc={documentElement:{lang:'en'},hidden:false,getElementById:id=>id==='forecast-disclosure'&&!nodes.has(id)?null:element(id),addEventListener:(name,fn)=>events[name]=fn};
const playerWin={addEventListener:(name,fn)=>events[name]=fn};
const model={status:'ok',source:'CAMS',sourceUrl:'https://open-meteo.com/en/docs/air-quality-api',fetchedAt:'2026-10-28T00:00Z',unit:'μg/m³',frames:[0,3,6].map((h,i)=>({validAt:`2026-10-28T0${h}:00:00Z`,cells:[{latitude:24,longitude:90.4,value:[22,43,null][i],p25:null,p75:null}]}))};
vm.runInNewContext(readFileSync('public/forecast.js','utf8'),{window:playerWin,document:doc,Date,AbortSignal,ResizeObserver:class{observe(){}},setInterval:fn=>{ticks.set(++tickId,fn);return tickId},clearInterval:id=>ticks.delete(id),fetch:()=>new Promise(resolve=>requests.push(resolve))});
const layers=new Map(),sources=new Map(),handlers=[];
const m={on:(event,layer,fn)=>handlers.push({event,layer,fn}),getLayer:id=>layers.get(id),getSource:id=>sources.get(id),addLayer:l=>layers.set(l.id,l),removeLayer:id=>layers.delete(id),removeSource:id=>sources.delete(id),addSource:(id,s)=>{framesDrawn.push(s.data);sources.set(id,{setData:d=>framesDrawn.push(d)})},getMinZoom:()=>9,setMinZoom(){},fitBounds:(...args)=>focuses.push(args)};
const flush=async()=>{await new Promise(r=>setImmediate(r));};
await playerWin.AtlasForecast.activate('air');playerWin.AtlasForecast.attach(m);assert.equal(requests.length,1);
requests.shift()({ok:false,json:async()=>({status:'unavailable'})});await flush();assert.equal(focuses.length,0);
element('forecast-retry').onclick();requests.shift()({ok:true,json:async()=>model});await flush();
assert.equal(focuses.length,1,'retry after early selection must locate data');assert.equal(ticks.size,0,'paused by default');
playerWin.matchMedia=query=>({matches:query.includes('max-width')});
nodes.delete('forecast-disclosure');
await playerWin.AtlasForecast.activate('air');
assert.match(element('forecast-player').innerHTML,/<details id="forecast-disclosure"\s*>/,'phone forecast must start folded');
element('forecast-disclosure').open=true;
element('forecast-play').onclick();assert.equal(ticks.size,1);[...ticks.values()][0]();assert.equal(framesDrawn.at(-1).features[0].properties.value,43);element('forecast-play').onclick();assert.equal(ticks.size,0);
element('forecast-range').oninput({target:{value:'2'}});assert.equal(framesDrawn.at(-1).features.length,0,'null remains absent, not a zero');
const oldRequest=playerWin.AtlasForecast.activate('rivers');const newRequest=playerWin.AtlasForecast.activate('air');requests.pop()({ok:true,json:async()=>model});await newRequest;requests.shift()({ok:true,json:async()=>({...model,unit:'m³/s'})});await oldRequest;assert.match(element('forecast-player').innerHTML,/PM2.5/,'late prior response cannot replace current lens');
await playerWin.AtlasForecast.activate('city');assert.equal(layers.size,0);
const badQuartiles=normalizeOutlook({...flood,daily:{...flood.daily,river_discharge_p25:[500,500],river_discharge_p75:[400,400]}},'flood',now);assert.equal(badQuartiles.frames[0].cells[0].p25,null);
console.log('✓ Actual player: early selection, failed-first-load retry focus, paused start, play/pause, scrub missing frame, response race and folded phone playback');

assert.equal(handlers.filter(h=>h.layer==='outlook-cells').length,1,'click handler is attached once across lens switches');
const floodModel={...model,unit:'m³/s',frames:[0,1].map(i=>({validAt:`2026-10-${28+i}T00:00:00Z`,cells:[{id:'reach1',place:'Sunamganj',latitude:25.075,longitude:91.375,value:0,p25:0,p75:0,seriesMaximum:0,seriesMaximumValidAt:'2026-10-28T00:00:00Z',usableDays:2,totalDays:2}]}))};
const active=playerWin.AtlasForecast.activate('rivers');requests.shift()({ok:true,json:async()=>floodModel});await active;
handlers.find(h=>h.layer==='outlook-cells').fn({features:[{properties:{id:'reach1'}}]});
assert.equal(element('atlas-observation-hud').hidden,false);
assert.match(element('atlas-observation-hud').innerHTML,/0.0–0.0/);
assert.doesNotMatch(element('forecast-harvest-card').textContent,/safe|defer|Emergency/);
element('forecast-range').oninput({target:{value:'1'}});assert.equal(element('atlas-observation-hud').hidden,true,'scrub closes stale inspection');
console.log('✓ Warning regression: seven-day maxima, zero, missing reaches, neutral warning status, one click handler and stale inspection closure');

// User input and hidden-page exit must leave playback paused until requested.
element('forecast-play').onclick();assert.equal(ticks.size,1);
element('forecast-disclosure').open=false;
element('forecast-disclosure').toggle();
assert.equal(ticks.size,0,'folding the player pauses playback');
element('forecast-play').onclick();assert.equal(ticks.size,1);
handlers.find(h=>h.event==='dragstart').layer({originalEvent:{}});assert.equal(ticks.size,0,'manual map drag pauses forecast');
element('forecast-play').onclick();doc.hidden=true;events.visibilitychange();assert.equal(ticks.size,0,'hidden page pauses');
doc.hidden=false;assert.equal(ticks.size,0,'return never restarts motion');
element('forecast-play').onclick();events.pagehide();assert.equal(ticks.size,0,'page exit pauses');
playerWin.matchMedia=()=>({matches:true});element('forecast-play').onclick();assert.equal(ticks.size,0,'reduced motion prevents playback');
console.log('✓ Motion lifecycle: explicit play, manual input, hidden page, exit and reduced motion');
