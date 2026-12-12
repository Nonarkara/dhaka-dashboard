import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, rmSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import {validateDesignEvidence, findDesignIssues, scoreDesign, DESIGN_REVIEW_CHECKS} from './lib/design-evidence.mjs';
import { pathToFileURL } from 'node:url';
import { createReceipt, applyStage, finalizeReceipt, saveReceipt, runStage, assertWriterIdle, REQUIRED_RELEASE_STAGES } from './lib/release-receipt.mjs';

const prior={id:'previous-deployment',status:'passed',exitCode:0,required:false};
const receipt=createReceipt('2026-11-25T00:00:00Z');
applyStage(receipt,prior,{output:JSON.stringify([{id:'old',created_on:'2026-11-20T00:00:00Z',versions:[{version_id:'old-version',percentage:100}]}])});
assert.equal(receipt.previousDeployment.versions[0].versionId,'old-version');
assert.equal(receipt.rollback.eligibility,'candidate-recorded');
assert.equal(receipt.rollback.automatic,false);
const failedCapture=createReceipt();applyStage(failedCapture,{...prior,status:'failed',exitCode:1});
assert.equal(failedCapture.previousDeployment,null);assert.equal(failedCapture.rollback.reasonCode,'previous-deployment-unavailable');
const stage=(id,exitCode=0)=>({id,required:true,status:exitCode?'failed':'passed',exitCode});
const good=createReceipt();
good.stages=REQUIRED_RELEASE_STAGES.map(id=>stage(id));
applyStage(good,good.stages.find(s=>s.id==='deploy'),{output:'Current Version ID: 11111111-1111-1111-1111-111111111111'});
applyStage(good,good.stages.find(s=>s.id==='live-bytes'));
applyStage(good,good.stages.find(s=>s.id==='satellite'),{gateResult:{status:'ok',reasonCode:null,coverage:1,quietLayers:[]}});
assert.equal(finalizeReceipt(good,0).outcome,'deployed-and-verified');
assert.equal(good.releaseAccepted,true);
const truncated=structuredClone(good);truncated.stages=truncated.stages.filter(s=>s.id!=='planning');
assert.equal(finalizeReceipt(truncated,0).releaseAccepted,false,'an absent required check cannot yield an accepted release');
assert.deepEqual(truncated.missingStages,['planning']);
const disguised=structuredClone(good);Object.assign(disguised.stages.find(s=>s.id==='contracts'),{required:false,status:'failed',exitCode:5});
assert.equal(finalizeReceipt(disguised,0).releaseAccepted,false,'required canonical IDs cannot be demoted by a mutable flag');assert.deepEqual(disguised.failedStages,['contracts']);
const mismatchedExit=structuredClone(good);mismatchedExit.stages.find(s=>s.id==='contracts').exitCode=5;assert.equal(finalizeReceipt(mismatchedExit,0).releaseAccepted,false,'a passed label cannot erase a nonzero command exit');
const duplicate=structuredClone(good);duplicate.stages.push(stage('live-bytes'));assert.equal(finalizeReceipt(duplicate,0).releaseAccepted,false);
const degraded=structuredClone(good);degraded.stages[degraded.stages.findIndex(s=>s.id==='satellite')]=stage('satellite',1);
applyStage(degraded,degraded.stages.find(s=>s.id==='satellite'),{gateResult:{status:'degraded',reasonCode:'satellite-health-threshold',coverage:0.7,quietLayers:['a','b']}});
assert.equal(finalizeReceipt(degraded,1).outcome,'deployed-data-health-gate-failed');
assert.equal(degraded.releaseAccepted,false,'data degradation must never erase the original failed gate');
const corrupt=structuredClone(good);corrupt.stages[corrupt.stages.findIndex(s=>s.id==='satellite')]=stage('satellite',1);
applyStage(corrupt,corrupt.stages.find(s=>s.id==='satellite'),{gateResult:{status:'failed',reasonCode:'missing-instrument',coverage:null,quietLayers:[]}});
assert.equal(finalizeReceipt(corrupt,1).outcome,'deployed-verification-failed');
const contradictory=stage('satellite');applyStage(createReceipt(),contradictory,{gateResult:{status:'failed',reasonCode:'invalid',coverage:null,quietLayers:[]}});
assert.equal(contradictory.exitCode,1);assert.equal(contradictory.reasonCode,'gate-result-exit-contradiction');
const missingResult=stage('satellite');applyStage(createReceipt(),missingResult);
assert.equal(missingResult.exitCode,1);assert.equal(missingResult.reasonCode,'gate-result-missing-or-invalid');
const interrupted=createReceipt();interrupted.stages=[{id:'contracts',required:true,status:'running'}];
assert.equal(finalizeReceipt(interrupted,130).stages[0].status,'interrupted');
assert.equal(interrupted.outcome,'not-deployed');
assert.throws(()=>assertWriterIdle({env:{GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'push'}}),/manual workflow/);
assertWriterIdle({env:{GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'workflow_dispatch'}});
assertWriterIdle({env:{},readRuns:()=>JSON.stringify([{event:'push',status:'in_progress'}])});
assert.throws(()=>assertWriterIdle({env:{},readRuns:()=>JSON.stringify([{event:'workflow_dispatch',status:'queued',databaseId:17}])}),/17 is active/);
assert.throws(()=>assertWriterIdle({env:{},readRuns:()=>{throw Error('offline');}}),/Cannot verify/);
let writerAttempts=0;
assertWriterIdle({env:{},readRuns:()=>{
  if (++writerAttempts === 1) throw Error('transient timeout');
  return '[]';
}});
assert.equal(writerAttempts,2);
assert.throws(()=>assertWriterIdle({env:{},readRuns:()=>JSON.stringify({runs:[]})}),/Cannot verify/);

const dir=mkdtempSync(join(tmpdir(),'dhaka-release-'));
try {
  const file=join(dir,'unit-receipt.json');saveReceipt(file,truncated);
  const unfinished=spawnSync(process.execPath,['scripts/lib/release-receipt.mjs','finish',file,'0'],{encoding:'utf8'});
  assert.equal(unfinished.status,1,'an incomplete receipt must make the canonical finalizer fail');assert.equal(JSON.parse(readFileSync(file,'utf8')).exitCode,1);
  saveReceipt(file,createReceipt());
  const noAuth=spawnSync(process.execPath,['scripts/lib/release-receipt.mjs','refuse',file,'credentials','cloudflare-token-not-configured'],{encoding:'utf8'});
  assert.equal(noAuth.status,1);assert.equal(JSON.parse(readFileSync(file,'utf8')).outcome,'not-deployed');
  saveReceipt(file,createReceipt());
  assert.equal(await runStage(file,'fails','software',true,process.execPath,['-e','process.stdout.write("failure evidence");process.exit(7)']),7);
  const failed=JSON.parse(readFileSync(file,'utf8')).stages[0];
  assert.equal(failed.exitCode,7);assert.equal(readFileSync(failed.log,'utf8'),'failure evidence');
  assert.equal(await runStage(file,'timeout','software',true,process.execPath,['-e','setInterval(()=>{},1000)'],{timeoutMs:40}),124);
  assert.equal(JSON.parse(readFileSync(file,'utf8')).stages[1].reasonCode,'stage-timeout');
  const previousGate=process.env.DHAKA_GATE_RESULT_PATH;
  try {
    process.env.DHAKA_GATE_RESULT_PATH=join(dir,'stale-gate.json');
    writeFileSync(process.env.DHAKA_GATE_RESULT_PATH,JSON.stringify({status:'ok',reasonCode:null,coverage:1,quietLayers:[]}));
    assert.equal(await runStage(file,'satellite','data',true,process.execPath,['-e','process.exit(0)']),1,'an old result cannot clear a crashed/missing verifier');
    assert.equal(JSON.parse(readFileSync(file,'utf8')).stages.at(-1).reasonCode,'gate-result-missing-or-invalid');
  } finally {if(previousGate===undefined)delete process.env.DHAKA_GATE_RESULT_PATH;else process.env.DHAKA_GATE_RESULT_PATH=previousGate;}


  // Exercise the real canonical shell, with fake providers only. Nothing is
  // uploaded and the command log proves ordering and stop/continue behavior.
  const root=join(dir,'repo');mkdirSync(join(root,'scripts/lib'),{recursive:true});mkdirSync(join(root,'bin'));mkdirSync(join(root,'src'));
  cpSync(resolve('scripts/deploy-live.sh'),join(root,'scripts/deploy-live.sh'));
  for (const name of ['release-receipt', 'design-evidence', 'atlas-audit-states', 'slop-patterns']) {
    cpSync(resolve('scripts/lib',name+'.mjs'),join(root,'scripts/lib',name+'.mjs'));
  }
  mkdirSync(join(root, 'public'));
  writeFileSync(join(root, 'public/index.html'), '<select id="atlas-lens"><option value="city">City</option></select>');
  writeFileSync(join(root, 'make-design.mjs'), `
import {mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {crc32,deflateSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {TASKS,TASK_VIEWPORTS} from './scripts/lib/atlas-audit-states.mjs';
import {VIEWPORTS,LANGUAGES,LENS_WIDTHS,scoreDesign,findDesignIssues,TASK_EVIDENCE,coverageOf,STRESS_VIEWPORT,CONTENT_STATES,SWEEP_WIDTHS,SCROLL_SURFACES,DESIGN_REVIEW_CHECKS,designReviewTrees} from './scripts/lib/design-evidence.mjs';
const local=process.argv.includes('local');
const time=new Date().toISOString();
const out=process.env.DHAKA_RELEASE_DIR+'/'+(local?'design-preflight':'slop-runtime');
mkdirSync(out,{recursive:true});
const chunk=(code,data)=>{
  const header=Buffer.alloc(8), crc=Buffer.alloc(4);
  header.writeUInt32BE(data.length);header.write(code,4);
  crc.writeUInt32BE(crc32(Buffer.concat([header.subarray(4),data])));
  return Buffer.concat([header,data,crc]);
};
const makePng=(width,height)=>{
  const header=Buffer.alloc(13);
  header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(Buffer.alloc((width+1)*height))),chunk('IEND',Buffer.alloc(0))]);
};
const frame=(file,width=390,height=844)=>{
  const bytes=makePng(width,height);
  writeFileSync(out+'/'+file,bytes);
  return {file,sha256:createHash('sha256').update(bytes).digest('hex')};
};
const witness={status:'ready',layer:'fixture'};
const tasks=TASK_VIEWPORTS.flatMap(viewport=>LANGUAGES.flatMap(lang=>TASKS.map(task=>{
  const proof=TASK_EVIDENCE[task];
  const images=proof.images.map(state=>{
    const file=[viewport.width,viewport.height,viewport.scale,lang,task,state].join('-')+'.png';
    return frame(file,viewport.width,viewport.height);
  });
  const boxes=proof.controls.map(selector=>({selector,reachable:true,width:24,height:24}));
  const geometry={visible:true,lines:1,qualifierVisible:true,clear:10,samples:20,longest:5,controls:boxes};
  return {viewport,lang,task,witness,status:'ready',boxes,images,next:{geometry},restored:{geometry},falsifiedClippedStop:true};
})));
const cases=VIEWPORTS.flatMap(viewport=>LANGUAGES.map(lang=>({
  viewport,lang,lens:!local&&LENS_WIDTHS.has(viewport.width)?'city':'default',witness,ready:true,
  measurements:{overflowX:{value:process.env.FAIL_STAGE==='overflow'?4:0},mapShare:{value:.75},
    unreachableControls:{value:[]},occludedInteractives:{value:[]},
    foreignFamilies:{value:process.env.FAIL_STAGE==='foreign'?['Arial']:[]},
    // The rest of the battery, as a clean frame produces it. A record that
    // carries only some of these is refused by the judge, not skipped.
    viewportHeights:{value:1},zIndexes:{value:['2','60']},orphanRows:{value:[]},blowouts:{value:[]},
    mediaRatios:{value:[]},sections:{value:[]},tokenInventory:{value:{total:24,defaults:[],painted:{total:8,defaults:[]}}},
    focusRevealedControls:{value:[]},distinctSpacing:{value:['4px','8px']},glassShare:{value:0},
    radiiHistogram:{value:{}},smallTargets:{value:[]},unnamedControls:{value:[]},
    scriptLineHeight:{value:{latin:{'1.45':4},bengali:{'1.5':4}}},
    fontCensus:{value:{families:{'Barlow Semi Condensed':10},sizes:{'13px':10}}},
    scrollRange:{value:{scrollHeight:844,innerHeight:844,scrollable:false}}},
})));
const fault=local?'':process.env.FAIL_STAGE;
if(fault==='duplicate')tasks[0]=tasks[1];
if(fault==='missing-case')tasks.pop();
for (const row of cases) for (const measurement of Object.values(row.measurements)) measurement.status='ok';
const panel={panel:{height:64,visible:true},reasonVisible:true};
const sweeps=local?LANGUAGES.map(lang=>({lang,offenders:[],frames:SWEEP_WIDTHS.map(width=>({
  width,height:900,overflowX:0,occluded:[],unreachable:[],blowouts:[],
}))})):[];
if(local && process.env.FAIL_STAGE==='missing-sweep') sweeps.pop();
if(local && process.env.FAIL_STAGE==='midwidth-overflow'){
  const frame=sweeps[1].frames.find(sample=>sample.width===736);
  frame.overflowX=4;
  sweeps[1].offenders.push(frame);
}
const stress=local?LANGUAGES.flatMap(lang=>CONTENT_STATES.map(state=>({lang,state,viewport:STRESS_VIEWPORT,
  status:'ok',selector:'#atlas',applied:100,overflowX:0,clipped:[],collapsed:[],
  image:frame(['stress',lang,state].join('-')+'.png')}))):[];
const refusals=local?LANGUAGES.map(lang=>({lang,viewport:STRESS_VIEWPORT,status:'ok',available:panel,refused:panel,
  images:['before-retry','recovered'].map(state=>frame(['refusal',lang,state].join('-')+'.png')),
  recovered:panel,recoveryWitness:witness,witness:{status:'unavailable',reasonCode:'test-refusal',checkedAt:time}})):[];
const scroll=local?LANGUAGES.flatMap(lang=>SCROLL_SURFACES.map(selector=>({lang,selector,viewport:STRESS_VIEWPORT,
  status:'ok',range:{top:0,height:430,inner:300},steps:[{from:0,to:130}],monotonic:true,trapped:false}))):[];
const labelCases=['city','heritage'].flatMap(lens=>['en','bn','en'].map(lang=>({lens,lang})));
const landmarkLabels={viewport:STRESS_VIEWPORT,camera:{lng:90.3882,lat:23.7196,zoom:15,pitch:0,bearing:0},
  oldStackRejected:local?true:null,cases:labelCases.map(({lens,lang},i)=>{
    const file=['landmark',lens,lang,i].join('-')+'.png';
    return {lens,lang,id:'lalbagh-fort',imageId:'atlas-landmark-'+lang+'-lalbagh-fort',
      label:lang==='bn'?'লালবাগ কেল্লা':'Lalbagh Fort',inkPixels:100,labelBox:{x:130,y:240,width:80,height:14},
      image:frame(file)};
  })};
const report={tasks,cases,sweeps,stress,refusals,scroll,landmarkLabels,http:{sameOrigin:[],thirdParty:[]},sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),basis:local?'localhost-with-replayed-outlook':'production',falsifiers:{blockedLensTransition:true,expandedForecast:true},startedAt:fault==='stale-design'?'2026-01-01T00:00:00Z':time,capturedAt:time,
  buildId:local?'fixture-baseline':fault==='wrong-build'?'wrong-build':'fixture-build',
  base:local?'http://localhost:5555':'https://dhaka.nonarkara.org'};
report.findings=findDesignIssues(report);
report.coverage=coverageOf(report);
report.score=scoreDesign(report.findings);
if(fault==='fake-score')report.score.total=100;
writeFileSync(out+'/slop-runtime.json',JSON.stringify(report));
`);
  writeFileSync(join(root,'scripts/stamp-build-id.mjs'),'import{writeFileSync}from"node:fs";writeFileSync("src/build-id.ts",\'export const BUILD_ID = "fixture-build";\');');
  writeFileSync(join(root,'bin/gh'),'#!/bin/sh\nprintf "[]"\n',{mode:0o755});
  writeFileSync(join(root,'bin/npm'),`#!/bin/sh
printf 'npm %s\\n' "$*" >> "$COMMAND_LOG"
if [ "$*" = 'run test:browser' ]; then node make-design.mjs local; fi
if [ "$FAIL_STAGE" = preflight ] && [ "$*" = test ]; then exit 4; fi
if [ "$*" = 'run verify:satellite' ]; then
  if [ "$FAIL_STAGE" = satellite ]; then printf '{"status":"degraded","reasonCode":"upstream-absent","coverage":0.7,"quietLayers":["a","b"]}' > "$DHAKA_GATE_RESULT_PATH"; exit 1; fi
  printf '{"status":"ok","reasonCode":null,"coverage":1,"quietLayers":[]}' > "$DHAKA_GATE_RESULT_PATH"
fi
`,{mode:0o755});
  writeFileSync(join(root,'bin/npx'),`#!/bin/sh
printf 'npx %s\\n' "$*" >> "$COMMAND_LOG"
case "$*" in
 'wrangler deployments list --json') printf '[{"id":"previous","versions":[{"version_id":"old","percentage":100}]}]';;
 'wrangler deploy') printf 'Current Version ID: 11111111-1111-1111-1111-111111111111\\n';;
esac
`,{mode:0o755});
  for(const name of ['verify-live-bytes','verify-gibs-live','verify-snapshots-live','verify-people-live','verify-planning-live','slop-audit']) {
    writeFileSync(join(root,'scripts',name+'.mjs'),`import{appendFileSync}from'node:fs';appendFileSync(process.env.COMMAND_LOG,'${name}\\n');if(process.env.FAIL_STAGE==='bytes'&&'${name}'==='verify-live-bytes')process.exit(3);`);
  }
  writeFileSync(join(root,'scripts/slop-audit.mjs'),"import '../make-design.mjs';");
  const fixtureGit = (...args) => {
    const run = spawnSync('git', args, {cwd:root, encoding:'utf8'});
    assert.equal(run.status, 0, run.stderr);
    return run.stdout.trim();
  };
  fixtureGit('init', '-b', 'main');
  fixtureGit('config', 'user.email', 'fixture@example.invalid');
  fixtureGit('config', 'user.name', 'Release fixture');
  writeFileSync(join(root,'src/build-id.ts'), 'export const BUILD_ID = "fixture-baseline";');
  fixtureGit('add', '.');
  fixtureGit('commit', '-m', 'Release fixture');
  mkdirSync(join(root,'docs/evidence'),{recursive:true});
  mkdirSync(join(root,'design'));
  writeFileSync(join(root,'docs/evidence/review.md'), '# Independent review fixture\n');
  const trees = Object.fromEntries(['public','src'].map(path => [path,fixtureGit('rev-parse','HEAD:' + path)]));
  const checks = Object.fromEntries(DESIGN_REVIEW_CHECKS.map(name => [name,{
    status:'reviewed',observation:'Test fixture',evidence:['docs/evidence/review.md'],
  }]));
  writeFileSync(join(root,'design/release-review.json'), JSON.stringify({
    trees, checks, reviewer:'Independent fixture reviewer', reviewedAt:new Date().toISOString(), findings:[],
  }));
  fixtureGit('add','docs','design');
  fixtureGit('commit','-m','Independent review fixture');
  const origin = join(dir, 'origin.git');
  fixtureGit('init', '--bare', origin);
  fixtureGit('remote', 'add', 'origin', origin);
  fixtureGit('push', 'origin', 'main');
  function release(fail) {
    writeFileSync(join(root, 'src/build-id.ts'), 'export const BUILD_ID = "fixture-baseline";');
    const output=join(dir,fail||'success'),commandLog=join(dir,(fail||'success')+'.commands');
    const result=spawnSync('bash',['scripts/deploy-live.sh'],{cwd:root,encoding:'utf8',timeout:60000,
      env:{...process.env,GITHUB_ACTIONS:'false',FAIL_STAGE:fail,COMMAND_LOG:commandLog,DHAKA_RELEASE_DIR:output,PATH:join(root,'bin')+':'+process.env.PATH}});
    assert.equal(result.error,undefined,`${result.error?.message}\n${result.stdout}\n${result.stderr}`);
    return {result,receipt:JSON.parse(readFileSync(join(output,'receipt.json'),'utf8')),commands:existsSync(commandLog)?readFileSync(commandLog,'utf8'):''};
  }
  mkdirSync(join(root,'.git','dhaka-deploy-locked'));
  const locked=release('lock');assert.notEqual(locked.result.status,0);assert.equal(locked.receipt.outcome,'not-deployed');
  assert.equal(locked.commands,'');assert.ok(existsSync(join(root,'.git','dhaka-deploy-locked')),'a rejected writer cannot remove another writer lock');
  rmSync(join(root,'.git','dhaka-deploy-locked'),{recursive:true});
  fixtureGit('commit', '--allow-empty', '-m', 'Unpushed change');
  const stale=release('stale');assert.notEqual(stale.result.status,0);
  assert.equal(stale.commands,'', 'stale main cannot reach any deploy stage');
  fixtureGit('push', 'origin', 'main');
  fixtureGit('switch', '-c', 'other');
  const wrongBranch=release('branch');assert.notEqual(wrongBranch.result.status,0);
  assert.equal(wrongBranch.commands,'');
  fixtureGit('switch', 'main');
  const refused=release('preflight');assert.notEqual(refused.result.status,0);
  assert.equal(refused.receipt.deployment,'not-attempted');assert.doesNotMatch(refused.commands,/npx wrangler/);
  for (const [fault, reason] of [['overflow','blocking-design-findings'],['midwidth-overflow','blocking-design-findings'],
    ['missing-sweep','invalid-design-evidence']]) {
    const blocked=release(fault);
    assert.equal(blocked.receipt.deployment,'not-attempted',fault);
    assert.equal(blocked.receipt.stages.at(-1).reasonCode,reason,fault);
    assert.doesNotMatch(blocked.commands,/npx wrangler/,fault);
  }
  const partial=release('satellite');assert.notEqual(partial.result.status,0);
  assert.equal(partial.receipt.outcome,'deployed-data-health-gate-failed');
  assert.match(partial.commands,/verify-snapshots-live/);assert.match(partial.commands,/verify-people-live/);assert.match(partial.commands,/verify-planning-live/);
  const badBytes=release('bytes');assert.notEqual(badBytes.result.status,0);
  assert.equal(badBytes.receipt.codeVerification,'failed');assert.equal(badBytes.receipt.outcome,'deployed-verification-failed');
  assert.match(badBytes.commands,/verify-planning-live/,'independent checks must continue after a byte failure');
  const success=release('');assert.equal(success.result.status,0,success.result.stderr);
  assert.equal(success.receipt.releaseAccepted,true);assert.equal(success.receipt.buildId,'fixture-build');
  assert.equal(success.receipt.workerVersion,'11111111-1111-1111-1111-111111111111');
  assert.equal(success.receipt.design.runtimeScore.status,'incomplete','partial coverage must never be represented as 100');
  assert.equal(success.receipt.design.signoff.status,'complete','combined evidence must clear the release rubric');
  const liveReport = join(dir, 'success/slop-runtime/slop-runtime.json');
  const raw = readFileSync(liveReport, 'utf8');
  const expectedDesign = {buildId:'fixture-build', sourceCommit:success.receipt.sourceCommit, lenses:['city'],
    startedAt:success.receipt.startedAt, finishedAt:success.receipt.finishedAt};
  assert.doesNotThrow(() => validateDesignEvidence(liveReport, expectedDesign));
  const mutations = [
    report => { report.startedAt = '2026-01-01T00:00:00Z'; },
    report => { report.buildId = 'wrong-build'; },
    report => { report.sourceCommit = '0'.repeat(40); },
    report => { report.tasks[0] = report.tasks[1]; },
    report => { report.tasks.pop(); },
    report => { report.tasks.find(task=>task.task==='air').images.shift(); },
    report => { report.tasks[0].boxes = []; },
    report => { report.cases[0].measurements.overflowX.value = 4; },
    report => { report.cases[0].measurements.foreignFamilies.value = ['Arial']; },
    report => {
      report.cases[0].measurements.overflowX.value = 4;
      report.findings = findDesignIssues(report);
      report.score = scoreDesign(report.findings);
    },
    report => { report.coverage = {measured:30,declared:30}; },
    report => { report.coverage = {measured:0,declared:0}; },
    report => { report.score.total = 100; },
  ];
  for (const mutate of mutations) {
    const report = JSON.parse(raw);
    mutate(report);
    writeFileSync(liveReport,JSON.stringify(report));
    assert.throws(() => validateDesignEvidence(liveReport, expectedDesign), mutate.toString());
  }
  const failedReport=release('wrong-build');
  assert.equal(failedReport.receipt.outcome,'deployed-verification-failed');
  assert.equal(failedReport.receipt.stages.at(-1).reasonCode,'invalid-design-evidence');
  // The actual live verifier runs offline against maintained fixture data.
  // These cases prove source-health failures cannot hide contract defects.
  const preload=join(dir,'satellite-preload.mjs');
  writeFileSync(preload,`import {makePublicationFixture,refreshPublicationReadings} from ${JSON.stringify(pathToFileURL(resolve('scripts/fixtures/publication-snapshot.mjs')).href)};
const RealDate=Date,NOW=RealDate.parse('2026-11-25T12:00:00Z');
globalThis.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[NOW]));}static now(){return NOW;}};
import {recordPublicationMethods,PUBLICATION_CONTRACT_VERSION} from ${JSON.stringify(pathToFileURL(resolve('src/publication-contract.ts')).href)};
const body=makePublicationFixture();recordPublicationMethods(body);body.delivery={publicationContractVersion:PUBLICATION_CONTRACT_VERSION,source:'persistent-snapshot',ageSeconds:0,status:'fresh',collectedAt:new Date().toISOString()};
const mode=process.env.VERIFIER_FIXTURE;
const quiet=(layer,reason='no-observation-in-window')=>{for(const place of body.districts){const m=place.measurements.find(m=>m.layerId===layer);Object.assign(m,{status:'unavailable',value:null,min:null,max:null,mean:null,samples:0,coverage:0,reasonCode:reason});}};
if(['partial','two-quiet','source-fault'].includes(mode))quiet('MODIS_Combined_MAIAC_L2G_AerosolOpticalDepth',mode==='source-fault'?'colormap-unit-mismatch':'no-observation-in-window');
if(mode==='two-quiet')quiet('VIIRS_NOAA20_L3_Land_Surface_Temp_Daily_Day');
if(mode==='false-retirement')quiet('MODIS_Combined_MAIAC_L2G_AerosolOpticalDepth','mission-observations-ended');
if(mode==='low-coverage'){let count=0;for(const p of body.districts)for(const m of p.measurements)if(count++<49)Object.assign(m,{status:'unavailable',value:null,min:null,max:null,mean:null,samples:0,coverage:0,reasonCode:'cloud-or-no-observation'});}
if(mode==='missing')for(const p of body.districts)p.measurements.pop();
if(mode==='unit')body.districts[0].measurements[0].unit='invented-unit';
body.measured=body.districts.flatMap(p=>p.measurements).filter(m=>m.status==='ok').length;body.status=body.measured===body.total?'ok':'partial';body.reasonCode=body.status==='ok'?null:'some-signals-unavailable';refreshPublicationReadings(body);
globalThis.fetch=async()=>{if(mode==='transport')throw Error('fixture transport failure');return Response.json(body);};
`);
  for(const [mode,status,exit] of [
    ['healthy','ok',0],['partial','degraded',0],['two-quiet','degraded',1],['low-coverage','degraded',1],
    ['missing','failed',1],['unit','failed',1],['source-fault','failed',1],['false-retirement','failed',1],['transport','failed',1],
  ]) {
    const gatePath=join(dir,mode+'-gate.json');
    const result=spawnSync(process.execPath,['--import','./scripts/lib/ts-resolver.mjs','--import',preload,'scripts/verify-satellite-live.mjs'],{
      encoding:'utf8',timeout:30000,env:{...process.env,VERIFIER_FIXTURE:mode,DHAKA_GATE_RESULT_PATH:gatePath}});
    assert.equal(result.status,exit,`${mode}: ${result.stderr}`);
    const gate=JSON.parse(readFileSync(gatePath,'utf8'));
    assert.equal(gate.status,status,`${mode} incorrectly classified`);
    assert.ok(Array.isArray(gate.quietLayers));assert.ok(Number.isFinite(Date.parse(gate.checkedAt)));
    if(status==='failed'){assert.equal(gate.coverage,null);assert.equal(gate.reasonCode,'satellite-integrity-or-transport-failed');}
    if(mode==='two-quiet'){assert.equal(gate.quietLayers.length,2);assert.equal(gate.reasonCode,'satellite-health-threshold-failed');}
    if(mode==='low-coverage')assert.equal(gate.coverage,0.5);
  }
  console.log('✓ Actual satellite gate: healthy, acceptable partial, two quiet instruments, low coverage, missing/unit/source faults and transport classification.');
  const normalGeometry = JSON.parse(readFileSync('docs/evidence/msh-gate-20261207-normal/geometry.json', 'utf8'));
  const geometryPath = join(dir, 'geometry.json');
  const verifyGeometry = () => spawnSync(process.execPath, ['scripts/check-ui-geometry.mjs', geometryPath], {
    encoding: 'utf8', env: {...process.env, CI: 'true'},
  });
  writeFileSync(geometryPath, JSON.stringify(normalGeometry));
  assert.equal(verifyGeometry().status, 0, 'CI must accept the full bilingual matrix');
  const duplicate = [...normalGeometry];
  duplicate[0] = duplicate[1];
  writeFileSync(geometryPath, JSON.stringify(duplicate));
  const gaps = verifyGeometry();
  assert.notEqual(gaps.status, 0);
  assert.match(gaps.stderr, /matrix must be complete and unique/);
  const narrowed = spawnSync(process.execPath, ['scripts/slop-audit.mjs', '--gate', '--widths', '390'], {encoding:'utf8'});
  assert.notEqual(narrowed.status, 0);
  assert.match(narrowed.stderr, /requires all lens and width cases/);
  const workflow=readFileSync('.github/workflows/deploy.yml','utf8');
  assert.match(workflow,/^  pull_request:\n    branches: \[main\]/m);
  assert.match(workflow,/concurrency:\n  group: .*'dhaka-pr-\{0\}'.*\|\| 'dhaka-production'.*\n  cancel-in-progress: false/);
  assert.match(workflow,/^permissions:\n  contents: read\n\njobs:/m);
  assert.match(workflow,/name: Select release writer\n        if: github.event_name == 'workflow_dispatch' && inputs.release/);
  assert.match(workflow,/if: github.event_name == 'workflow_dispatch' && inputs.release && steps.cf_auth.outputs.has_token == 'true'/);
  assert.match(workflow,/Validation only — no deployment/);
  console.log('✓ Release behavior: mandatory preflight, exclusive writer checks, bounded stages, typed data results, independent checks and honest durable receipts.');
} finally {rmSync(dir,{recursive:true,force:true});}
