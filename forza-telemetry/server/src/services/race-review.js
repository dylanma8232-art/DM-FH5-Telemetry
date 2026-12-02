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
function pathSamples(lap) {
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
      if (step > 100 || time < prev.time || time - prev.time > 2) return null;
      distance += step;
    }
    points.push({ x, y:frame.position?.y ?? frame.positionY, z, time, distance, frame });
  }
  return distance > 0 ? points : null;
}

// 在一条完整参考轨迹上建立带方向的横截线，所有比较圈按同一组门计时。
export function compareSectors(laps, count, referenceNumber, referenceLap) {
  const candidates = laps.map(lap => ({ lap, points: pathSamples(lap) })).filter(c => c.points);
  const ref = referenceLap ? { lap: referenceLap, points: pathSamples(referenceLap) } :
    referenceNumber == null ? candidates[0] : candidates.find(c => c.lap.number === referenceNumber);
  if (!ref?.points) return [];

  const gates = [];
  let i = 1;
  for (let n = 1; n < count; n++) {
    const distance = ref.points.at(-1).distance * n / count;
    while (ref.points[i].distance < distance) i++;
    const a = ref.points[i-1], b = ref.points[i];
    const fraction = (distance - a.distance) / (b.distance - a.distance);
    gates.push({ y: Number.isFinite(a.y) && Number.isFinite(b.y) ? a.y + fraction*(b.y-a.y) : null, x: a.x + fraction * (b.x-a.x), z: a.z + fraction * (b.z-a.z), dx: b.x-a.x, dz: b.z-a.z });
  }
  const results = [];
  for (const { lap, points } of candidates) {
    let cursor = 1;
    const times = [0];
    const distances = [0];
    const evidence = [];
    for (const g of gates) {
      let found = false;
      for (; cursor < points.length; cursor++) {
        const a = points[cursor-1], b = points[cursor];
        const left = (a.x-g.x)*g.dx + (a.z-g.z)*g.dz;
        const right = (b.x-g.x)*g.dx + (b.z-g.z)*g.dz;
        if (left > 0 || right < 0 || right <= left) continue;
        const f = -left / (right-left);
        if (Math.hypot(a.x + f*(b.x-a.x) - g.x, a.z + f*(b.z-a.z) - g.z) > 20) continue;
        if (Number.isFinite(g.y) && Number.isFinite(a.y) && Number.isFinite(b.y) && Math.abs(a.y+f*(b.y-a.y)-g.y)>5) continue;
        const t = a.time + f*(b.time-a.time);
        if (t <= times.at(-1)) continue;
        evidence.push(b);
        times.push(t);
        distances.push(a.distance + f*(b.distance-a.distance));
        found = true;
        break;
      }
      if (!found) break;
    }
    if (times.length !== count || times.at(-1) >= lap.time) continue;
    times.push(lap.time);
    distances.push(points.at(-1).distance);
    evidence.push(points.at(-1));
    results.push({ distances, evidence, ln: lap.number, totalTime: lap.time, sectorTimes: times.slice(1).map((t,j) => t-times[j]) });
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

export function compareLapInputs(selected, reference) {
  if (!selected || !reference) return [];
  const count = Math.min(80, selected.frames.length-1, reference.frames.length-1);
  if (count < 2) return [];
  const compared = compareSectors([selected,reference],count,null,reference);
  if (compared.length !== 2) return [];
  const [a,b] = compared;
  function inputs(p) {
    const f = p.frame;
    const pct = n => Number.isFinite(n) ? Math.round(n/2.55) : null;
    return { x:p.x, z:p.z, speed:f.speedKmh ?? null, brake:pct(f.controls?.brake), throttle:pct(f.controls?.accel) };
  }
  let seconds=0;
  return a.sectorTimes.map((t,i)=>{
    const loss=t-b.sectorTimes[i];
    seconds+=loss;
    return { distance:Math.round(a.distances[i+1]), seconds:Number(seconds.toFixed(3)), loss:Number(loss.toFixed(3)),
      current:inputs(a.evidence[i]), reference:inputs(b.evidence[i]) };
  });
}
