import {trialOutcomes} from '../services/workshop-trials.js';
import {editableFields,checkedAdvice,workshopCompletion} from '../services/workshop-advisor.js';
import { personalBaselines, tuneVersion } from '../services/workshop-history.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { stateManager } from '../services/state-manager.js';
import { randomUUID } from 'node:crypto';
import { commitTune } from '../storage/tune-store.js';
import { selectReviewFrames } from '../services/race-review.js';
import { loadJSON } from '../utils/helpers.js';
import { validateTunePayload } from '../services/upgrade-catalog.js';
import { saveTuneSchema, formatZodError } from '../utils/schemas.js';
import { loadSession } from '../storage/session-db.js';
import { generateTelemetryTuningRecommendations } from '../services/physics/telemetry-tuning-recommendations.js';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { sqliteDb } from '../storage/sqlite-db.js';
import { listSummaryFileNames, readSummaries } from '../storage/session-store.js';
import { parseJsonFromAiContent, isAiConfigured } from '../services/ai-client.js';

const router = express.Router();

const selectionSignature = (selections = {}) => Object.entries(selections)
  .map(([slotId, selection]) => [slotId, selection?.optionId || selection?.tier || 'stock'])
  .filter(([, optionId]) => optionId !== 'stock')
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([slotId, optionId]) => `${slotId}=${optionId}`)
  .join('|');

function saveCombinationObservation(vehicleId, confirmedPi, estimate, normalizedParts, piConfirmed, scopedSignature) {
  if (!piConfirmed || !vehicleId || confirmedPi == null || !Number.isFinite(Number(confirmedPi))) return;
  try {
    sqliteDb.savePiObservation({
      vehicleId,
      signature: scopedSignature ?? selectionSignature(normalizedParts),
      confirmedPi,
      estimatedPi: estimate,
      source: '玩家游戏内实测'
    });
  } catch (err) {
    console.warn('[tunes] 保存 PI 实测观察记录失败:', err.message);
  }
}




const upgradesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../config/upgrades');

const loadUpgradeProfile = vehicleId => {
  const profilePath = path.join(upgradesDir, `${vehicleId}.json`);
  return fs.existsSync(profilePath) ? { ...loadJSON(profilePath), id: String(vehicleId) } : null;
};

function loadSessionData(sessionId) {
  if (!sessionId) return null;
  // 优先通过统一的 session-db API 加载（支持 _summary.json + SQLite 架构）
  const session = loadSession(sessionId, stateManager.tracks);
  if (session) return session;

  // 兼容单文件历史归档（如测试用例或旧文件尚未迁移的情形）
  const dataDir = stateManager.DATA_DIR || path.join(process.cwd(), 'data');
  const sessionPath = path.join(dataDir, 'sessions', `${sessionId}.json`);
  if (fs.existsSync(sessionPath)) {
    try {
      return JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
    } catch (e) {
      console.warn('[tunes] 读取 Session 数据失败:', e.message);
    }
  }
  return null;
}

router.post('/:tuneId/ai-diagnosis', express.json(), asyncHandler(async (req, res) => {
  const reqTune = req.body?.tune || stateManager.tunes[req.params.tuneId];
  const rawProblems = req.body?.problems || (req.body?.problem ? [req.body?.problem] : []);
  const problems = rawProblems.filter(p => p && p.name);

  if (problems.length === 0) return res.status(400).json({ error: '请至少选择一个驾驶体验问题。' });

  const vehicleId = reqTune?.vehicleId ?? reqTune?.carOrdinal;
  const vehicle = stateManager.vehicles[vehicleId] || {};
  
  let sessionTelemetryMetrics = null, trackId=null, revision=null;
  const sessionId = req.body?.sessionId;
  if (sessionId) {
    if (typeof sessionId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(sessionId)) return res.status(400).json({error:'比赛编号无效'});
    const session = loadSessionData(sessionId);
    if (!session) return res.status(404).json({error:'找不到所选比赛'});
    if (session) {
      trackId=session.trackId;revision=session.geometryRevision;
      const car = session.vehicle?.ordinal ?? session.carOrdinal;
      if (car != null && vehicleId != null && String(car) !== String(vehicleId)) return res.status(422).json({error:'比赛车辆与调校车辆不同'});
      const rawData = selectReviewFrames(session.data || [],req.body.reviewScope || {});
      if (req.body.reviewScope?.lapNum != null && !rawData.length) return res.status(422).json({error:'所选圈或区间没有遥测样本'});
      const physicsAnalysis = generateTelemetryTuningRecommendations(rawData, {driveType:session.vehicle?.drivetrain || session.tuneSnapshot?.driveType, gearCount:Number(session.tuneSnapshot?.tuningCapabilities?.gearCount || session.tuneSnapshot?.drivetrain?.gearCount)});
      const bestLapVal = session.bestLapTime || session.laps?.best;
      sessionTelemetryMetrics = {
        track: session.trackName || session.track || '未知赛道',
        bestLap: bestLapVal ? `${bestLapVal}s` : '暂无',
        sensorEvidence: physicsAnalysis.recommendations?.map(r => `【${r.title}】${r.evidence}`) || [],
        summary: physicsAnalysis.summary
      };
    }
  }

  const problemNamesStr = problems.map(p => p.name).join(' + ');

  if (!isAiConfigured()) {
    const evidenceText = sessionTelemetryMetrics?.sensorEvidence?.length > 0
      ? `• **遥测传感器实测物理证据**：\n  ${sessionTelemetryMetrics.sensorEvidence.join('\n  ')}\n`
      : sessionTelemetryMetrics ? '• 当前范围证据不足。' : '• **遥测比赛数据**：未绑定遥测记录（已基于该车已有已调物理参数分析）\n';

    return res.json({
      diagnosis: `🔬 **针对复合驾驶问题「${problemNamesStr}」的赛车工程调校诊断报告**：\n\n` +
        `• **当前已调参数关联**：前/后胎压 ${reqTune?.tires?.frontPressure ?? '-'}/${reqTune?.tires?.rearPressure ?? '-'} bar；前/后防倾杆 ${reqTune?.suspension?.frontARB ?? '-'}/${reqTune?.suspension?.rearARB ?? '-'}；前/后弹簧 ${reqTune?.suspension?.frontSpring ?? '-'}/${reqTune?.suspension?.rearSpring ?? '-'} kgf/mm；差速加速 ${reqTune?.drivetrain?.diffAccel ?? '-'}%。\n` +
        (sessionTelemetryMetrics ? `• **实测遥测比赛关联**：赛道 [${sessionTelemetryMetrics.track}] (最佳圈速: ${sessionTelemetryMetrics.bestLap})\n` + evidenceText : evidenceText) +
        `• **物理根因剖析**：${problems.map(p => `【${p.name}】${p.description || ''}`).join('；')}\n` +
        `• **对症调整建议**：推荐点击下方「生成拟修正对比预览」查看针对这 ${problems.length} 项问题的综合物理参数调整。`
    });
  }

  const fields=editableFields(loadUpgradeProfile(vehicleId),reqTune || {});
  const input={fields,problems:problems.map(p=>String(p.name).slice(0,100)),vehicleId,scope:req.body.reviewScope?.lapNum ?? null};
  if(req.body.shareEvidence===true)input.evidence=sessionTelemetryMetrics?.sensorEvidence || [];
  if(req.body.shareEvidence===true){
    input.driverDecisions=Object.values(stateManager.tunes).filter(t=>String(t.vehicleId)===String(vehicleId) && ['保留','撤销'].includes(t.params?.trial?.decision)).slice(-20).map(t=>({decision:t.params.trial.decision,changes:(Array.isArray(t.params.trial.changes)?t.params.trial.changes:[]).slice(0,5).map(c=>({field:c.key,from:c.oldVal,to:c.newVal}))}));
  }
  if(req.body.shareEvidence===true && trackId && revision!=null){
    const summaries=(await readSummaries(await listSummaryFileNames())).map(entry=>entry.data);
    input.personalTrials=trialOutcomes(summaries,String(vehicleId),trackId,999).filter(t=>t.revision===revision && t.build===tuneVersion(reqTune) && t.pi===Number(reqTune.totalPi)).slice(-8).map(({parameter,from,to,times,verdict})=>({parameter,from,to,times,verdict}));
  }
  try {
    const completion=await workshopCompletion({temperature:0.2,jsonMode:true,messages:[
      {role:'system',content:'仅用给定可调字段，使用游戏单位和步进。返回 JSON {summary,changes:[{id,target,unit,evidence,risk}]}。依据薄弱时 changes 为空。每次优先试一项。'},
      {role:'user',content:JSON.stringify(input)}
    ]});
    const result=checkedAdvice(parseJsonFromAiContent(completion.content),fields);
    res.json({...result,vehicleId,tuneId:reqTune?.id,model:completion.model,promptVersion:completion.promptVersion,tokens:completion.tokens,cached:completion.cached});
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message || 'AI 诊断请求失败' });
  }
}));

const nestedTuneKeys = ['tires', 'suspension', 'drivetrain', 'brakes', 'aero'];
const mergeTunePayload = (current, patch) => {
  const merged = { ...current, ...patch };
  for (const key of nestedTuneKeys) {
    if (patch[key] != null) merged[key] = { ...current?.[key], ...patch[key] };
  }
  return merged;
};


// 获取所有调校方案
router.get('/', asyncHandler(async (req, res) => {

  const carOrdinal = req.query.carOrdinal ? parseInt(req.query.carOrdinal, 10) : null;
  const result = Object.values(stateManager.tunes).filter((t) => {
    if (carOrdinal !== null && carOrdinal !== undefined && !isNaN(carOrdinal)) {
      return String(t.carOrdinal ?? t.vehicleId) === String(carOrdinal);
    }
    return true;
  });
  res.json(result);



}));

// 调校对比
router.get('/personal-baselines', asyncHandler(async (req,res) => {
  const {vehicleId,trackId,targetPi} = req.query;
  if (!vehicleId || !trackId || !Number.isInteger(Number(targetPi)) || Number(targetPi)<100 || Number(targetPi)>999) return res.status(400).json({error:'请选择车辆、赛道和目标 PI。'});
  const entries = await readSummaries(await listSummaryFileNames());
  const args=[entries.map(entry=>entry.data),String(vehicleId),String(trackId),Number(targetPi)];
  res.json({baselines:personalBaselines(...args),...(req.query.trials==='1' ? {trials:trialOutcomes(...args)} : {})});
}));

router.get('/compare', asyncHandler(async (req, res) => {

  const { tuneIdA, tuneIdB, trackId } = req.query;
  if (!tuneIdA || !tuneIdB || !trackId) {
    return res.status(400).json({ error: 'tuneIdA, tuneIdB and trackId are required' });
  }
  const tuneA = stateManager.tunes[tuneIdA];
  const tuneB = stateManager.tunes[tuneIdB];
  if (!tuneA || !tuneB) {
    return res.status(404).json({ error: 'Tune not found' });
  }
  // 不同途径写入的 carOrdinal 可能是数字 123 或字符串 "123"，统一按字符串比对，
  // 避免同一台车被误判为「不同车辆」。其余对比逻辑保持不变。
  if (tuneIdA === tuneIdB) return res.status(400).json({error:'请选择两套不同的调校'});
  const carOrdinal = tuneA.carOrdinal ?? tuneA.vehicleId;
  const normalizedCarA = String(carOrdinal ?? '');
  if (!normalizedCarA || normalizedCarA !== String(tuneB.carOrdinal ?? tuneB.vehicleId ?? '')) return res.status(400).json({error:'请选择同一辆车的两套调校'});
  const sessionsA = [];
  const sessionsB = [];

  let files = [];
  try {
    files = await listSummaryFileNames();
  } catch {
    files = [];
  }
  const summaryEntries = await readSummaries(files);

  summaryEntries.forEach(({ data }) => {
    if (!data) return;
    try {
      if (data.trackId !== trackId) return;
      const sessionCarOrdinal = data.vehicle?.ordinal ?? data.carOrdinal;
      if (sessionCarOrdinal == null || String(sessionCarOrdinal) !== normalizedCarA) return;
      if (data.tuneSnapshot && tuneVersion(data.tuneSnapshot) !== tuneVersion(data.tuneId === tuneIdA ? tuneA : tuneB)) return;
      if (data.tuneId === tuneIdA) {
        sessionsA.push(data);
      } else if (data.tuneId === tuneIdB) {
        sessionsB.push(data);
      }
    } catch (e) {
      // ignore
    }
  });

  const calcStats = (sessions) => {
    const times = sessions.map(s=>Number(s.laps?.best)).filter(n=>Number.isFinite(n) && n>0).sort((a,b)=>a-b);
    const count = times.length;
    const round = n => Number(n.toFixed(3));
    const totalLaps = sessions.reduce((sum,s)=>sum+(Number(s.laps?.count)||0),0);
    return {
      sessionCount:sessions.length, validSessions:count,
      bestLap:times[0] ?? 0,
      medianBest:count ? round((times[Math.floor(count/2)]+times[Math.floor((count-1)/2)])/2) : null,
      avgLap:count ? round(times.reduce((sum,t)=>sum+t,0)/count) : 0,
      totalLaps
    };
  };

  res.json({
    status: 'ok',
    trackId,
    carOrdinal,
    tuneA: {
      tuneId: tuneIdA,
      name: tuneA.name,
      ...calcStats(sessionsA)
    },
    tuneB: {
      tuneId: tuneIdB,
      name: tuneB.name,
      ...calcStats(sessionsB)
    }
  });



}));

// 创建新调校
router.post('/', express.json(), asyncHandler(async (req, res) => {

  const parsed = saveTuneSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: '数据格式校验失败', errors: formatZodError(parsed.error) });
  }
  const body = parsed.data;
  const validation = validateTunePayload(loadUpgradeProfile(body.vehicleId), body);
  if (!validation.valid) return res.status(422).json({ error: '改装或调教校验失败', errors: validation.errors, warnings: validation.warnings });

  const tuneId = 'tune_' + randomUUID();
  const now = new Date().toISOString();
  const tune = {
    tuneId,
    id: tuneId,
    name: body.name,
    description: body.description || '',
    tags: body.tags || [],
    carOrdinal: body.carOrdinal || body.vehicleId || null,
    vehicleId: body.vehicleId || null,
    basePi: validation.computed.basePi,
    targetPi: ['ai','local'].includes(body.generationMode) ? body.targetPi : null,
    totalPi: validation.computed.confirmedPi,
    estimatedPi: validation.computed.unknownPiCount ? null : validation.computed.estimate,
    piUpperEstimate: validation.computed.upperEstimate,
    piStatus: validation.computed.status,
    piConfirmed: validation.computed.status === 'user_confirmed',
    validationWarnings: validation.warnings,
    generationMode: body.generationMode || 'manual',
    raceType: body.raceType || null,
    segmentType: body.segmentType || null,
    driveType: ['fwd', 'rwd', 'awd'].includes(body.driveType) ? body.driveType : validation.resolved.effectiveDriveType,
    createdAt: now,
    updatedAt: now,
    params: body.params || {},
    tires: body.tires || null,
    suspension: body.suspension || null,
    drivetrain: body.drivetrain || null,
    brakes: body.brakes || null,
    aero: body.aero || null,
    notes: body.notes || '',
    freeMode: body.freeMode,
    parts: validation.normalizedParts,
    tuningCapabilities: body.tuningCapabilities || null
  };

  commitTune(tuneId,tune);
  // 触发 PI 增量自学习校准
  saveCombinationObservation(
    body.vehicleId, 
    validation.computed.confirmedPi, 
    validation.computed.estimate, 
    validation.normalizedParts,
    tune.piConfirmed,validation.observationSignature
  );


  res.json({ status: 'ok', tuneId, tune });



}));

// 获取单个调校详情
router.get('/:tuneId', asyncHandler(async (req, res) => {

  const tune = stateManager.tunes[req.params.tuneId];
  if (!tune) {
    return res.status(404).json({ error: 'Tune not found' });
  }
  res.json(tune);



}));

// 更新调校
router.put('/:tuneId', express.json(), asyncHandler(async (req, res) => {

  const current = stateManager.tunes[req.params.tuneId];
  if (!current) {
    return res.status(404).json({ error: 'Tune not found' });
  }
  const parsed = saveTuneSchema.partial().safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: '数据格式校验失败', errors: formatZodError(parsed.error) });
  }
  const tune = {...current};
  const body = Object.fromEntries(Object.entries(parsed.data).filter(([key])=>Object.hasOwn(req.body,key)));
  const candidate = mergeTunePayload(tune, body);
  const changedBuild = String(candidate.vehicleId) !== String(current.vehicleId) || selectionSignature(candidate.parts) !== selectionSignature(current.parts);
  const explicitMeasurement = body.piConfirmed === true && body.totalPi != null;
  if (changedBuild && !explicitMeasurement) candidate.piConfirmed = false;
  const validation = validateTunePayload(loadUpgradeProfile(candidate.vehicleId), candidate);
  if (!validation.valid) return res.status(422).json({ error: '改装或调教校验失败', errors: validation.errors, warnings: validation.warnings });
  if (body.name !== undefined) tune.name = body.name;
  if (body.description !== undefined) tune.description = body.description;
  if (body.tags !== undefined) tune.tags = body.tags;
  if (body.carOrdinal !== undefined) tune.carOrdinal = body.carOrdinal;
  if (body.vehicleId !== undefined) {
    tune.vehicleId = body.vehicleId;
    tune.carOrdinal = body.vehicleId;
  }
  tune.basePi = validation.computed.basePi;
  tune.targetPi = ['ai','local'].includes(candidate.generationMode) ? candidate.targetPi : null;
  tune.totalPi = validation.computed.confirmedPi;
  tune.estimatedPi = validation.computed.unknownPiCount ? null : validation.computed.estimate;
  tune.piUpperEstimate = validation.computed.upperEstimate;
  tune.piStatus = validation.computed.status;
  tune.piConfirmed = validation.computed.status === 'user_confirmed';
  tune.validationWarnings = validation.warnings;
  tune.generationMode = candidate.generationMode || 'manual';
  tune.raceType = candidate.raceType || null;
  tune.segmentType = candidate.segmentType || null;
  if (body.tuningCapabilities !== undefined) tune.tuningCapabilities = body.tuningCapabilities || null;
  tune.driveType = ['fwd', 'rwd', 'awd'].includes(candidate.driveType) ? candidate.driveType : validation.resolved.effectiveDriveType;
  if (body.params !== undefined) tune.params = body.params;
  if (body.tires !== undefined) tune.tires = candidate.tires;
  if (body.suspension !== undefined) tune.suspension = candidate.suspension;
  if (body.drivetrain !== undefined) tune.drivetrain = candidate.drivetrain;
  if (body.brakes !== undefined) tune.brakes = candidate.brakes;
  if (body.aero !== undefined) tune.aero = candidate.aero;
  if (body.parts !== undefined) tune.parts = body.parts;
  if (body.notes !== undefined) tune.notes = body.notes;
  if (body.freeMode !== undefined) tune.freeMode = body.freeMode;
  tune.parts = validation.normalizedParts;
  tune.updatedAt = new Date().toISOString();
  
  commitTune(req.params.tuneId,tune);
  // 触发 PI 增量自学习校准
  saveCombinationObservation(
    tune.vehicleId, 
    validation.computed.confirmedPi, 
    validation.computed.estimate, 
    validation.normalizedParts,
    explicitMeasurement && tune.piConfirmed,validation.observationSignature
  );


  res.json({ status: 'ok', tune });



}));

// 删除调校
router.delete('/:tuneId', asyncHandler(async (req, res) => {

  if (!stateManager.tunes[req.params.tuneId]) {
    return res.status(404).json({ error: 'Tune not found' });
  }
  commitTune(req.params.tuneId,null);
  res.json({ status: 'ok' });



}));



export default router;
