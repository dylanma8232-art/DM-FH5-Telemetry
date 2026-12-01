import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrackFromTrajectories } from '../src/services/track/builder-facade.js';

// 以固定弧长生成直线和半径 20 米的圆弧，转角已知，不依赖检测器结果。
function route(angles) {
  let x = 0, z = 0, heading = 0;
  const points = [];
  function advance(length, delta = 0) {
    x += length * Math.cos(heading + delta / 2);
    z += length * Math.sin(heading + delta / 2);
    heading += delta;
    points.push({ x, y: 10 + points.length * 0.02, z, yaw: heading, speed: 75 });
  }
  for (let i = 0; i < 60; i++) advance(1);
  for (const angle of angles) {
    for (let i = 0; i < Math.abs(angle); i++) advance(20 * Math.PI / 180, Math.sign(angle) * Math.PI / 180);
    for (let i = 0; i < 60; i++) advance(1);
  }
  return buildTrackFromTrajectories([points]);
}

for (const angle of [150, -150, 210]) {
  test('重建发卡弯并保留转角 ' + angle, () => {
    const { turns } = route([angle]);
    assert.equal(turns.length, 1);
    assert.ok(Math.abs(turns[0].angle - Math.abs(angle)) < 8, String(turns[0].angle));
    assert.equal(turns[0].turnType, 'hairpin');
    assert.equal(turns[0].direction, angle > 0 ? 'left' : 'right');
  });
}

test('同向弯中间恢复直行时分别生成路书', () => {
  const { turns } = route([90, 90]);
  assert.equal(turns.length, 2);
  assert.ok(turns[0].endIdx < turns[1].startIdx);
});
