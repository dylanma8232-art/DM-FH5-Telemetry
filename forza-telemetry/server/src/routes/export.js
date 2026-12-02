import { collectLaps, compareSectors, timingCenterline, chooseHistoricalReference, trainingSectorTimes } from '../services/race-review.js';
import express from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { loadSession, readTrackDetail } from '../storage/session-db.js';
import {
  EXPORT_FORMATS,
  buildSessionCsv, buildEnhancedCsv,
  buildSessionJson,
  buildSessionReportHtml
} from '../services/export-builder.js';

const router = express.Router();

const CONTENT_TYPE = {
  csv: 'text/csv; charset=utf-8', enhanced: 'text/csv; charset=utf-8',
  json: 'application/json; charset=utf-8',
  report: 'text/html; charset=utf-8',
};

const EXTENSION = { csv: 'csv', enhanced: 'csv', json: 'json', report: 'html' };

// 比赛记录导出：GET /api/export/:format/:sessionId（format = csv | json | report）
// 前端 useSessionHistory.downloadBlob 以 blob 下载方式消费，故成功时返回附件字节流。
router.get('/:format/:sessionId', asyncHandler(async (req, res) => {
  const format = String(req.params.format || '').toLowerCase();
  const sessionId = req.params.sessionId;

  if (!EXPORT_FORMATS.includes(format)) {
    return res.status(400).json({ error: '不支持的导出格式，可用：csv、json、report' });
  }

  let session = loadSession(sessionId);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }

  let reportSegments = [];
  if (format === 'report') {
    const laps = collectLaps(session.data || []).filter(l=> !session.trainingLabels?.[l.number]);
    const axis = timingCenterline(session, session.trackId && readTrackDetail(session.trackId));
    let reference;
    if (req.query.referenceId && req.query.referenceId !== session.id) {
      const id = req.query.referenceId;
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(id)) return res.status(400).json({error:'无效参考比赛'});
      const choice = chooseHistoricalReference(session,loadSession(id),req.query.referenceLap == null ? null : Number(req.query.referenceLap),3,axis);
      if (choice.error) return res.status(400).json({error:choice.error});
      reference = choice.lap;
    }
    const rows = req.query.referenceId && req.query.referenceId !== session.id && !reference ? [] : compareSectors(laps,3,req.query.referenceLap == null ? null : Number(req.query.referenceLap),reference,axis);
    reportSegments = rows.filter(r=>req.query.lapNum == null || r.ln === Number(req.query.lapNum)).map(r=>[r.ln,trainingSectorTimes(r,session.trainingRanges?.[r.ln])]);
  }
  if (req.query.lapNum !== undefined) {
    const number = Number(req.query.lapNum);
    const lap = collectLaps(session.data || []).find(l => l.number === number);
    const positions = (session.positions || []).filter(p => (p.lapNum ?? p.lapNumber) === number);
    if (!lap && !positions.length) return res.status(404).json({error:'找不到所选圈'});
    const frames = lap?.frames || [];
    const clocks = frames.length ? frames : positions;
    const elapsed = clocks.at(-1)?.timestampMS - clocks[0]?.timestampMS;
    const lapElapsed = (clocks.at(-1)?.currentLap ?? clocks.at(-1)?.lapTime) - (clocks[0]?.currentLap ?? clocks[0]?.lapTime);
    const duration = elapsed >= 0 ? elapsed : lapElapsed >= 0 ? lapElapsed*1000 : null;
    session = { ...session, exportLap:number, data:frames, positions, summary:{...session.summary,duration},
      laps:{best:lap?.time, last:lap?.time, count:lap?.completed ? 1 : 0} };
  }
  const filename = `session_${sessionId}.${EXTENSION[format]}`;
  res.setHeader('Content-Type', CONTENT_TYPE[format]);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  if (format === 'enhanced') return res.send(buildEnhancedCsv(session));
  if (format === 'csv') return res.send(buildSessionCsv(session));
  if (format === 'json') return res.send(buildSessionJson(session));
  return res.send(buildSessionReportHtml(session,reportSegments));
}));

export default router;
