import test from 'node:test';
import assert from 'node:assert/strict';
import { formatTuneParamsForPrompt, pickTuneForPrompt } from '../src/services/tune-prompt.js';

const savedTune = {
  tires: { frontPressure: 28, rearPressure: 29, frontCamber: -1.5, rearCamber: -1.0, frontToe: 0.1, rearToe: 0.2 },
  suspension: { frontSpring: 100, rearSpring: 90, frontARB: 30, rearARB: 25, frontRideHeight: 12, rearRideHeight: 13, frontDamping: 8, rearDamping: 7 },
  drivetrain: { diffAccel: 60, diffDecel: 20, diffCenter: 55 },
  aero: { frontDownforce: 120, rearDownforce: 200 },
};

test('工坊公制参数使用统一单位并保留零',()=>{
  const text=formatTuneParamsForPrompt({tires:{frontPressure:2.1,frontToe:0},aero:{frontDownforce:0}});
  assert.match(text,/2.1 bar/);assert.match(text,/0°/);assert.match(text,/0 kgf/);
});

test('在途草稿优先于已保存方案，并被渲染进 Prompt 片段', () => {
  const draft = { tires: { frontToe: -0.35, frontPressure: 1.9 }, suspension: {}, drivetrain: {}, aero: {} };
  const picked = pickTuneForPrompt({ formData: draft, savedTune });
  assert.equal(picked.source, 'draft');
  assert.match(picked.sourceLabel, /草稿/);
  const text = formatTuneParamsForPrompt(picked.tune);
  assert.ok(text.includes('前轮 -0.35°'), '草稿前束角必须进入 Prompt');
  assert.ok(text.includes('前轮 1.9 bar'), '草稿胎压必须进入 Prompt');
  assert.ok(!text.includes('前轮 0.1°'), '不得再使用已保存方案里的旧前束角');
});

test('无草稿时回退已保存方案；两者都无则回退原厂文案', () => {
  assert.equal(pickTuneForPrompt({ formData: null, savedTune }).source, 'saved');
  assert.equal(pickTuneForPrompt({ formData: {}, savedTune: null }).source, 'none');
  assert.match(formatTuneParamsForPrompt(null), /没有本场已确认/);
});

test('形状不合法（无 tires/suspension/drivetrain/aero）的 formData 不会被当成草稿', () => {
  assert.equal(pickTuneForPrompt({ formData: { foo: 1 }, savedTune }).source, 'saved');
});
