import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vehicles from '../src/routes/vehicles.js';
import tunes from '../src/routes/tunes.js';
import {planLocalBuild} from '../src/services/workshop-build.js';
import {personalBaselines} from '../src/services/workshop-history.js';
import {generateTelemetryTuningRecommendations as diagnose} from '../src/services/physics/telemetry-tuning-recommendations.js';
import {validateTunePayload} from '../src/services/upgrade-catalog.js';

function call(router,method,url,req){
  const handler=router.stack.find(l=>l.route?.path===url && l.route.methods[method]).route.stack.at(-1).handle;
  return new Promise((resolve,reject)=>{let code=200;handler(req,{status(n){code=n;return this},json(body){resolve({code,body})}},reject)});
}
test('范围端点允许零，使用相同构型读取及保存，换档数隔离',async()=>{
  const id='range_test';const params={id}, capabilities={buildLabel:'七档公路',transmission:'gears',gearCount:7,driveType:'rwd'};
  const body={parameter:'gear_1',parts:{},capabilities,driveType:'rwd',range:{min:0,max:4,step:0.025}};
  const put=b=>call(vehicles,'put','/:id/upgrades/range',{params,body:b});
  assert.equal((await put({...body,range:{min:1,max:2,step:0}})).code,422);
  assert.equal((await put({...body,parameter:'downforce_front'})).code,422);
  assert.equal((await put(body)).code,200);
  assert.equal((await put({...body,capabilities:{...capabilities,buildLabel:''}})).code,422);
  const get=cap=>call(vehicles,'get','/:id/upgrades',{params,query:{capabilities:JSON.stringify(cap),driveType:'rwd'}});
  const field=res=>res.body.tuneParameters.find(p=>p.id==='gear_1');
  assert.equal(field(await get(capabilities)).rangeConfidence,'player_confirmed');
  assert.equal(field(await get({...capabilities,buildLabel:'另一套悬挂'})).rangeConfidence,'vehicle_specific_unknown');
  assert.equal(field(await get({...capabilities,gearCount:8})).rangeConfidence,'vehicle_specific_unknown');
  assert.equal(validateTunePayload(null,{vehicleId:id,driveType:'rwd',tuningCapabilities:capabilities,drivetrain:{gear1:3.021}}).valid,false);
});
test('本地保留安装件并按上界选择，最高 PI 不足时返回不可行',()=>{
  const p={...JSON.parse(fs.readFileSync(new URL('../src/config/upgrades/1098.json',import.meta.url))),id:'1098'};
  const r=planLocalBuild(p,{suspension:{optionId:'race'}},700,'road');
  assert.equal(r.parts.suspension.optionId,'race');assert.ok(r.withinTarget);assert.ok(r.prediction.maxPi<=700);assert.ok(r.added.length>0);
  assert.equal(planLocalBuild(p,{},500,'road').withinTarget,false);
});
test('历史成绩按快照、赛道版本与 PI 分组，只用重复出现的症状',async()=>{
  const signal={id:'front',title:'前轴滑移',changes:[{key:'frontDiffAccel',delta:-5}]};
  const base={vehicle:{ordinal:1,performanceIndex:700},trackId:'t',geometryRevision:'v1',laps:{best:60},tuneSnapshot:{confirmedAt:'t',vehicleId:1,totalPi:700,tires:{frontPressure:2}},drivingEvidence:[signal]};
  const rows=[base,{...base,laps:{best:62}},{...base,geometryRevision:'v2'},{...base,trainingLabels:{1:'事故'}},{...base,tuneSnapshot:{...base.tuneSnapshot,tires:{frontPressure:1.8}}}];
  const [result]=personalBaselines(rows,'1','t',700);assert.equal(result.sessions,2);assert.equal(result.median,61);assert.equal(result.recurring[0].count,2);
  assert.equal((await call(tunes,'get','/personal-baselines',{query:{}})).code,400);
  assert.deepEqual((await call(tunes,'get','/personal-baselines',{query:{vehicleId:'1',trackId:'missing',targetPi:'700'}})).body,{baselines:[]});
});
test('前驱空转、低档限转和缺胎温分开处理',()=>{
  const frames=Array.from({length:120},()=>({speedKmh:85,controls:{gear:2,accel:255},tireSlipRatio:{frontLeft:.4,frontRight:.4,rearLeft:0,rearRight:0},currentEngineRpm:8000,engineMaxRpm:8000,tireTemp:{frontLeft:80,frontRight:80}}));
  assert.deepEqual(diagnose(frames,{driveType:'fwd',gearCount:6}).recommendations.map(r=>r.id),['power-slip-front']);
});
