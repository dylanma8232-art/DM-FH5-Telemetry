import test from 'node:test';
import assert from 'node:assert/strict';
import { collectLaps, compareSectors, drivingEvents } from '../src/services/race-review.js';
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
