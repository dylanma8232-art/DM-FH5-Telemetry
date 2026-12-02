import test from 'node:test';
import assert from 'node:assert/strict';
import { getAiUpgradeCandidates, checkAiUpgradePlan } from '../src/services/ai-upgrade-plan.js';
import { resolveUpgradeProfile } from '../src/services/upgrade-catalog.js';

const profile = { basePi: 700, baseDriveType: 'rwd', stockAdjustableDifferential: true, stockSpecs: { massKg: 1067 }, slots: [] };

test('模型回复只能选本次提供的候选，组合依赖和 PI 上界也须通过', () => {
  const slot = { id: 'engine_swap', options: [
    { id: 'stock' }, { id: 'observed', aiEligible: true, piConfidence: 'exact_observed' },
    { id: 'generic', aiEligible: true, piConfidence: 'calibrated_model' },
    { id: 'uncertain', aiEligible: true, piConfidence: 'exact_observed', engineNameStatus: 'ambiguous' }
  ] };
  const candidates = getAiUpgradeCandidates(profile, { slots: [slot] });
  assert.deepEqual(candidates[0].options.map(o => o.id), ['stock', 'observed']);
  const check = (parts, target = 800) => checkAiUpgradePlan(profile, candidates, { parts }, target, 'awd');
  assert.match(check({ engine_swap: { optionId: 'generic' } }).error, /不可用/);
  assert.match(check({ engine_swap: { optionId: 'observed' } }).error, /依赖/);
  assert.ok(check([], 800).error);
  assert.ok(check({}, 600).error);
  assert.equal(check({}).finalResolved.effectiveDriveType, 'rwd');
});

test('原厂驱动和规格由车型档案提供，缺少进气数据时不解锁增压器', () => {
  const stock = resolveUpgradeProfile(profile, {}, { driveType: 'awd' });
  assert.equal(stock.stockSpecs.massKg, 1067);
  assert.ok(stock.tuneParameters.some(p => p.id === 'diff_rear_accel'));
  assert.ok(!stock.tuneParameters.some(p => p.id === 'diff_center'));
  assert.ok(!stock.slots.some(s => s.id === 'engine_forced_induction'));
});
