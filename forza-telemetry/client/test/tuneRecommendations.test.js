import test from 'node:test';
import assert from 'node:assert/strict';
import { getInitialParameterRecommendations, mergeTuneRecommendations } from '../src/hooks/useTuneUpgrade.js';

test('八档后驱增压车按八档生成，实际 PI 优先，手工字段逐项保留', () => {
  const ids = ['diff_rear_accel', 'final_drive', ...Array.from({ length: 8 }, (_, i) => 'gear_' + (i + 1))];
  const shop = { effectiveDriveType: 'rwd', effectiveSelections: { aspiration_swap: { optionId: 'aspiration_tt' } }, actualPi: 845, prediction: { totalPi: 700 }, tuneParameters: ids.map(id => ({ id })) };
  const recommended = getInitialParameterRecommendations(shop);
  assert.equal(recommended.drivetrain.rearDiffAccel, 45);
  assert.equal(recommended.drivetrain.finalDrive, 3.65);
  assert.equal(recommended.drivetrain.gear8, 0.65);
  assert.ok(recommended.drivetrain.gear7 > recommended.drivetrain.gear8);
  assert.equal(recommended.drivetrain.gear9, undefined);
  assert.equal(recommended.drivetrain.diffCenter, undefined);
  const draft = { drivetrain: { gear1: 4.1, gear2: '' } };
  const merged = mergeTuneRecommendations(draft, recommended, new Set(['drivetrain.gear1']));
  assert.equal(merged.drivetrain.gear1, 4.1);
  assert.equal(merged.drivetrain.gear2, recommended.drivetrain.gear2);
});
