import {collectLaps,compareSectors,timingCenterline} from '../services/race-review.js';
import { generateTelemetryTuningRecommendations } from '../services/physics/telemetry-tuning-recommendations.js';
import { asyncHandler } from "../utils/asyncHandler.js";
import { stateManager } from '../services/state-manager.js';
import { loadSession, readTrackDetail } from '../storage/session-db.js';
import {
  listSummaryFileNames,
  readSummaries,
  summaryExists,
  readSummarySync,
  writeSummaryByFileNameSync,
  deleteSessionFiles
} from '../storage/session-store.js';
import {
  buildCompactTelemetry,
  parseCompactFields,
  parseMaxPoints,
  parsePositionFields
} from '../services/session-telemetry-compact.js';
import { readCarsDatabase } from '../storage/reference-store.js';
import express from 'express';
import { invalidateAnalysisCache } from './analysis.js';

const router = express.Router();


let cachedSessionsList = null;
let lastSessionsFetchTime = 0;

let cachedLeaderboardsList = null;
let lastLeaderboardsFetchTime = 0;
const LEADERBOARDS_CACHE_TTL = 10000;

// 获取比赛记录列表
router.get('/sessions', asyncHandler(async (req, res) => {
  const now = Date.now();
  if (cachedSessionsList && (now - lastSessionsFetchTime < 5000)) {
    return res.json(cachedSessionsList);
  }

  const files = await listSummaryFileNames();
  const carsDatabase = readCarsDatabase();
  const summaryEntries = await readSummaries(files);

  const parsed = summaryEntries.map(({ filename: f, data }) => {
    try {
      const tune = data.tuneId && stateManager.tunes[data.tuneId] ? stateManager.tunes[data.tuneId] : null;
      const trackName = typeof stateManager.tracks !== 'undefined' && data.trackId && stateManager.tracks[data.trackId] ?
      stateManager.tracks[data.trackId].name :
      data.trackName || '未知赛道';

      let vehicle = data.vehicle || null;
      let ordinalKey = vehicle?.ordinal || data.carOrdinal;

      if (ordinalKey && ordinalKey > 0) {
        const vehicleFromState = stateManager.vehicles ? stateManager.vehicles[String(ordinalKey)] : null;
        const carName = vehicle?.name || vehicleFromState?.name || carsDatabase[String(ordinalKey)] || `车辆 #${ordinalKey}`;
        const carClass = vehicle?.class ?? null;
        const carPI = vehicle?.performanceIndex ?? null;
        const drivetrain = vehicle?.drivetrain || vehicleFromState?.drivetrain || '';

        vehicle = {
          ...(vehicle || {}),
          ordinal: Number(ordinalKey),
          name: carName,
          class: carClass,
          performanceIndex: carPI,
          drivetrain: drivetrain
        };
      }

      return {
        id: data.id,
        filename: f,
        autoRecorded: data.autoRecorded,
        geometryRevision: data.geometryRevision ?? null,
        trackName: trackName,
        trackId: data.trackId || null,
        vehicle: vehicle,
        laps: data.laps || {},
        summary: data.summary || {},
        savedAt: data.savedAt,
        tuneId: data.tuneId || null,
        tuneName: data.tuneSnapshot?.name ?? tune?.name ?? null,
        recordStatus: data.summary?.dataCount > 0 && data.summary?.positionCount > 0 ? '轨迹与遥测' : data.hasDetail || data.summary?.positionCount || data.positions?.length || data.data?.length ? '部分遥测' : '仅摘要',
        hasDetail: data.hasDetail ?? false
      };
    } catch (e) {
      return null;
    }
  });
  const sessions = parsed.filter((s) => s !== null);

  sessions.sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));
  cachedSessionsList = sessions;
  lastSessionsFetchTime = Date.now();
  res.json(sessions);
}));

// 获取全赛道最佳圈速与历史排名
router.get('/sessions/leaderboards', asyncHandler(async (req, res) => {
  const now = Date.now();
  if (cachedLeaderboardsList && (now - lastLeaderboardsFetchTime < LEADERBOARDS_CACHE_TTL)) {
    return res.json(cachedLeaderboardsList);
  }

  const files = await listSummaryFileNames();

  const leaderboards = {};

  const summaryEntries = await readSummaries(files);

  summaryEntries.forEach(({ data: summary }) => {
    if (!summary) return;
    try {
      if (summary.bestLap > 0 && summary.trackId) {
        if (!leaderboards[summary.trackId]) {
          leaderboards[summary.trackId] = [];
        }
        leaderboards[summary.trackId].push({
          sessionId: summary.id,
          carOrdinal: summary.car?.ordinal || 0,
          carClass: summary.car?.class || 0,
          carPI: summary.car?.performanceIndex || 0,
          bestLap: summary.bestLap,
          timestamp: summary.timestamp
        });
      }
    } catch (e) {}
  });

  // Sort each track's leaderboard by bestLap ascending
  Object.keys(leaderboards).forEach((trackId) => {
    leaderboards[trackId].sort((a, b) => a.bestLap - b.bestLap);
  });

  cachedLeaderboardsList = leaderboards;
  lastLeaderboardsFetchTime = Date.now();
  res.json(leaderboards);



}));


// 获取比赛记录详情
router.get('/sessions/:id', asyncHandler(async (req, res) => {

  const session = loadSession(req.params.id);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }
  res.json(session);



}));

// 获取比赛记录的遥测数据
router.get('/sessions/:id/telemetry', asyncHandler(async (req, res) => {

  const session = loadSession(req.params.id);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }
  res.json(session.data || []);



}));

// 会话遥测精简读取（按需通道 + 可选 LTTB 降采样）；旧端点 /telemetry 契约不变
router.get('/sessions/:id/telemetry/compact', asyncHandler(async (req, res) => {

  const session = loadSession(req.params.id);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }

  const payload = buildCompactTelemetry(session, {
    fields: parseCompactFields(req.query.fields),
    maxPoints: parseMaxPoints(req.query.maxPoints),
    positionFields: parsePositionFields(req.query.positionFields)
  });
  res.json(payload);



}));

// 删除比赛记录
router.delete('/sessions/:id', asyncHandler(async (req, res) => {

  const deleted = deleteSessionFiles(req.params.id);

  if (!deleted) {
    return res.status(404).json({ error: 'Session not found' });
  }

  stateManager.setLeaderboardCache(null);
  cachedSessionsList = cachedLeaderboardsList = null;
  lastLeaderboardsFetchTime = 0;
  // Q4：同步失效该会话的分析缓存，避免删除后仍能读到旧分析结果
  invalidateAnalysisCache(req.params.id);
  res.json({ status: 'ok' });



}));

// 编辑比赛记录的赛道名称
// 批量更新比赛记录的赛道名称
router.put('/sessions/:id/laps/:lap/label', express.json(), asyncHandler(async (req, res) => {
  const {id, lap} = req.params;
  const label = req.body?.label;
  if (!/^[a-zA-Z0-9_-]+$/.test(id) || !/^\d+$/.test(lap) || !['', '事故', '回退', '测试'].includes(label)) {
    return res.status(400).json({error:'无效的圈标记'});
  }
  if (!summaryExists(id)) return res.status(404).json({error:'找不到比赛'});
  const summary = readSummarySync(id);
  const labels = { ...summary.trainingLabels };
  const ranges = { ...summary.trainingRanges };
  const range = req.body.range;
  if (range !== undefined) {
    if (!Array.isArray(range) || range.length !== 2 || !range.every(Number.isFinite) || range[0] < 0 || range[1] <= range[0]) return res.status(400).json({error:'无效的圈内时间区间'});
    ranges[lap] = (ranges[lap] || []).filter(r => r.start !== range[0] || r.end !== range[1]);
    if (label) ranges[lap].push({start:range[0], end:range[1], label});
    if (!ranges[lap].length) delete ranges[lap];
  } else if (label) labels[lap] = label;
  else delete labels[lap];
  writeSummaryByFileNameSync(id + '_summary.json', {...summary, trainingLabels:labels, trainingRanges:ranges});
  invalidateAnalysisCache(id);
  res.json({labels, ranges});
}));

router.put('/sessions/:id/review-plan', express.json(), asyncHandler(async (req,res) => {
  const {id} = req.params;
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return res.status(400).json({error:'无效比赛编号'});
  const plan = {};
  for (const key of ['change','expected','section','referenceId']) {
    const value = req.body?.[key];
    if (typeof value !== 'string' || value.length > 500) return res.status(400).json({error:'每项最多 500 字'});
    plan[key] = value;
  }
  if (!summaryExists(id)) return res.status(404).json({error:'找不到比赛'});
  const summary = readSummarySync(id);
  const tuneId = req.body.tuneId || summary.tuneId || null;
  let snapshot = summary.tuneSnapshot || null;
  if (req.body.tuneId && (!snapshot || tuneId !== summary.tuneId)) {
    const tune = stateManager.tunes[tuneId];
    const car = summary.vehicle?.ordinal ?? summary.carOrdinal;
    if (!tune || car == null || String(tune.vehicleId ?? tune.carOrdinal) !== String(car)) return res.status(400).json({error:'请选择这辆车的调校方案'});
    snapshot = {...tune,id:tuneId,confirmedAt:new Date().toISOString()};
  }
  let drivingEvidence = summary.drivingEvidence;
  let trialSectors=summary.trialSectors;
  if (snapshot && (!trialSectors || !drivingEvidence || snapshot !== summary.tuneSnapshot)) {
    const data = loadSession(id,stateManager.tracks)?.data || [];
    const line=summary.trackId && timingCenterline(summary,readTrackDetail(summary.trackId));
    if(line) {
      const best=compareSectors(collectLaps(data),3,null,null,line).find(row=>row.totalTime===summary.laps?.best);
      trialSectors=best?.sectorTimes || null;
    }
    drivingEvidence = generateTelemetryTuningRecommendations(data, {driveType:summary.vehicle?.drivetrain || snapshot.driveType,gearCount:Number(snapshot.tuningCapabilities?.gearCount || snapshot.drivetrain?.gearCount)}).recommendations;
  }
  writeSummaryByFileNameSync(id+'_summary.json', {...summary, reviewPlan:plan, tuneSnapshot:snapshot, tuneId, drivingEvidence, trialSectors});
  invalidateAnalysisCache(id);
  cachedSessionsList = null;
  stateManager.setLeaderboardCache(null);
  res.json({plan,tuneId,tuneSnapshot:snapshot});
}));

function relink(id, trackId, trackName) {
  const summary = readSummarySync(id);
  const old = summary.trackId;
  const next = trackId || old;
  writeSummaryByFileNameSync(id + '_summary.json', { ...summary, trackName, trackId: next,
    geometryRevision: old === next ? summary.geometryRevision : null });
  if (old !== next) {
    stateManager.decrementSessionCount(old);
    stateManager.incrementSessionCount(next);
  }
  invalidateAnalysisCache(id);
  cachedSessionsList = cachedLeaderboardsList = null;
  stateManager.setLeaderboardCache(null);
}

router.put('/sessions/batch/track', express.json(), asyncHandler(async (req, res) => {
  const { sessionIds, trackName, trackId } = req.body;
  if (!Array.isArray(sessionIds) || !trackName) return res.status(400).json({error:'缺少比赛或赛道名称'});
  const failed = [];
  let updatedCount = 0;
  for (const id of new Set(sessionIds)) {
    try {
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(id)) throw Error('无效的记录编号');
      relink(id, trackId, trackName);
      updatedCount++;
    } catch { failed.push(id); }
  }
  res.json({ status:'ok', updatedCount, failed });
}));

router.put('/sessions/:id/track', express.json(), asyncHandler(async (req, res) => {
  if (!summaryExists(req.params.id)) return res.status(404).json({error:'找不到比赛'});
  const {trackId, trackName} = req.body;
  if (!trackName) return res.status(400).json({error:'缺少赛道名称'});
  relink(req.params.id, trackId, trackName);
  res.json({status:'ok', trackName});
}));

export default router;
