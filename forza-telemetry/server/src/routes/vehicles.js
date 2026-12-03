import { planLocalBuild } from '../services/workshop-build.js';
import { applyGameRanges, validGameRange, rangeScope } from '../services/workshop-ranges.js';
import { sqliteDb } from '../storage/sqlite-db.js';
import { getAiUpgradeCandidates, checkAiUpgradePlan } from '../services/ai-upgrade-plan.js';
import { asyncHandler } from "../utils/asyncHandler.js";import { stateManager } from '../services/state-manager.js';
import { saveJSON, loadJSON } from '../utils/helpers.js';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { resolveUpgradeProfile, resolveTuningCapabilities, solveFormulaBuild, validateBuild, validateTunePayload } from '../services/upgrade-catalog.js';
import { callChatCompletion, isAiConfigured, parseJsonFromAiContent } from '../services/ai-client.js';

const router = express.Router();



const DATA_DIR = stateManager.DATA_DIR;
const carsDbPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../config/cars-database.json');
const upgradesMetadataPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../config/upgrades-metadata.json');
const upgradesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../config/upgrades');

function loadUpgradeMetadata() {
  const database = fs.existsSync(upgradesMetadataPath) ? loadJSON(upgradesMetadataPath) : {};
  return database?.profiles || {};
}

function loadSingleUpgradeProfile(vehicleId) {
  const profilePath = path.join(upgradesDir, `${vehicleId}.json`);
  return fs.existsSync(profilePath) ? { ...loadJSON(profilePath), id: String(vehicleId) } : null;
}

function getManufacturer(name) {
  const withoutYear = String(name || '').replace(/^\d{4}\s+/, '').trim();
  if (withoutYear.startsWith('Alfa Romeo ')) return 'Alfa Romeo';
  if (withoutYear.startsWith('Mercedes-Benz ')) return 'Mercedes-Benz';
  return withoutYear.split(/\s+/)[0] || '其他';
}


// 获取所有车辆
router.get('/', (req, res) => {
  res.json(stateManager.vehicles);
});

// 游戏内完整车辆目录：客户端据此区分已接收与尚未接收的车辆。
router.get('/catalog', (req, res) => {
  const cars = fs.existsSync(carsDbPath) ? loadJSON(carsDbPath) : {};
  const metadata = loadUpgradeMetadata();
  const catalog = Object.entries(cars).map(([ordinal, name]) => {
    const vMeta = metadata[String(ordinal)] || {};
    const singleProf = loadSingleUpgradeProfile(String(ordinal));
    const basePi = Number(singleProf?.basePi) || Number(vMeta.basePi) || null;
    const baseDriveType = (singleProf?.baseDriveType || vMeta.baseDriveType || 'rwd').toLowerCase();
    return {
      ordinal: String(ordinal),
      name,
      manufacturer: getManufacturer(name),
      basePi,
      baseDriveType
    };
  });
  res.json(catalog);
});

// 选择车辆后解析“通用模板 + 车辆覆盖 + 专属选项 + 当前选择联动”。
router.get('/:id/upgrades', (req, res) => {
  const vehicleId = String(req.params.id);
  const profile = loadSingleUpgradeProfile(vehicleId);
  let selections = {};
  try {
    selections = req.query.selections ? JSON.parse(req.query.selections) : {};
  } catch (_) {
    return res.status(400).json({ error: '改装选择参数格式无效。' });
  }

  // 从元数据或单车 profile 中读取该车辆的原厂基本 PI 和驱动，确保出厂属性不受当前遥测改装影响
  const metadata = loadUpgradeMetadata() || {};
  const meta = metadata[vehicleId] || {};
  const vehicleState = stateManager.vehicles[vehicleId] || {};
  const dynamicDriveType = String(vehicleState.drivetrain || '').toLowerCase();
  
  // 车辆静态原生出厂驱动 (profile -> meta -> vehicleState.baseDriveType -> dynamic -> rwd)
  const stockDrivetrain = (
    profile?.baseDriveType ||
    meta.baseDriveType ||
    vehicleState.baseDriveType ||
    (['fwd', 'rwd', 'awd'].includes(dynamicDriveType) ? dynamicDriveType : 'rwd')
  ).toLowerCase();

  // 当前激活/置换的驱动（允许前端覆盖）
  const driveType = ['fwd', 'rwd', 'awd'].includes(req.query.driveType)
    ? req.query.driveType
    : stockDrivetrain;

  // 基础原厂 PI 严禁写死 || 500；优先 profile 与静态元数据，保底 100
  const basePi = Number(profile?.basePi) || Number(meta.basePi) || Number(vehicleState.basePi) || 100;

  let capabilities = null;
  try {
    capabilities = req.query.capabilities ? JSON.parse(req.query.capabilities) : null;
  } catch (_) {
    return res.status(400).json({ error: '可调项目参数格式无效。' });
  }
  const resolved = resolveUpgradeProfile(profile, selections, { driveType, basePi });
  resolved.stockDrivetrain = stockDrivetrain;
  resolved.baseDriveType = stockDrivetrain;
  resolved.basePi = basePi;
  const capabilityResult = (capabilities && typeof capabilities === 'object')
    ? resolveTuningCapabilities(profile, capabilities, { driveType, parts: selections })
    : null;

  // 能力清单模式中，玩家勾选的项目是唯一权限来源。不能和常规改装
  // 解算结果并集，否则未勾选模块会被重新解锁。
  const tuneParameters = capabilityResult
    ? capabilityResult.tuneParameters
    : (resolved.tuneParameters || []);

  res.json({
    vehicleId,
    ...resolved,
    tuneParameters: applyGameRanges(tuneParameters, rangeScope(vehicleId, resolved.effectiveSelections, capabilityResult?.capabilities, capabilityResult?.capabilities.driveType || resolved.effectiveDriveType || driveType)),
    ...(capabilityResult ? { tuningCapabilities: capabilityResult.capabilities } : {})
  });
});

// 使用与改装卡片完全相同的公式模型求解，避免客户端按静态 PI 自行相加。
router.put('/:id/upgrades/range', express.json(), (req,res) => {
  const { parts = {}, capabilities, parameter, range, driveType } = req.body || {};
  if (!validGameRange(range)) return res.status(422).json({error:'请填写游戏显示的最小值、最大值和步进；两端应相差整数个步进。'});
  const profile = loadSingleUpgradeProfile(req.params.id);
  const resolved = resolveUpgradeProfile(profile, parts, { driveType });
  const cap = capabilities ? resolveTuningCapabilities(profile, capabilities, {driveType,parts}) : null;
  if (cap && !cap.capabilities.buildLabel) return res.status(422).json({error:'请先在可调硬件清单填写游戏构型名称，换件后使用新名称。'});
  if (!(cap?.tuneParameters || resolved.tuneParameters).some(p => p.id === parameter)) return res.status(422).json({error:'该构型尚未解锁此项目。'});
  const scope = rangeScope(req.params.id, resolved.effectiveSelections, cap?.capabilities, cap?.capabilities.driveType || resolved.effectiveDriveType || driveType);
  sqliteDb.writeGameRange(scope,parameter,range);
  res.json({parameter,range,rangeConfidence:'player_confirmed'});
});

router.get('/:id/upgrades/verification-template', (req,res) => {
  const vehicleId = String(req.params.id), profile = loadSingleUpgradeProfile(vehicleId);
  if (!profile) return res.status(404).json({error:'该车辆没有改装档案。'});
  let parts = {}, capabilities = null;
  try { parts = req.query.parts ? JSON.parse(req.query.parts) : {}; capabilities = req.query.capabilities ? JSON.parse(req.query.capabilities) : null; } catch (_) { return res.status(400).json({error:'构型参数格式无效。'}); }
  const resolved = resolveUpgradeProfile(profile, parts);
  const cap = capabilities ? resolveTuningCapabilities(profile, capabilities, {parts}) : null;
  const parameters = cap?.tuneParameters || resolved.tuneParameters || [];
  res.json({schema:'fh5-game-verification-v1',vehicleId,vehicleName:profile.name || null,parts:resolved.effectiveSelections,capabilities:cap?.capabilities || null,actualPi:'',piSource:'游戏改装菜单',ranges:parameters.map(p => ({parameter:p.id,label:p.label,unit:p.unit || '',min:'',max:'',step:'',pi:''}))});
});

router.post('/:id/upgrades/verification-template', express.json(), (req,res) => {
  const body = req.body || {}, vehicleId = String(req.params.id), profile = loadSingleUpgradeProfile(vehicleId);
  if (!profile || body.schema !== 'fh5-game-verification-v1') return res.status(422).json({error:'核对模板版本或车辆无效。'});
  const capabilities = body.capabilities;
  if (!capabilities?.buildLabel) return res.status(422).json({error:'模板必须填写游戏构型名称。'});
  const resolved = resolveUpgradeProfile(profile, body.parts || {}, {driveType:body.driveType});
  const allowed = new Set((capabilities ? resolveTuningCapabilities(profile, capabilities, {parts:body.parts || {}}).tuneParameters : resolved.tuneParameters).map(p => p.id));
  const ranges = Array.isArray(body.ranges) ? body.ranges : [];
  const invalid = ranges.filter(item => !allowed.has(item.parameter) || !validGameRange({min:Number(item.min),max:Number(item.max),step:Number(item.step)}));
  if (invalid.length) return res.status(422).json({error:'模板中存在未解锁或范围格式错误的项目。',parameters:invalid.map(item => item.parameter)});
  const scope = rangeScope(vehicleId, resolved.effectiveSelections, capabilities, capabilities.driveType || resolved.effectiveDriveType || body.driveType);
  for (const item of ranges) sqliteDb.writeGameRange(scope,item.parameter,{min:Number(item.min),max:Number(item.max),step:Number(item.step)});
  const actualPi = Number(body.actualPi);
  if (Number.isInteger(actualPi) && actualPi >= 100 && actualPi <= 999) sqliteDb.savePiObservation({vehicleId,signature:scope,confirmedPi:actualPi,estimatedPi:body.estimatedPi,source:'游戏改装菜单核对模板'});
  res.json({vehicleId,imported:ranges.length,actualPi:Number.isInteger(actualPi) ? actualPi : null,rangeConfidence:'player_confirmed'});
});

router.post('/:id/upgrades/solve', express.json(), (req, res) => {
  const vehicleId = String(req.params.id);
  const profile = loadSingleUpgradeProfile(vehicleId);
  if (!profile) return res.status(404).json({ error: '该车辆缺少改装资料，暂不能自动生成公式方案。' });
  const body = req.body || {};
  const driveType = ['fwd', 'rwd', 'awd'].includes(body.driveType) ? body.driveType : profile.baseDriveType;
  if (body.confirmedOnly) {
    if (![500,600,700,800,900,998,999].includes(Number(body.targetPi))) return res.status(422).json({error:'请选择有效目标等级。'});
    try { return res.json({vehicleId, ...planLocalBuild(profile, body.parts, Number(body.targetPi), body.raceType)}); }
    catch (error) { return res.status(422).json({error:error.message}); }
  }
  const result = solveFormulaBuild(profile, body.parts || {}, {
    targetPi: body.targetPi,
    raceType: body.raceType || 'road',
    segmentType: body.segmentType,
    driveType
  });
  res.json({ vehicleId, ...result });
});

// 真正的大模型改装推荐：模型只能从当前车辆已解析出的选项 ID 中选择，
// 最终方案仍必须经过本地车辆适配和 PI 校验，不能让模型直接伪造配件或 PI。
router.post('/:id/upgrades/ai-solve', express.json(), asyncHandler(async (req, res) => {
  const vehicleId = String(req.params.id);
  const profile = loadSingleUpgradeProfile(vehicleId);
  if (!profile) return res.status(404).json({ error: '该车辆缺少改装资料，暂不能使用 AI 改装。' });
  if (!isAiConfigured()) return res.status(403).json({ error: '尚未配置 AI 密钥，请先在设置中的 AI 配置里填写。' });

  const body = req.body || {};
  const targetPi = Math.min(999, Number(body.targetPi) || 800);
  const raceType = body.raceType || 'road';
  const driveType = ['fwd', 'rwd', 'awd'].includes(body.driveType) ? body.driveType : profile.baseDriveType;
  const resolved = resolveUpgradeProfile(profile, body.parts || {}, { driveType });
  const compactSlots = getAiUpgradeCandidates(profile, resolved);
  if (!compactSlots.length) {
    return res.status(422).json({ error: '该车尚无 PI 已实测或已校准的可升级配件，AI 不会用公式猜测方案。请手动改装后填写游戏实测 PI。' });
  }
  const prompt = `你是 Forza Horizon 5 改装规划器。请为以下车辆选择目标 PI 内性价比最高的改装组合。
只能使用给出的 slot id 和 option id，禁止创造新 ID；未列出的选项不能选择。
必须输出严格 JSON，不要 Markdown：{"parts":{"slotId":{"optionId":"optionId"}},"reason":"中文简短说明"}
车辆：${profile.name}，原厂 PI：${profile.basePi}，目标 PI：${targetPi}，赛事：${raceType}，赛段偏好：${body.segmentType || 'balanced'}，驱动：${driveType}
可用选项：${JSON.stringify(compactSlots)}`;
  let completion;
  try {
    completion = await callChatCompletion({
      temperature: 0.1,
      jsonMode: true,
      messages: [
        { role: 'system', content: '你只负责在给定候选配件中做约束选择。不要估算或编造游戏不存在的配件。' },
        { role: 'user', content: prompt }
      ]
    });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message || 'AI 改装请求失败' });
  }
  let aiPlan;
  try {
    aiPlan = parseJsonFromAiContent(completion.content);
  } catch (_) {
    return res.status(502).json({ error: 'AI 返回的改装方案不是有效 JSON，未应用任何配件。' });
  }
  const { finalResolved, error } = checkAiUpgradePlan(profile, compactSlots, aiPlan, targetPi, driveType);
  if (error) return res.status(422).json({ error });
  res.json({
    vehicleId,
    parts: finalResolved.effectiveSelections,
    prediction: finalResolved.prediction,
    slots: finalResolved.slots,
    targetPi,
    withinTarget: true,
    solverStatus: 'ai_validated',
    aiReason: String(aiPlan.reason || '')
  });
}));

router.post('/:id/upgrades/validate', express.json(), (req, res) => {
  const profile = loadSingleUpgradeProfile(String(req.params.id));
  const body = req.body || {};
  const hasTunePayload = ['tires', 'suspension', 'drivetrain', 'brakes', 'aero', 'generationMode', 'targetPi'].some(key => body[key] !== undefined);
  const result = hasTunePayload ? validateTunePayload(profile, body) : validateBuild(profile, body.parts || {});
  res.status(result.valid ? 200 : 422).json(result);
});

// 更新车辆信息
router.post('/:id', express.json(), asyncHandler(async (req, res) => {
  stateManager.vehicles[req.params.id] = { ...stateManager.vehicles[req.params.id], ...req.body };
  saveJSON(DATA_DIR + '/vehicles.json', stateManager.vehicles);
  res.json({ status: 'ok' });
}));

// B07：查询某车关联的调校方案（删除前给前端确认用；不修改任何调校数据）
function linkedTunesOf(vehicleId) {
  const id = String(vehicleId);
  return Object.entries(stateManager.tunes || {})
    .filter(([, tune]) => tune && (String(tune.carOrdinal) === id || String(tune.vehicleId) === id))
    .map(([tuneId, tune]) => ({ tuneId, name: tune.name || tuneId }));
}

router.get('/:id/linked-tunes', asyncHandler(async (req, res) => {
  if (!stateManager.vehicles[req.params.id]) {
    return res.status(404).json({ error: '车辆不存在' });
  }
  const tunes = linkedTunesOf(req.params.id);
  res.json({ count: tunes.length, tunes });
}));

// 删除车辆信息（调校方案保留为历史归档，只在响应里报告关联数量）
router.delete('/:id', asyncHandler(async (req, res) => {
  const linkedTunes = linkedTunesOf(req.params.id).length;
  delete stateManager.vehicles[req.params.id];
  saveJSON(DATA_DIR + '/vehicles.json', stateManager.vehicles);
  res.json({ status: 'ok', linkedTunes });
}));



export default router;
