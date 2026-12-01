// 在交叉处，只有距离相近的路段需要借助上一帧进度判别；回溯和传送仍可全局重定位。
export function findNearestIndex(position, points, previous = -1, loop = false) {
  if (!position || !points?.length) return -1;
  let best = -1;
  let minScore = Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const dy = Number.isFinite(position.y) && Number.isFinite(p.y) ? position.y - p.y : 0;
    const spatial = (position.x - p.x) ** 2 + (position.z - p.z) ** 2 + dy ** 2;
    let gap = Math.abs(previous - i);
    if (loop) gap = Math.min(gap, points.length - gap);
    const continuity = previous >= 0 ? Math.min(36, (gap * 0.22) ** 2) : 0;
    const score = spatial + continuity;
    if (score < minScore) {
      best = i;
      minScore = score;
    }
  }
  return best;
}
