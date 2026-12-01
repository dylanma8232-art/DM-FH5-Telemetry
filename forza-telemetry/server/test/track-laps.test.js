import test from 'node:test';
import assert from 'node:assert/strict';
import { simplifyRecordedTrajectory } from '../src/utils/rdp.js';
import { buildTrackFromTrajectories } from '../src/services/track/builder-facade.js';

function drive(laps, bridge = false, withCounter = true) {
  const points = Array.from({ length: laps * 480 + 1 }, (_, i) => {
    const a = i * Math.PI / 240;
    return { x: (bridge ? 60 : 125) * Math.sin(a),
      z: bridge ? 30 * Math.sin(2*a) : 65 * (1-Math.cos(a)),
      y: bridge ? 20 + 6 * Math.cos(a) : 20, speed: 90,
      lapNum: withCounter ? Math.floor(i/480) : 0 };
  });
  return buildTrackFromTrajectories([simplifyRecordedTrajectory(points)]);
}

for (const laps of [1, 3]) {
  test('保留压缩后的圈界，单圈里程与比赛圈数无关：' + laps, () => {
    const track = drive(laps);
    assert.equal(track.isLoop, true);
    assert.ok(Math.abs(track.length - 612) < 8);
    assert.ok(track.turns.length >= 2);
    assert.ok(track.turns.every(turn => turn.turnType !== 'hairpin'));
  });
}

test('三圈立交保留桥面和桥下两个路段', () => {
  const track = drive(3, true);
  assert.equal(track.isLoop, true);
  assert.ok(Math.abs(track.length - 366) < 8);
  assert.ok(track.centerline.some(p => Math.hypot(p.x, p.z) < 5 && p.y < 15));
  assert.ok(track.centerline.some(p => Math.hypot(p.x, p.z) < 5 && p.y > 25));
});

test('圈号未变化不以首尾重合推断跨圈', () => assert.equal(drive(1, false, false).isLoop, false));

test('重建保留锁定弯道的人工方向、等级、备注与提示', () => {
  const track = drive(1);
  const old = {...track.turns[0], direction:'right', severity:'5', customNote:'桥后收油', speedHint:80, isLockedByUser:true};
  const points = track.centerline.map(p => ({...p, lapNum:0}));
  points.at(-1).lapNum = 1;
  const rebuilt = buildTrackFromTrajectories([points], {oldTurns:[old], isPaceNoteLocked:true});
  assert.equal(rebuilt.turns.length, 1);
  for (const key of ['direction','severity','customNote','speedHint','isLockedByUser']) assert.equal(rebuilt.turns[0][key], old[key]);
});
