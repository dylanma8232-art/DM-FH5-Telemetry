import test from 'node:test';
import assert from 'node:assert/strict';
import {useTuneStore} from '../src/stores/useTuneStore.js';
import {api} from '../src/services/api.js';
import {generateShareCode, parseShareCode, portableTune} from '../src/utils/tuneTransfer.js';

test('文件副本与分享往返保留 PI、刹车零值和中文备注，剥离源编号',()=>{
  const tune={id:'original',carOrdinal:23,name:'山路',notes:'保留零值',brakes:{balance:0},tires:{frontPressure:2.2},params:{a:1},totalPi:750,piConfirmed:true,generationMode:'assisted',tuningCapabilities:{brakes:true}};
  const payload=portableTune(tune);assert.equal(payload.id,undefined);assert.equal(payload.vehicleId,23);
  const code=generateShareCode(tune);assert.deepEqual(parseShareCode(code),payload);
  assert.ok(parseShareCode(code.split('.')[0]).error);assert.ok(parseShareCode(code+'.1').error);
  assert.equal(parseShareCode(btoa(JSON.stringify({v:1,n:'legacy'}))).vehicleId,'');assert.throws(()=>portableTune({}));
});

test('刷新失败保留当前列表，重试后清除提示',async t=>{
  const list=api.tunes.list;const original=useTuneStore.getState();
  t.after(()=>{api.tunes.list=list;useTuneStore.setState(original);});
  useTuneStore.setState({tunes:[{id:'old'}]});api.tunes.list=async()=>{throw Error('暂时离线');};
  await original.loadTunes();assert.equal(useTuneStore.getState().tunes[0].id,'old');assert.equal(useTuneStore.getState().tunesError,'暂时离线');
  api.tunes.list=async()=>[{id:'new'}];await original.loadTunes();assert.equal(useTuneStore.getState().tunes[0].id,'new');assert.equal(useTuneStore.getState().tunesError,null);
});
