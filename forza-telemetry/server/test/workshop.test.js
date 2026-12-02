import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import tunes from '../src/routes/tunes.js';
import {stateManager} from '../src/services/state-manager.js';

function invoke(method,route,req) {
  const handler=tunes.stack.find(l=>l.route?.path===route && l.route.methods[method]).route.stack.at(-1).handle;
  let status=200;
  return new Promise(resolve=>handler({query:{},...req},{status(n){status=n;return this;},json(body){resolve({status,body});}}));
}

test('创建、修订和删除在确认写盘后更新内存，失败可重试',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fh5-workshop-'));
  const oldDir=stateManager.DATA_DIR;stateManager.DATA_DIR=dir;
  const created=[];t.after(()=>{for(const id of created) delete stateManager.tunes[id];stateManager.DATA_DIR=oldDir;fs.rmSync(dir,{recursive:true,force:true});});
  const payload={name:'方案甲',vehicleId:'9999',generationMode:'manual',basePi:500,notes:'历史备注',tags:['山路'],tires:{frontPressure:2,rearPressure:2.4},brakes:{balance:0}};
  const post=()=>invoke('post','/',{body:payload});
  const [a,b]=await Promise.all([post(),post()]);assert.equal(a.status,200);assert.equal(b.status,200);
  const id=a.body.tuneId;created.push(id,b.body.tuneId);assert.notEqual(id,b.body.tuneId);
  const params={tuneId:id};const update=()=>invoke('put','/:tuneId',{params,body:{tires:{frontPressure:2.2}}});
  const remove=()=>invoke('delete','/:tuneId',{params});
  const file=path.join(dir,'tunes.json');const read=()=>JSON.parse(fs.readFileSync(file));
  assert.equal(read()[id].tires.rearPressure,2.4);
  fs.mkdirSync(file+'.tmp');
  const before=JSON.stringify(stateManager.tunes);
  for(const act of [post,update,remove]){assert.equal((await act()).status,500);assert.equal(JSON.stringify(stateManager.tunes),before);}
  fs.rmdirSync(file+'.tmp');assert.equal((await update()).status,200);
  const tune=read()[id];assert.deepEqual(tune.tires,{frontPressure:2.2,rearPressure:2.4});assert.equal(tune.notes,'历史备注');assert.equal(tune.brakes.balance,0);assert.deepEqual(tune.tags,['山路']);
  assert.equal((await invoke('get','/compare',{query:{tuneIdA:id,tuneIdB:id,trackId:'t'}})).status,400);
  assert.equal((await remove()).status,200);assert.equal(read()[id],undefined);assert.ok(read()[b.body.tuneId]);
});
