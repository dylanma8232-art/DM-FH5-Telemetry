import test from 'node:test';
import assert from 'node:assert/strict';
import { collectLaps, compareSectors, compareLapInputs, timingCenterline, trainingSectorTimes, chooseHistoricalReference, selectReviewFrames, drivingEvents } from '../src/services/race-review.js';
import { calculateDrivingScore, calculateDrivingLineAnalysis } from '../src/services/physics/scoring.js';
import { buildEnhancedCsv, buildSessionReportHtml } from '../src/services/export-builder.js';

test('回退后重复同一圈号时保留原始帧并排除有歧义的圈速', () => {
  const laps = collectLaps([0, 1, 0, 1, 2].map(lapNumber => ({lapNumber, lastLap:40})));
  assert.deepEqual(laps.map(l => l.frames.length), [2, 2, 1]);
  assert.deepEqual(laps.map(l => l.time), [null, null, null]);
});

const frames = [40,42,12].flatMap((duration,lapNumber) => Array.from({ length:duration*10+1 }, (_,i) => ({
  lapNumber, currentLap:i/10, lastLap:[0,40,42][lapNumber], position:{x:400*i/(duration*10),z:0},
  controls:{accel:255}, tireSlipRatio:{rearLeft:0.3}, timestampMS:i*100
})));
test('换圈由遥测确认，40 秒与 42 秒整圈跨同组门，12 秒片段只供回放', () => {
  const laps = collectLaps(frames);
  assert.deepEqual(laps.map(l=>l.time),[40,42,null]);
  const results = compareSectors(laps,3,0);
  assert.deepEqual(results.map(l=>l.totalTime),[40,42]);
  assert.ok(Math.abs(results[1].sectorTimes[0]-14)<1e-6);
  assert.equal(calculateDrivingScore({data:frames}).圈数统计,2);
  assert.doesNotThrow(()=>calculateDrivingScore({data:[{lapNumber:0}]}));
  assert.equal(calculateDrivingLineAnalysis([{x:0}]).评分,null);
});
test('断流截断滑移时长，显示抽样不参与计时',()=>{
  const samples=frames.slice(0,21);
  const events=drivingEvents([...samples,{...samples[0],timestampMS:9000}], 'RWD');
  assert.equal(events.spinCount,1);assert.equal(events.spinDurationSec,2);
});
test('导出保留游戏圈号与未知状态，长赛程时长使用毫秒',()=>{
  assert.match(buildEnhancedCsv({positions:[{lapNum:2,speed:0}]}),/轨迹点,2,,0/);
  assert.match(buildEnhancedCsv({data:[{lapNumber:0,speedKmh:80}],positions:[]}),/遥测帧,0,,80/);
  assert.match(buildSessionReportHtml({summary:{duration:40000},data:Array(300000).fill({speedKmh:70})}),/40 秒/);
});

test('固定中心线跨门按位置对齐，镜像走向和不同几何版本不能串段', () => {
  const track = {referenceGeometry:{revision:2}, centerline:[{x:0,z:0},{x:400,z:0}]};
  const axis = timingCenterline({geometryRevision:2},track);
  assert.equal(timingCenterline({geometryRevision:1},track),null);
  const laps = collectLaps(frames);
  const compared = compareSectors(laps,4,1,null,axis);
  assert.deepEqual(compared[1].distances,[0,100,200,300,400]);
  const reverse = {...laps[0],frames:laps[0].frames.map(f=>({...f,position:{x:400-f.position.x,z:0}}))};
  assert.deepEqual(compareSectors([reverse],4,null,null,axis),[]);
  assert.deepEqual(trainingSectorTimes(compared[0],[{start:11,end:12}]),[10,null,10,10]);
});
test('仅第二段慢 0.8 秒，后段累计时差保持，工坊只读选中圈和秒数', () => {
  const [ref]=collectLaps(frames);
  const lap={...ref,time:40.8,frames:ref.frames.map(f=>({...f,currentLap:f.currentLap+0.8*Math.min(1,Math.max(0,(f.currentLap-10)/10))}))};
  const rows=compareLapInputs(lap,ref);
  assert.equal(rows.find(p=>p.distance===100).seconds,0);
  assert.equal(rows.find(p=>p.distance===200).seconds,0.8);
  assert.equal(rows.at(-1).seconds,0.8);
  const selected=selectReviewFrames(frames,{lapNum:1,start:1,end:2});
  assert.equal(selected.length,11);assert.ok(selected.every(f=>f.lapNumber===1));
  assert.deepEqual(selectReviewFrames(frames,{lapNum:1,start:2,end:1}),[]);
});

test('断流区间断线，恢复后的累计时差仍可核对', () => {
  const [ref]=collectLaps(frames);
  const partial={...ref, frames:ref.frames.filter(f=>f.currentLap<12 || f.currentLap>16)};
  const rows=compareLapInputs(partial,ref);
  assert.ok(rows.some(r=>r.seconds===null && r.distance>=120 && r.distance<=160));
  assert.equal(rows.at(-1).seconds,0);
  assert.deepEqual(compareSectors([partial],3,null,ref),[]);
});

test('同一赛道版本仅比较更早同车记录，历史手选圈固定',()=>{
  const current={trackId:'track',geometryRevision:1,vehicle:{ordinal:1},savedAt:'2026-12-02'};
  const other={...current,savedAt:'2026-12-01',data:frames};
  assert.equal(chooseHistoricalReference(current,other,1,3).lap.time,42);
  assert.ok(chooseHistoricalReference(current,{...other,geometryRevision:2},0,3).error);
  assert.ok(chooseHistoricalReference(current,{...other,savedAt:'2026-12-03'},0,3).error);
  assert.ok(chooseHistoricalReference(current,{...other,vehicle:{ordinal:2}},0,3).error);
});
