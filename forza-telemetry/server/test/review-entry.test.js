import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {migrateOldSessions} from '../src/storage/session-db.js';
import { brotliCompressSync } from 'node:zlib';
import analysis from '../src/routes/analysis.js';
import sessions from '../src/routes/sessions.js';
import {stateManager} from '../src/services/state-manager.js';
import { DATA_DIR } from '../src/config/constants.js';
import { sqliteDb } from '../src/storage/sqlite-db.js';
function invoke(router, route, method, req) {
  const handler = router.stack.find(layer=>layer.route?.path === route && layer.route.methods[method]).route.stack.at(-1).handle;
  let status=200;
  return new Promise((resolve,reject)=>handler({query:{},...req},{ status(n){status=n;return this;},json(body){resolve({status,body});}},reject));
}
test('总览可打开真实存储的一帧记录，圈标记可保存和撤销', async t=>{
  const id='review_test_'+process.pid;
  const dir=path.join(DATA_DIR,'sessions');mkdirSync(dir,{recursive:true});
  const file=path.join(dir,id+'_summary.json');assert.ok(!existsSync(file));
  writeFileSync(file,JSON.stringify({id,vehicle:{ordinal:1}}));
  t.after(()=>{for(const suffix of ['', '.bak']) rmSync(file+suffix,{force:true});sqliteDb.deleteSessionDetail(id);});
  const details=brotliCompressSync(Buffer.from(JSON.stringify({data:[{lapNumber:0,currentLap:0,speedKmh:0}],positions:[]})));
  sqliteDb.saveSessionDetail(id,details,details);
  const result=await invoke(analysis,'/:sessionId','get',{params:{sessionId:id}});
  assert.equal(result.status,200);assert.equal(result.body.laps[0].number,0);
  assert.ok(!result.body.unavailable.includes('驾驶评分'));
  assert.ok(result.body.驾驶评分);
  for(const label of ['事故','']) {
    const saved=await invoke(sessions,'/sessions/:id/laps/:lap/label','put',{params:{id,lap:'0'},body:{label}});
    assert.equal(saved.status,200);assert.equal(saved.body.labels[0] || '',label);
  }
  const plan = {change:'减小前防倾杆',expected:'改善弯心转向',section:'二号弯',referenceId:''};
  const route='/sessions/:id/review-plan';
  assert.equal((await invoke(sessions,route,'put',{params:{id},body:{}})).status,400);
  assert.deepEqual((await invoke(sessions,route,'put',{params:{id},body:plan})).body.plan,plan);
  assert.deepEqual((await invoke(analysis,'/:sessionId','get',{params:{sessionId:id}})).body.reviewPlan,plan);
  for (const label of ['事故','']) {
    const saved=await invoke(sessions,'/sessions/:id/laps/:lap/label','put',{params:{id,lap:'0'},body:{label,range:[2,4]}});
    assert.equal(saved.status,200);assert.equal(saved.body.ranges[0]?.length || 0,label ? 1 : 0);
  }
  assert.equal((await invoke(analysis,'/:sessionId/tuning-recommendations','get',{params:{sessionId:id},query:{lapNum:2}})).status,422);
  const tuneId='review_tune_'+process.pid;
  stateManager.tunes[tuneId]={id:tuneId,name:'原调校',vehicleId:'1'};
  t.after(()=>delete stateManager.tunes[tuneId]);
  await invoke(sessions,route,'put',{params:{id},body:{...plan,tuneId}});
  stateManager.tunes[tuneId].name='新调校';
  assert.equal((await invoke(analysis,'/:sessionId','get',{params:{sessionId:id}})).body.tuneSnapshot.name,'原调校');
  const before=readFileSync(file,'utf8');mkdirSync(file+'.editing');
  try {
    assert.equal((await invoke(sessions,'/sessions/:id/track','put',{params:{id},body:{trackName:'修改赛道',trackId:'new'}})).status,500);
    assert.equal(readFileSync(file,'utf8'),before);
  } finally { rmSync(file+'.editing',{recursive:true,force:true}); }
  const invalid=await invoke(sessions,'/sessions/:id/laps/:lap/label','put',{params:{id,lap:'0'},body:{label:'invalid'}});
  assert.equal(invalid.status,400);
});

test('迁移仅含轨迹的旧 JSON 保留原包，重复运行保留修订', t=>{
  const dir=mkdtempSync(path.join(tmpdir(),'fh5-legacy-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const folder=path.join(dir,'sessions');mkdirSync(folder);
  const original=JSON.stringify({positions:[{lapNum:0,x:1,z:2}]});
  const name=path.join(folder,'session_legacy.json');writeFileSync(name,original);
  migrateOldSessions(dir);
  assert.equal(readFileSync(name+'.original','utf8'),original);
  const summary=path.join(folder,'session_legacy_summary.json');assert.equal(JSON.parse(readFileSync(summary)).hasDetail,true);
  writeFileSync(summary,'{"trackName":"已修订"}');migrateOldSessions(dir);
  assert.equal(JSON.parse(readFileSync(summary)).trackName,'已修订');
});
