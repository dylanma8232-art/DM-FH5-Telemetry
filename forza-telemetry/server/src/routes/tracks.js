import { asyncHandler } from "../utils/asyncHandler.js";
import { stateManager } from '../services/state-manager.js';
import {
  writeTrackDetail,
  getTrackDetail,
  createTrack,
  deleteTrack,
  getEnrichedTracks,
  persistTrackChanges,
  persistTrackTurns
} from '../services/track-service.js';
import { loadSession, readTrackDetail, saveTracksDatabase, deleteTrackDetail, invalidateTrackDetailCache } from '../storage/session-db.js';
import {
  sessionsDirExists,
  listSessionFileNames,
  listSessionFileNamesSync,
  listSummaryFileNamesSync,
  readSummaryByFileName,
  readSummaryByFileNameSync,
  writeSummaryByFileName, writeSummaryByFileNameSync
} from '../storage/session-store.js';
import {
  generateSectors,
  buildRouteBook,
  validateTrackQuality,
  buildTrackFromTrajectories,
  calculateTurnAttributes
} from '../track-builder.js';
import { simplifyRecordedTrajectory } from '../utils/rdp.js';
import express from 'express';

const router = express.Router();
// 赛道列表增强 - 从 stateManager 内存快速缓存返回，避免 I/O 带来的严重延迟
router.get('/', (req, res) => {
  res.json(getEnrichedTracks());
});

// 与 save-worker.js 的 calculateTrackLength 等价：3D 折线长度并四舍五入
// （import-sessions 导入轨迹时用它写入 track.length，不改变任何赛道业务规则）
function calculateTrackLength(points) {
  if (!points || points.length < 2) return 0;
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = (points[i].y || 0) - (points[i - 1].y || 0);
    const dz = points[i].z - points[i - 1].z;
    length += Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  return Math.round(length);
}

function sanitizeTrackPoint(p) {
  if (!p) return null;
  return {
    x: p.x,
    y: p.y || 0,
    z: p.z,
    yaw: p.yaw || 0,
    speed: p.speed || 0,
    brake: p.brake || 0,
    gear: p.gear || 0
  };
}

function sanitizeTrackForRender(trackDetail) {
  if (!trackDetail) return null;
  const points = (trackDetail.points || []).map(sanitizeTrackPoint);
  const centerline = (trackDetail.centerline || []).map(sanitizeTrackPoint);
  
  // 轨迹做适度降采样瘦身，供前端画图使用
  const trajectories = (trackDetail.trajectories || []).map(t => {
    if (!Array.isArray(t)) return [];
    if (t.length <= 1000) return t.map(sanitizeTrackPoint);
    const step = Math.ceil(t.length / 1000);
    const res = [];
    for (let i = 0; i < t.length; i += step) {
      res.push(sanitizeTrackPoint(t[i]));
    }
    return res;
  });

  return {
    ...trackDetail,
    points,
    centerline,
    trajectories
  };
}

// 获取赛道详情 - 从独立小分包文件读取几何坐标点
router.get('/:id', asyncHandler(async (req, res) => {
  const id = req.params.id;
  const trackDetail = getTrackDetail(id);
  if (trackDetail) {
    res.json(sanitizeTrackForRender(trackDetail));
  } else {
    res.status(404).json({ error: 'Track not found' });
  }
}));

// 获取赛道导航中线点数据
router.get('/:id/navigation', asyncHandler(async (req, res) => {
  const id = req.params.id;
  const trackDetail = getTrackDetail(id);
  if (!trackDetail) {
    return res.status(404).json({ error: 'Track not found' });
  }
  res.json({
    trackId: trackDetail.id,
    trackName: trackDetail.name,
    centerline: trackDetail.centerline || [],
    turns: trackDetail.turns || [],
    sectors: trackDetail.sectors || [],
    navigation: trackDetail.navigation || [],
    length: trackDetail.length || 0,
    trajectoryCount: trackDetail.trajectories ? trackDetail.trajectories.length : trackDetail.trajectoryCount || 0
  });
}));

// 创建新赛道
router.post('/', express.json(), (req, res) => {
  try {
    const id = createTrack(req.body);
    res.json({ status: 'ok', id });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 删除特定赛道
router.delete('/:id', asyncHandler(async (req, res) => {
  const id = req.params.id;
  const success = deleteTrack(id);
  if (success) {
    // B12：补发删除广播，让其它标签页/终端无需刷新即可剔除该赛道（前端已监听 trackDeleted）
    if (stateManager.io) {
      stateManager.io.emit('trackDeleted', { trackId: id });
    }
    res.json({ status: 'ok' });
  } else {
    res.status(404).json({ error: 'Track not found' });
  }
}));


// 赛道数据质量验证
// 赛道缩略图（比赛中心列表用）：只回传等距抽稀后的 x/z 组合，避免每次都拉 300KB+ 的完整赛道详情。
// 注意：只读 centerline/points 做抽稀，不参与任何几何计算，赛道算法与路书逻辑零改动。
router.get('/:id/thumbnail', asyncHandler(async (req, res) => {
  const id = req.params.id;
  const detail = readTrackDetail(id) || stateManager.tracks[id];
  const source = Array.isArray(detail?.centerline) && detail.centerline.length > 1
    ? detail.centerline
    : (Array.isArray(detail?.points) ? detail.points : null);
  if (!source || source.length < 2) {
    return res.status(404).json({ error: 'Track not found' });
  }
  const maxPoints = Math.min(Math.max(parseInt(req.query.maxPoints, 10) || 120, 2), 400);
  const count = Math.min(source.length, maxPoints);
  const positions = [];
  for (let k = 0; k < count; k++) {
    const idx = count === 1 ? 0 : Math.round((k * (source.length - 1)) / (count - 1));
    const p = source[idx];
    positions.push({ x: p.x, z: p.z });
  }
  res.json({ id, count: positions.length, positions });
}));

router.get('/:id/validate', asyncHandler(async (req, res) => {
  const id = req.params.id;

  const trackDetail = readTrackDetail(id) || stateManager.tracks[id];
  if (!trackDetail) return res.status(404).json({ error: 'Track not found' });
  const result = validateTrackQuality(trackDetail);
  res.json(result);



}));

// 采用每次比赛生成的候选地图。候选生成不改正式路书；只有此操作才会提升它。
router.post('/:id/adopt-candidate', asyncHandler(async (req, res) => {
  const id = req.params.id;
  const trackDetail = readTrackDetail(id) || stateManager.tracks[id];
  if (!trackDetail) return res.status(404).json({ error: 'Track not found' });

  const candidate = trackDetail.geometryCandidate;
  if (!candidate?.centerline?.length || !candidate?.turns?.length) {
    return res.status(400).json({ error: '没有可采用的候选地图。请先完成一场该赛道的比赛。' });
  }

  trackDetail.points = candidate.centerline;
  trackDetail.centerline = candidate.centerline;
  trackDetail.turns = candidate.turns;
  trackDetail.length = candidate.length || 0;
  trackDetail.isLoop = candidate.isLoop || false;
  trackDetail.sectors = candidate.sectors || generateSectors(candidate.centerline, candidate.turns);
  trackDetail.routeBook = candidate.routeBook || buildRouteBook(candidate.centerline, candidate.turns, candidate.centerline);
  trackDetail.referenceGeometry = {
    schemaVersion: candidate.schemaVersion || 2,
    algorithm: candidate.algorithm || 'rdp-fit-v1',
    status: 'active',
    revision: (trackDetail.referenceGeometry?.revision || 0) + 1,
    sourceTrajectoryCount: candidate.sourceTrajectoryCount || trackDetail.trajectoryCount || 1,
    activatedAt: new Date().toISOString(),
    adoptedFromCandidateAt: candidate.generatedAt || new Date().toISOString()
  };
  delete trackDetail.geometryCandidate;
  trackDetail.quality = validateTrackQuality(trackDetail);
  trackDetail.updatedAt = new Date().toISOString();
  persistTrackChanges(id, trackDetail, {
    length: trackDetail.length,
    pointCount: trackDetail.centerline.length,
    turnCount: trackDetail.turns.length,
    isLoop: trackDetail.isLoop,
    updatedAt: trackDetail.updatedAt
  });

  res.json({
    status: 'ok',
    trackId: id,
    length: trackDetail.length,
    pointCount: trackDetail.centerline.length,
    turnCount: trackDetail.turns.length
  });
}));

// 重建赛道中心线和弯道数据
router.post('/:id/rebuild', asyncHandler(async (req, res) => {
  const id = req.params.id;

  let trackDetail = readTrackDetail(id);
  if (!trackDetail) {
    trackDetail = stateManager.tracks[id] ? { ...stateManager.tracks[id] } : null;
  }
  if (!trackDetail) return res.status(404).json({ error: 'Track not found' });

  const availableTrajectories = trackDetail.trajectories && trackDetail.trajectories.length > 0 ?
  trackDetail.trajectories :
  trackDetail.points && trackDetail.points.length > 0 ? [trackDetail.points] : null;

  if (!availableTrajectories) {
    return res.status(400).json({ error: '无可用轨迹数据，无法重建' });
  }

  const trackData = buildTrackFromTrajectories(availableTrajectories, {
    oldTurns: trackDetail.turns || [],
    isPaceNoteLocked: trackDetail.isPaceNoteLocked || false,
    deletedTurns: trackDetail.deletedTurns || []
  });
  if (!trackData) {
    return res.status(400).json({ error: '轨迹数据不足，无法构建中心线' });
  }

  const oldTurnCount = (trackDetail.turns || []).length;
  const oldCenterlineLen = (trackDetail.centerline || []).length;

  trackDetail.centerline = trackData.centerline;
  trackDetail.turns = trackData.turns;
  trackDetail.length = trackData.length;
  trackDetail.isLoop = trackData.isLoop || false;
  trackDetail.sectors = generateSectors(trackData.centerline, trackData.turns);
  trackDetail.routeBook = trackData.routeBook;
  trackDetail.referenceGeometry = {
    ...trackData.geometry,
    status: 'active',
    revision: (trackDetail.referenceGeometry?.revision || 0) + 1,
    activatedAt: new Date().toISOString()
  };
  delete trackDetail.geometryCandidate;
  trackDetail.quality = validateTrackQuality(trackDetail);
  trackDetail.updatedAt = new Date().toISOString();

  persistTrackChanges(id, trackDetail, {
    length: trackDetail.length,
    pointCount: trackDetail.centerline.length,
    turnCount: trackDetail.turns ? trackDetail.turns.length : 0,
    isLoop: trackDetail.isLoop || false,
    updatedAt: trackDetail.updatedAt
  });

  console.log(`[重建] 赛道 ${id} 重建完成：中心线 ${oldCenterlineLen} → ${trackData.centerline.length} 点，弯道 ${oldTurnCount} → ${trackData.turns.length} 个`);
  res.json({
    status: 'ok',
    before: { centerlineLength: oldCenterlineLen, turnCount: oldTurnCount },
    after: { centerlineLength: trackData.centerline.length, turnCount: trackData.turns.length, length: trackData.length },
    quality: trackDetail.quality
  });




}));

// 更新弯道推荐速度
router.put('/:id/turns/:index/speedHint', express.json(), asyncHandler(async (req, res) => {
  const id = req.params.id;

  let trackDetail = readTrackDetail(id) || stateManager.tracks[id];
  if (!trackDetail) return res.status(404).json({ error: 'Track not found' });
  if (!trackDetail.turns || !Array.isArray(trackDetail.turns)) return res.status(400).json({ error: 'Track has no turns' });

  const idx = parseInt(req.params.index, 10);
  if (isNaN(idx) || idx < 0 || idx >= trackDetail.turns.length) return res.status(400).json({ error: 'Invalid turn index' });

  trackDetail.turns[idx].speedHint = req.body.speedHint || '';
  trackDetail.updatedAt = new Date().toISOString();

  delete trackDetail.geometryCandidate;
  persistTrackChanges(id, trackDetail, { updatedAt: trackDetail.updatedAt });

  res.json({ status: 'ok', turnIndex: idx, speedHint: trackDetail.turns[idx].speedHint });



}));

// 批量更新/编辑弯道与备注路书
router.put('/:id/turns', express.json(), asyncHandler(async (req, res) => {
  const id = req.params.id;

  let trackDetail = readTrackDetail(id) || stateManager.tracks[id];
  if (!trackDetail) return res.status(404).json({ error: 'Track not found' });

  const newTurns = req.body.turns;
  if (!Array.isArray(newTurns)) {
    return res.status(400).json({ error: 'Invalid turns data' });
  }

  if (req.body.isPaceNoteLocked !== undefined) {
    trackDetail.isPaceNoteLocked = req.body.isPaceNoteLocked;
  }
  if (Array.isArray(req.body.deletedTurns)) {
    trackDetail.deletedTurns = req.body.deletedTurns;
  }

  delete trackDetail.geometryCandidate;
  trackDetail.turns = newTurns;
  trackDetail.updatedAt = new Date().toISOString();

  const centerline = trackDetail.centerline || [];
  trackDetail.routeBook = buildRouteBook(centerline, newTurns, centerline);
  trackDetail.quality = validateTrackQuality(trackDetail);

  persistTrackChanges(id, trackDetail, {
    turnCount: newTurns.length,
    updatedAt: trackDetail.updatedAt
  });

  res.json({
    status: 'ok',
    turns: trackDetail.turns,
    routeBook: trackDetail.routeBook,
    turnCount: newTurns.length
  });




}));



function retainTurnEdits(updated, original, locked) {
  if (!updated) return updated;
  for (const field of ['customNote', 'speedHint']) {
    if (original[field] !== undefined) updated[field] = original[field];
  }
  if (locked || original.isLockedByUser) {
    for (const field of ['direction', 'severity', 'wrcNumber', 'type', 'turnType', 'turnCategory', 'name', 'camber', 'crest']) {
      if (original[field] !== undefined) updated[field] = original[field];
    }
  }
  updated.isLockedByUser = true;
  return updated;
}

// 高级编辑器：在顶点拆分一个弯道
router.post('/:id/turns/split', express.json(), asyncHandler(async (req, res) => {
  const id = req.params.id;

  let trackDetail = readTrackDetail(id) || stateManager.tracks[id];
  if (!trackDetail || !trackDetail.turns) return res.status(404).json({ error: 'Track or turns not found' });

  const index = parseInt(req.body.turnIndex, 10);
  if (isNaN(index) || index < 0 || index >= trackDetail.turns.length) return res.status(400).json({ error: 'Invalid index' });

  const t = trackDetail.turns[index];
  if (t.endIdx - t.startIdx < 4) {
    return res.status(400).json({ error: 'Turn is too short to split' });
  }

  const apexIndex = req.body.splitIdx != null ? parseInt(req.body.splitIdx, 10) : t.index != null ? t.index : Math.floor((t.startIdx + t.endIdx) / 2);
  const t1 = calculateTurnAttributes(trackDetail.centerline, t.startIdx, apexIndex - 1, t.id + '_1');
  const t2 = calculateTurnAttributes(trackDetail.centerline, apexIndex, t.endIdx, t.id + '_2');

  if (!t1 || !t2) return res.status(400).json({ error: 'Failed to split turn' });

  retainTurnEdits(t1, t, trackDetail.isPaceNoteLocked);
  t2.isLockedByUser = true;
  trackDetail.turns.splice(index, 1, t1, t2);


  persistTrackTurns(id, trackDetail);

  if (req.app.get('stateManager.io')) req.app.get('stateManager.io').emit('trackUpdated', { trackId: id, name: stateManager.tracks[id].name });
  res.json({ status: 'ok', turns: trackDetail.turns, routeBook: trackDetail.routeBook });



}));

// 高级编辑器：修改弯道起止边界（拉扯）
router.put('/:id/turns/:index/bounds', express.json(), asyncHandler(async (req, res) => {
  const id = req.params.id;

  let trackDetail = readTrackDetail(id) || stateManager.tracks[id];
  if (!trackDetail || !trackDetail.turns) return res.status(404).json({ error: 'Track or turns not found' });

  const index = parseInt(req.params.index, 10);
  if (isNaN(index) || index < 0 || index >= trackDetail.turns.length) return res.status(400).json({ error: 'Invalid index' });

  const { startIdx, endIdx } = req.body;
  if (startIdx === undefined || endIdx === undefined || startIdx >= endIdx) return res.status(400).json({ error: 'Invalid bounds' });

  const t = trackDetail.turns[index];

  if (index > 0 && startIdx <= trackDetail.turns[index - 1].endIdx) {
    trackDetail.turns[index - 1].endIdx = Math.max(0, startIdx - 1);
    const updatedPrev = calculateTurnAttributes(trackDetail.centerline, trackDetail.turns[index - 1].startIdx, trackDetail.turns[index - 1].endIdx, trackDetail.turns[index - 1].id);
    if (updatedPrev) trackDetail.turns[index - 1] = retainTurnEdits(updatedPrev, trackDetail.turns[index - 1], trackDetail.isPaceNoteLocked);
  }
  if (index < trackDetail.turns.length - 1 && endIdx >= trackDetail.turns[index + 1].startIdx) {
    trackDetail.turns[index + 1].startIdx = Math.min(trackDetail.centerline.length - 1, endIdx + 1);
    const updatedNext = calculateTurnAttributes(trackDetail.centerline, trackDetail.turns[index + 1].startIdx, trackDetail.turns[index + 1].endIdx, trackDetail.turns[index + 1].id);
    if (updatedNext) trackDetail.turns[index + 1] = retainTurnEdits(updatedNext, trackDetail.turns[index + 1], trackDetail.isPaceNoteLocked);
  }

  const updatedT = calculateTurnAttributes(trackDetail.centerline, startIdx, endIdx, t.id);
  if (!updatedT) {
    // 此处已就地上改过相邻弯道但不会落盘，必须丢弃进程内缓存，避免脏对象被后续读取复用
    invalidateTrackDetailCache(id);
    return res.status(400).json({ error: 'Failed to recalculate bounds' });
  }
  retainTurnEdits(updatedT, t, trackDetail.isPaceNoteLocked);

  trackDetail.turns[index] = updatedT;


  persistTrackTurns(id, trackDetail);

  if (req.app.get('stateManager.io')) req.app.get('stateManager.io').emit('trackUpdated', { trackId: id, name: stateManager.tracks[id].name });
  res.json({ status: 'ok', turns: trackDetail.turns, routeBook: trackDetail.routeBook });



}));

// 合并赛道：将源赛道的轨迹合并到目标赛道 (即时响应，异步处理重型几何)
router.post('/merge', express.json(), asyncHandler(async (req, res) => {
  const { sourceTrackId, targetTrackId } = req.body;

  if (!sourceTrackId || !targetTrackId) {
    return res.status(400).json({ error: 'sourceTrackId and targetTrackId are required' });
  }

  if (!stateManager.tracks[sourceTrackId] || !stateManager.tracks[targetTrackId]) {
    return res.status(404).json({ error: 'Track not found' });
  }

  if (sourceTrackId === targetTrackId) return res.status(400).json({ error: '请选择两条不同赛道' });
  if (stateManager.recordingBusy?.()) return res.status(409).json({ error: '请等待录制和保存结束后合并' });
  const source = readTrackDetail(sourceTrackId) || stateManager.tracks[sourceTrackId];
  const target = readTrackDetail(targetTrackId) || stateManager.tracks[targetTrackId];
  const name = target.name;
  let merged = target;
  // 目标先落盘。意外中断后重试时沿用已合并的轨迹，再完成剩余关联。
  if (!target.mergedSourceIds?.includes(sourceTrackId)) {
    const trajectories = [...(target.trajectories || [target.points]), ...(source.trajectories || [source.points])];
    if (trajectories.some(t => !t?.length)) return res.status(400).json({ error: '缺少赛道轨迹' });
    const simplified = trajectories.map(t => simplifyRecordedTrajectory(t, 0.25));
    const geometry = buildTrackFromTrajectories(simplified, {
      oldTurns: target.turns || [], isPaceNoteLocked: target.isPaceNoteLocked, deletedTurns: target.deletedTurns || []
    });
    if (!geometry) return res.status(400).json({ error: '合并轨迹不足以生成赛道' });
    merged = { ...target, points: geometry.centerline, centerline: geometry.centerline, turns: geometry.turns,
      routeBook: geometry.routeBook, length: geometry.length, isLoop: geometry.isLoop,
      sectors: generateSectors(geometry.centerline, geometry.turns), trajectories: simplified,
      trajectoryCount: simplified.length, updatedAt: new Date().toISOString(),
      referenceGeometry: { ...geometry.geometry, status: 'active', revision: (target.referenceGeometry?.revision || 0) + 1,
        activatedAt: new Date().toISOString() }, mergedSourceIds: [...(target.mergedSourceIds || []), sourceTrackId] };
    delete merged.geometryCandidate;
    writeTrackDetail(targetTrackId, merged);
  }
  for (const file of sessionsDirExists() ? listSummaryFileNamesSync() : []) {
    const session = readSummaryByFileNameSync(file);
    if (session.trackId !== sourceTrackId) continue;
    writeSummaryByFileNameSync(file, { ...session, trackId: targetTrackId, trackName: name });
    stateManager.incrementSessionCount(targetTrackId);
    stateManager.decrementSessionCount(sourceTrackId);
  }
  const index = { ...stateManager.tracks };
  index[targetTrackId] = { ...index[targetTrackId], length: merged.length, pointCount: merged.points.length,
    trajectoryCount: merged.trajectoryCount, turnCount: merged.turns.length, updatedAt: merged.updatedAt, isLoop: merged.isLoop };
  delete index[sourceTrackId];
  if (!saveTracksDatabase(index)) throw new Error('保存合并索引失败');
  Object.assign(stateManager.tracks, index);
  delete stateManager.tracks[sourceTrackId];
  deleteTrackDetail(sourceTrackId);
  stateManager.setLeaderboardCache(null);
  stateManager.io?.emit('trackDeleted', { trackId: sourceTrackId });
  stateManager.io?.emit('trackUpdated', { trackId: targetTrackId, name });
  res.json({ status: 'ok', targetTrackId, trajectoryCount: merged.trajectoryCount, trackLength: merged.length, processing: false });
}));

// 合并相邻弯道并重新计算几何属性
router.post('/:id/turns/merge', express.json(), (req, res) => {
  const { turnIndex } = req.body;
  const id = req.params.id;

  if (turnIndex === undefined || isNaN(turnIndex)) {
    return res.status(400).json({ error: 'turnIndex is required' });
  }

  const trackDetail = readTrackDetail(id);
  if (!trackDetail) return res.status(404).json({ error: 'Track not found' });

  if (!trackDetail.turns || turnIndex < 0 || turnIndex >= trackDetail.turns.length - 1) {
    return res.status(400).json({ error: 'Invalid turnIndex for merging' });
  }

  const t1 = trackDetail.turns[turnIndex];
  const t2 = trackDetail.turns[turnIndex + 1];
  const centerline = trackDetail.centerline;

  if (!centerline || centerline.length === 0) {
    return res.status(400).json({ error: 'Missing centerline data for recalculation' });
  }

  const mergedTurn = calculateTurnAttributes(centerline, t1.startIdx, t2.endIdx, t1.id);
  if (!mergedTurn) {
    return res.status(500).json({ error: 'Failed to calculate merged turn attributes' });
  }

  delete trackDetail.geometryCandidate;
  mergedTurn.customNote = [t1.customNote, t2.customNote].filter(Boolean).join(' | ');
  mergedTurn.isLockedByUser = true;
  mergedTurn.id = t1.id;

  trackDetail.turns.splice(turnIndex, 2, mergedTurn);
  trackDetail.turns.forEach((t, i) => t.id = 'T' + (i + 1));

  const allPoints = [];
  const trajectories = trackDetail.trajectories || (trackDetail.points ? [trackDetail.points] : []);
  trajectories.forEach((traj) => {
    if (traj) allPoints.push(...traj);
  });

  trackDetail.routeBook = buildRouteBook(centerline, trackDetail.turns, allPoints);
  trackDetail.updatedAt = new Date().toISOString();

  persistTrackChanges(id, trackDetail);

  if (req.app.get('stateManager.io')) req.app.get('stateManager.io').emit('trackUpdated', { trackId: id, name: trackDetail.name || stateManager.tracks[id]?.name });
  res.json({ status: 'ok', track: trackDetail });
});

// 更新赛道属性并同步会话
router.put('/:id', express.json(), asyncHandler(async (req, res) => {
  const id = req.params.id;
  if (!stateManager.tracks[id]) {
    return res.status(404).json({ error: 'Track not found' });
  }


  let trackDetail = readTrackDetail(id);
  if (!trackDetail) {
    trackDetail = { ...stateManager.tracks[id] };
  }

  if (req.body.name) {
    const oldName = trackDetail.name;
    const newName = req.body.name;
    trackDetail.name = newName;

    if (oldName !== newName) {
      try {
        if (sessionsDirExists()) {
          const sessionFiles = await listSessionFileNames();
          const summaryFiles = sessionFiles.filter((f) => f.endsWith('_summary.json'));
          let updatedCount = 0;

          const limit = 50; // concurrency limit to avoid event loop blocking
          for (let i = 0; i < summaryFiles.length; i += limit) {
            const chunk = summaryFiles.slice(i, i + limit);
            await Promise.all(chunk.map(async (file) => {
              try {
                const session = await readSummaryByFileName(file);
                if (session.trackId === id && session.trackName !== newName) {
                  session.trackName = newName;
                  writeSummaryByFileName(file, session);
                  updatedCount++;
                }
              } catch (e) {
                // ignore
              }
            }));
          }

          if (updatedCount > 0) {
            console.log(`赛道改名同步: "${oldName}" -> "${newName}", 已更新 ${updatedCount} 个会话记录`);
          }
        }
      } catch (e) {
        console.error('同步更新 session trackName 失败:', e.message);
      }
    }
  }

  const updatedDetail = { ...trackDetail, ...req.body, updatedAt: new Date().toISOString() };

  persistTrackChanges(id, updatedDetail, {
    id,
    name: updatedDetail.name || '未命名赛道',
    length: updatedDetail.length || 0,
    pointCount: updatedDetail.points ? updatedDetail.points.length : 0,
    turnCount: updatedDetail.turns ? updatedDetail.turns.length : 0,
    trajectoryCount: updatedDetail.trajectories ? updatedDetail.trajectories.length : updatedDetail.trajectoryCount || 1,
    createdAt: updatedDetail.createdAt || trackDetail.createdAt || new Date().toISOString(),
    updatedAt: updatedDetail.updatedAt
  }, { replace: true });

  stateManager.io.emit('trackUpdated', { trackId: id, name: stateManager.tracks[id].name });

  res.json({ status: 'ok', track: updatedDetail });



}));

// 批量导入历史比赛记录为赛道
router.post('/import-sessions', express.json(), asyncHandler(async (req, res) => {

  const files = listSessionFileNamesSync().filter((f) => f.endsWith('.json'));

  let importedCount = 0;
  const results = [];

  const skipped = [];
  for (const file of files) {
    try {
      const session = readSummaryByFileNameSync(file);
      if (session.trackId && stateManager.tracks[session.trackId]) {
        skipped.push({ file, reason: '已关联赛道' });
        continue;
      }
      const positions = session.positions?.length ? session.positions : loadSession(session.id, stateManager.tracks)?.positions;
      if (!positions || positions.length <= 10) {
        skipped.push({ file, reason: '轨迹点不足' });
        continue;
      }
      const trajectories = [simplifyRecordedTrajectory(positions, 0.25)];
      const geometry = buildTrackFromTrajectories(trajectories);
      const points = geometry?.centerline || trajectories[0];
      const trackName = session.trackName || '未命名赛道';
      const trackId = 'track_import_' + Buffer.from(file).toString('base64url');
      const length = geometry?.length ?? calculateTrackLength(points);
      const now = new Date().toISOString();
      const entry = { id: trackId, name: trackName, pointCount: points.length, length, trajectoryCount: 1,
        createdAt: now, updatedAt: now, importedFrom: session.id, turnCount: geometry?.turns?.length || 0, isLoop: !!geometry?.isLoop };
      writeTrackDetail(trackId, { ...entry, points, centerline: points, turns: geometry?.turns || [], routeBook: geometry?.routeBook, trajectories });
      if (!saveTracksDatabase({ ...stateManager.tracks, [trackId]: entry })) throw new Error('保存赛道索引失败');
      stateManager.tracks[trackId] = entry;
      writeSummaryByFileNameSync(file, { ...session, trackId });
      stateManager.incrementSessionCount(trackId);
      importedCount++;
      results.push({ sessionId: session.id, trackId, trackName, points: points.length, length });
    } catch (e) {
      skipped.push({ file, reason: e.message });
    }
  }
  res.json({
    status: 'ok',
    importedCount,
    skipped,
    results
  });



}));



export default router;
