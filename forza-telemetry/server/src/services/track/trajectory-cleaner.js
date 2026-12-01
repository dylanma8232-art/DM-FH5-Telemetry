// 输入已经按游戏圈号切出一圈，只闭合最后一段；立体交叉点可以出现在圈中任何位置。
export function fixLoopClosure(points) {
  if (!points?.length) return points;
  const a = points[0], b = points.at(-1);
  if (a.x === b.x && a.z === b.z && a.y === b.y) return points;
  return [...points, { ...a, s: (b.s || 0) + Math.hypot(b.x - a.x, b.z - a.z) }];
}

export function detectLoopAndExtractSingleLap(points) {
  const open = { isLoop: false, singleLap: points, method: 'none' };
  if (!points?.length) return open;
  let start = 0;
  let best = null;
  let bestRank = 0;
  let anchored = false;
  for (let i = 1; i < points.length; i++) {
    const lap = points[i].lapNum, previous = points[i - 1].lapNum;
    if (lap === previous) continue;
    const crossed = Number.isInteger(previous) && lap === previous + 1;
    const a = points[start], b = points[i];
    const gap = Math.hypot(b.x - a.x, b.z - a.z, (b.y ?? 0) - (a.y ?? 0));
    const rank = anchored ? 2 : 1;
    if (crossed && i - start >= 3 && gap < 45 && rank > bestRank) {
      best = points.slice(start, i + 1);
      bestRank = rank;
    }
    start = i;
    anchored = crossed;
  }
  return best ? { isLoop: true, singleLap: best, method: 'lapNum' } : open;
}

/**
 * 环道缝合：将环形轨迹的首尾两端平滑连接，抹平起跑线处的物理裂口
 * @param {Array} traj 轨迹点数组
 * @returns {Array} 缝合后的轨迹
 */

export /**
 * 环道缝合：将环形轨迹的首尾两端平滑连接，抹平起跑线处的物理裂口
 * @param {Array} traj 轨迹点数组
 * @returns {Array} 缝合后的轨迹
 */
function stitchLoopTrajectory(traj) {
  if (!traj || traj.length < 50) return traj;
  const pStart = traj[0];
  const pEnd = traj[traj.length - 1];
  const dx = pStart.x - pEnd.x;
  const dz = pStart.z - pEnd.z;
  const dist = Math.sqrt(dx * dx + dz * dz);

  // 如果断口在 5米到 300米之间，进行渐进式平滑缝合
  if (dist > 5 && dist < 300) {
    // 选取最后 15% 的点（至少20个点，最多100个点）用于过渡缝合
    const stitchCount = Math.max(20, Math.min(100, Math.floor(traj.length * 0.15)));
    const startStitchIdx = traj.length - stitchCount;
    console.log(`[环道缝合] 缝合断口距离: ${dist.toFixed(2)}米, 过渡点数: ${stitchCount}`);

    // 对所有的坐标和属性进行线性渐进偏置
    for (let i = 0; i < stitchCount; i++) {
      const idx = startStitchIdx + i;
      const ratio = (i + 1) / stitchCount; // 渐变系数：0 -> 1

      traj[idx].x += dx * ratio;
      traj[idx].z += dz * ratio;
      if (traj[idx].y !== undefined && pStart.y !== undefined) {
        traj[idx].y += (pStart.y - traj[idx].y) * ratio;
      }

      // 平滑过度 yaw 方向角
      let startYaw = pStart.yaw || 0;
      let currYaw = traj[idx].yaw || 0;
      let yawDiff = startYaw - currYaw;
      while (yawDiff > Math.PI) yawDiff -= 2 * Math.PI;
      while (yawDiff < -Math.PI) yawDiff += 2 * Math.PI;
      traj[idx].yaw = currYaw + yawDiff * ratio;
    }

    // 强制最后一点完全等同于起点
    traj[traj.length - 1].x = pStart.x;
    traj[traj.length - 1].z = pStart.z;
    if (pStart.y !== undefined) traj[traj.length - 1].y = pStart.y;
    traj[traj.length - 1].yaw = pStart.yaw;
  }
  return traj;
}

/**
 * 物理纠偏：利用 normalizedDrivingLine 将偏离的轨迹点拉回中心
 */

export /**
 * 物理纠偏：利用 normalizedDrivingLine 将偏离的轨迹点拉回中心
 */
function densifyTrajectory(traj, maxDist = 2.0) {
  if (!traj || traj.length < 2) return traj;
  let dense = [traj[0]];
  for (let i = 1; i < traj.length; i++) {
    let p1 = traj[i - 1],
      p2 = traj[i];
    let dx = p2.x - p1.x,
      dy = (p2.y || 0) - (p1.y || 0),
      dz = p2.z - p1.z;
    let dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist > maxDist) {
      let steps = Math.ceil(dist / maxDist);
      for (let j = 1; j < steps; j++) {
        let ratio = j / steps;
        dense.push({
          ...p1,
          x: p1.x + dx * ratio,
          y: Number.isFinite(p1.y) && Number.isFinite(p2.y) ? p1.y + dy * ratio : undefined,
          z: p1.z + dz * ratio,
          yaw: (p1.yaw || 0) + ((p2.yaw || 0) - (p1.yaw || 0)) * ratio,
          speed: (p1.speed || 0) + ((p2.speed || 0) - (p1.speed || 0)) * ratio,
          drivingLine: (p1.drivingLine || 0) + ((p2.drivingLine || 0) - (p1.drivingLine || 0)) * ratio
        });
      }
    }
    dense.push(p2);
  }
  return dense;
}

export function correctTrajectoryDrivingLine(traj) {
  if (!traj || traj.length < 2) return traj;
  const corrected = [];
  for (let i = 0; i < traj.length; i++) {
    const p = traj[i];
    let pNext = traj[Math.min(i + 1, traj.length - 1)];
    let pPrev = traj[Math.max(i - 1, 0)];
    let dx = pNext.x - pPrev.x;
    let dz = pNext.z - pPrev.z;
    let len = Math.sqrt(dx * dx + dz * dz);
    if (len < 0.01) {
      corrected.push({
        ...p
      });
      continue;
    }
    let tx = dx / len;
    let tz = dz / len;
    let nx = tz;
    let nz = -tx;
    let dl = p.drivingLine || 0;
    let offset = dl * 0.1;
    corrected.push({
      ...p,
      x: p.x + nx * offset,
      z: p.z + nz * offset
    });
  }
  return corrected;
}

/**
 * 使用带时间窗限制与方向惩罚的 DTW 对齐两条轨迹
 * @param {Array} ref 基准线
 * @param {Array} target 目标线
 * @param {number} windowSize 搜索窗口大小
 */



