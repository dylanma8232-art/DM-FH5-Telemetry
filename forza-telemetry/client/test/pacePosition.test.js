import test from 'node:test';
import assert from 'node:assert/strict';
import { findNearestIndex } from '../src/utils/pacePosition.js';

test('上下层投影重合时按高度定位，缺少高度时沿用上一帧进度', () => {
  const points = Array.from({length: 101}, (_, i) => ({x:i-50, z:0, y:0}));
  points.push({x:0, z:0, y:12});
  assert.equal(findNearestIndex({x:0,z:0,y:12}, points, 100), 101);
  assert.equal(findNearestIndex({x:0,z:0,y:0}, points, 101), 50);
  assert.equal(findNearestIndex({x:0,z:0}, points, 100), 101);
  assert.equal(findNearestIndex({x:-50,z:0}, points, 100), 0);
});
