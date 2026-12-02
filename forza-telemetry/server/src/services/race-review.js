// 圈号以游戏上报为准。圈速与轨迹覆盖分别记录，便于回放残圈。
export function collectLaps(data) {
  const laps = new Map();
  let previous;
  for (const frame of data) {
    const number = frame.lapNumber ?? frame.lapNum ?? null;
    if (previous && number !== null && previous.number !== null && number === previous.number + 1) {
      previous.completed = true;
      if (!previous.discontinuous && Number.isFinite(frame.lastLap) && frame.lastLap > 0) previous.time = frame.lastLap;
    }
    if (!laps.has(number)) laps.set(number, { number, frames: [], completed: false, time: null });
    const lap = laps.get(number);
    if (lap.frames.length && (previous !== lap || clock(frame) < clock(lap.frames.at(-1)))) {
      lap.discontinuous = true;
      lap.time = null;
    }
    lap.frames.push(frame);
    previous = lap;
  }
  return [...laps.values()];
}

const clock = f => f.currentLap ?? f.lapTime;
function pathSamples(lap, allowGaps = false) {
  const frames = lap.frames;
  if (!lap.time || frames.length < 2 || clock(frames[0]) > 1 || Math.abs(clock(frames.at(-1)) - lap.time) > 1) return null;
  const points = [];
  let distance = 0;
  for (const frame of frames) {
    const x = frame.position?.x ?? frame.positionX, z = frame.position?.z ?? frame.positionZ;
    const time = clock(frame);
    if (![x, z, time].every(Number.isFinite)) return null;
    const prev = points.at(-1);
    if (prev) {
      const step = Math.hypot(x - prev.x, z - prev.z);
      if (time < prev.time || (!allowGaps && (step > 100 || time - prev.time > 2))) return null;
      distance += step;
    }
    points.push({ x, y:frame.position?.y ?? frame.positionY, z, time, distance, frame });
  }
  return distance > 0 ? points : null;
}

export function timingCenterline(session, track) {
  if (session.geometryRevision == null || session.geometryRevision !== track?.referenceGeometry?.revision) return null;
  const points = [];
  let distance = 0;
  for (const p of track.centerline || []) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) return null;
    const previous = points.at(-1);
    if (previous) {
      const step = Math.hypot(p.x - previous.x, p.z - previous.z);
      if (!step) continue;
      distance += step;
    }
    points.push({ ...p, distance });
  }
  if (track.isLoop && points.length > 2) {
    const first = points[0], last = points.at(-1);
    distance += Math.hypot(first.x-last.x, first.z-last.z);
    if (distance > last.distance) points.push({ ...first, distance });
  }
  return distance > 0 ? points : null;
}

// 在一条完整参考轨迹上建立带方向的横截线，所有比较圈按同一组门计时。
export function compareSectors(laps, count, referenceNumber, referenceLap, centerline, allowGaps = false) {
  const candidates = laps.map(lap => ({ lap, points: pathSamples(lap, allowGaps) })).filter(c => c.points);
  const ref = referenceLap ? { lap: referenceLap, points: pathSamples(referenceLap) } :
    referenceNumber == null ? candidates[0] : candidates.find(c => c.lap.number === referenceNumber);
  if (!ref?.points) return [];

  const axis = centerline || ref.points;
  const gates = [];
  let i = 1;
  for (let n = 1; n < count; n++) {
    const distance = axis.at(-1).distance * n / count;
    while (axis[i].distance < distance) i++;
    const a = axis[i-1], b = axis[i];
    const fraction = (distance - a.distance) / (b.distance - a.distance);
    gates.push({ distance, y: Number.isFinite(a.y) && Number.isFinite(b.y) ? a.y + fraction*(b.y-a.y) : null, x: a.x + fraction * (b.x-a.x), z: a.z + fraction * (b.z-a.z), dx: b.x-a.x, dz: b.z-a.z });
  }
  const results = [];
  for (const { lap, points } of candidates) {
    let cursor = 1;
    const times = [0];
    const distances = [0];
    const evidence = [];
    for (const g of gates) {
      let found = false;
      const before = cursor;
      for (; cursor < points.length; cursor++) {
        const a = points[cursor-1], b = points[cursor];
        if (allowGaps && (b.time-a.time>2 || b.distance-a.distance>100)) continue;
        const left = (a.x-g.x)*g.dx + (a.z-g.z)*g.dz;
        const right = (b.x-g.x)*g.dx + (b.z-g.z)*g.dz;
        if (left > 0 || right < 0 || right <= left) continue;
        const f = -left / (right-left);
        if (Math.hypot(a.x + f*(b.x-a.x) - g.x, a.z + f*(b.z-a.z) - g.z) > 20) continue;
        if (Number.isFinite(g.y) && Number.isFinite(a.y) && Number.isFinite(b.y) && Math.abs(a.y+f*(b.y-a.y)-g.y)>5) continue;
        const t = a.time + f*(b.time-a.time);
        if (t <= (times.at(-1) ?? 0)) continue;
        evidence.push({ ...b, time:t, x:a.x+f*(b.x-a.x), z:a.z+f*(b.z-a.z) });
        times.push(t);
        distances.push(g.distance);
        found = true;
        break;
      }
      if (!found) {
        if (!allowGaps) break;
        cursor=before;
        times.push(null);
        distances.push(g.distance);
        evidence.push(null);
      }
    }
    if (times.length !== count || times.at(-1) >= lap.time) continue;
    times.push(lap.time);
    distances.push(axis.at(-1).distance);
    evidence.push(points.at(-1));
    results.push({ distances, evidence, ln: lap.number, totalTime: lap.time, times:times.slice(1), sectorTimes: times.slice(1).map((t,j) => t == null || times[j] == null ? null : t-times[j]) });
  }
  return results;
}

export function drivingEvents(frames, drivetrain) {
  const result = { spinCount: 0, lockCount: 0, spinDurationSec: 0, lockDurationSec: 0, coastingTimeSec: 0, totalFrames: frames.length };
  let prev = null;
  for (const f of frames) {
    const slips = f.tireSlipRatio || {};
    const all = Object.values(slips).filter(Number.isFinite);
    const drive = String(drivetrain).toUpperCase() === 'FWD' ? [slips.frontLeft, slips.frontRight] : String(drivetrain).toUpperCase() === 'RWD' ? [slips.rearLeft, slips.rearRight] : all;
    const throttle = f.controls?.accel ?? f.accel, brake = f.controls?.brake ?? f.brake;
    const state = { time: f.timestampMS, lapTime: clock(f), spin: throttle > 102 && drive.some(s => s > 0.15),
      lock: brake > 102 && all.some(s => s < -0.15), coast: throttle < 13 && brake < 13 && Math.abs(f.acceleration?.x) > 3.43 && f.speedKmh > 30 };
    const dt = (state.time - prev?.time) / 1000;
    if (dt > 0 && dt <= 1 && !(state.lapTime < prev.lapTime)) {
      for (const key of ['spin','lock']) {
        if (prev[key]) {
          if (!prev[key+'Counted']) result[key+'Count']++;
          result[key+'DurationSec'] += dt;
          state[key+'Counted'] = state[key];
        }
      }
      if (prev.coast) result.coastingTimeSec += dt;
    }
    prev = state;
  }
  for (const k of ['spinDurationSec','lockDurationSec','coastingTimeSec']) result[k] = Number(result[k].toFixed(2));
  return result;
}

export function compareLapInputs(selected, reference, centerline, selectedRanges=[], referenceRanges=[]) {
  if (!selected || !reference) return [];
  const count = Math.min(80, selected.frames.length-1, reference.frames.length-1);
  if (count < 2) return [];
  const compared = compareSectors([selected,reference],count,null,reference,centerline,true);
  if (compared.length !== 2) return [];
  const [a,b] = compared;
  function inputs(p) {
    if (!p) return null;
    const f = p.frame;
    const pct = n => Number.isFinite(n) ? Math.round(n/2.55) : null;
    return { time:p.time, x:p.x, z:p.z, speed:f.speedKmh ?? null, brake:pct(f.controls?.brake), throttle:pct(f.controls?.accel) };
  }
  const overlaps = (ranges,start,end) => ranges.some(r=>r.start < end && r.end > start);
  return a.sectorTimes.map((t,i)=>{
    const marked = overlaps(selectedRanges, i ? a.times[i-1] : 0, a.times[i]) || overlaps(referenceRanges, i ? b.times[i-1] : 0, b.times[i]);
    const valid = !marked && a.times[i] != null && b.times[i] != null;
    const seconds = valid ? Number((a.times[i]-b.times[i]).toFixed(3)) : null;
    const loss = valid && t != null && b.sectorTimes[i] != null ? Number((t-b.sectorTimes[i]).toFixed(3)) : null;
    return { distance:Math.round(a.distances[i+1]), seconds, loss,
      current:inputs(a.evidence[i]), reference:inputs(b.evidence[i]) };
  });
}

export function selectReviewFrames(frames, scope = {}) {
  if (scope.lapNum == null) return frames;
  const lap = Number(scope.lapNum);
  const hasRange = scope.start != null || scope.end != null;
  const start = Number(scope.start), end = Number(scope.end);
  if (!Number.isInteger(lap) || lap < 0 || (hasRange && (scope.start == null || scope.end == null || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start))) return [];
  return frames.filter(f => (f.lapNumber ?? f.lapNum) === lap && (!hasRange || (clock(f) >= start && clock(f) <= end)));
}

export function trainingSectorTimes(row, ranges = []) {
  let start = 0;
  return row.sectorTimes.map(seconds => {
    const end = start + seconds;
    const marked = ranges.some(r => r.start < end && r.end > start);
    start = end;
    return marked ? null : seconds;
  });
}

export function chooseHistoricalReference(current, other, number, count, axis) {
  if (!other || !current.trackId || current.trackId !== other.trackId || current.vehicle?.ordinal == null || String(current.vehicle.ordinal) !== String(other.vehicle?.ordinal)) return {error:'请选择同车同赛道的比赛'};
  if ((current.geometryRevision ?? null) !== (other.geometryRevision ?? null)) return {error:'赛道几何版本不同'};
  if (!current.savedAt || !other.savedAt || other.savedAt > current.savedAt) return {error:'请选择日期可核对的更早比赛'};
  const valid = collectLaps(other.data || []).filter(l=>l.time>0 && !other.trainingLabels?.[l.number]);
  const ordered = valid.filter(l=>number == null || l.number === number).sort((a,b)=>a.time-b.time);
  return { options:valid.map(l=>({number:l.number,time:l.time})), lap:ordered.find(l=>compareSectors([l],count,null,l,axis).length) };
}
