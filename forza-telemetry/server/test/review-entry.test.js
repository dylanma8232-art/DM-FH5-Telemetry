import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import analysis from '../src/routes/analysis.js';
import sessions from '../src/routes/sessions.js';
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
  const invalid=await invoke(sessions,'/sessions/:id/laps/:lap/label','put',{params:{id,lap:'0'},body:{label:'invalid'}});
  assert.equal(invalid.status,400);
});
