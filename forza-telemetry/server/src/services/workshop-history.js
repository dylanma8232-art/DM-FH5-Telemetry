import { equipmentKey } from './workshop-build.js';

const ordered = group => Object.entries(group || {}).sort(([a],[b]) => a.localeCompare(b));
export function tuneVersion(tune) {
  return JSON.stringify([tune.driveType, equipmentKey(tune.parts), ...['tires','suspension','brakes','aero','drivetrain','tuningCapabilities'].map(k => ordered(tune[k]))]);
}
export function personalBaselines(summaries, vehicleId, trackId, targetPi) {
  const groups = new Map();
  for (const s of summaries) {
    const tune = s?.tuneSnapshot;
    const pi = s?.vehicle?.performanceIndex;
    if (!tune?.confirmedAt || String(s.vehicle?.ordinal) !== vehicleId || String(tune.vehicleId ?? tune.carOrdinal) !== vehicleId || s.trackId !== trackId) continue;
    if (!Number.isInteger(pi) || pi > targetPi || pi !== Number(tune.totalPi) || s.geometryRevision == null || Object.keys(s.trainingLabels || {}).length || Object.keys(s.trainingRanges || {}).length) continue;
    const time = Number(s.laps?.best);
    const timed = time > 0 && Number.isFinite(time);
    if (!timed && !s.drivingEvidence?.length) continue;
    const key = JSON.stringify([s.geometryRevision,pi,timed,tuneVersion(tune)]);
    const group = groups.get(key) || { tune, times:[], sessions:0, signals:new Map(), revision:s.geometryRevision, pi };
    group.sessions++;
    if (timed) group.times.push(time);
    for (const signal of s.drivingEvidence || []) {
      const id = JSON.stringify([signal.id,signal.changes]);
      const prev = group.signals.get(id) || {title:signal.title, changes:signal.changes,count:0};
      prev.count++;group.signals.set(id,prev);
    }
    groups.set(key,group);
  }
  return [...groups.values()].filter(g => g.sessions >= 2).map(g => {
    const times = g.times.sort((a,b)=>a-b), n=times.length;
    return {snapshot:g.tune, sessions:g.sessions, recurring:[...g.signals.values()].filter(r=>r.count >= 2 && r.count/g.sessions >= 0.5).sort((a,b)=>b.count-a.count), median:n ? (times[Math.floor(n/2)]+times[Math.floor((n-1)/2)])/2 : null, revision:g.revision, pi:g.pi};
  }).sort((a,b)=>String(a.revision).localeCompare(String(b.revision)) || a.pi-b.pi || a.median-b.median);
}
