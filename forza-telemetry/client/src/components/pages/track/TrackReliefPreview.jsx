import { useEffect, useRef, useState } from 'react';

const home = { yaw: -0.45, pitch: 0.65, zoom: 1 };
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

export function hasTrackElevation(points) {
  return points?.length > 1 && points.every(p => Number.isFinite(p.y) && Number.isFinite(p.x) && Number.isFinite(p.z)) && points.some(p => p.y !== 0);
}

function drawRelief(canvas, points, turn, view) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  const c = Math.cos(view.yaw), s = Math.sin(view.yaw);
  const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
  const floor = points.reduce((y, p) => Math.min(y, p.y), Infinity);
  const projected = points.map((p, i) => {
    const depth = p.x * s + p.z * c;
    const idx = p.origIdx ?? i;
    const active = turn && (turn.startIdx <= turn.endIdx ? idx >= turn.startIdx && idx <= turn.endIdx : idx >= turn.startIdx || idx <= turn.endIdx);
    return { x: p.x * c - p.z * s, y: depth * sp - p.y * cp, floorY: depth * sp - floor * cp, depth: depth * cp + p.y * sp, active };
  });
  const selected = turn ? projected.filter(p => p.active) : [];
  const bounds = selected.length ? selected : projected;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of bounds) {
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  const scale = view.zoom * Math.min(w * 0.82 / Math.max(20, x1-x0), h * 0.68 / Math.max(20, y1-y0));
  const sx = x => w/2 + (x - (x0+x1)/2) * scale;
  const sy = y => h/2 + (y - (y0+y1)/2) * scale;
  // 同一中心线在最低海拔平面上的投影，为坡高提供参照。
  ctx.beginPath();
  projected.forEach((p, i) => {
    if (i === 0) ctx.moveTo(sx(p.x), sy(p.floorY));
    else ctx.lineTo(sx(p.x), sy(p.floorY));
  });
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#484f58';
  ctx.stroke();
  const segments = projected.slice(1).map((b,i) => ({a: projected[i], b}));
  segments.sort((u,v) => u.a.depth + u.b.depth - v.a.depth - v.b.depth);
  ctx.lineCap = 'round';
  for (const {a,b} of segments) {
    ctx.beginPath(); ctx.moveTo(sx(a.x), sy(a.y)); ctx.lineTo(sx(b.x), sy(b.y));
    ctx.lineWidth = 4; ctx.strokeStyle = a.active && b.active ? '#ffd33d' : '#58a6ff'; ctx.stroke();
  }
}

export function TrackReliefPreview({ points, turns, editingTurnIndex }) {
  const canvas = useRef(null);
  const drag = useRef(null);
  const [view, setView] = useState(home);
  const [focus, setFocus] = useState(editingTurnIndex ?? -1);
  useEffect(() => { setFocus(editingTurnIndex ?? -1); }, [editingTurnIndex]);
  useEffect(() => {
    const draw = () => drawRelief(canvas.current, points, turns?.[focus], view);
    const observer = new ResizeObserver(draw);
    observer.observe(canvas.current); draw();
    return () => observer.disconnect();
  }, [points, turns, focus, view]);
  const zoom = factor => setView(v => ({ ...v, zoom: clamp(v.zoom * factor, 0.4, 5) }));
  const orbit = (dx, dy) => setView(v => ({...v, yaw:v.yaw+dx, pitch:clamp(v.pitch+dy,0.05,Math.PI/2)}));
  return <section aria-label="立体赛道预览" style={{ position:'absolute', inset:0, zIndex:11, background:'#0d1117', display:'flex', flexDirection:'column' }}>
    <div style={{ display:'flex', flexWrap:'wrap', gap:6, padding:8 }}>
      <select aria-label="聚焦弯道" value={focus} onChange={e => { setFocus(Number(e.target.value)); setView(home); }}>
        <option value={-1}>全赛道</option>
        {turns?.map((t,i) => <option key={i} value={i}>第 {i+1} 弯 · {t.direction === 'left' ? '左' : '右'}{t.severity}</option>)}
      </select>
      <button onClick={() => zoom(1.25)}>放大</button><button onClick={() => zoom(0.8)}>缩小</button>
      <button onClick={() => { setView(home); setFocus(-1); }}>还原全景</button>
    </div>
    <canvas ref={canvas} aria-label="拖动旋转赛道，方向键调整视角" tabIndex={0} style={{ width:'100%', flex:1, minHeight:0, touchAction:'none', cursor:'grab' }}
      onPointerDown={e => { drag.current = [e.clientX,e.clientY]; e.currentTarget.setPointerCapture(e.pointerId); }}
      onLostPointerCapture={() => { drag.current = null; }}
      onPointerMove={e => {
        if (!drag.current) return;
        orbit((e.clientX-drag.current[0])*0.01,(e.clientY-drag.current[1])*0.01);
        drag.current=[e.clientX,e.clientY];
      }} onKeyDown={e => {
        const angles = {ArrowLeft:[-0.15,0],ArrowRight:[0.15,0],ArrowUp:[0,0.1],ArrowDown:[0,-0.1]};
        if (!angles[e.key]) return;
        e.preventDefault(); e.stopPropagation(); orbit(...angles[e.key]);
      }} />
    <small style={{color:'#c9d1d9', padding:'4px 10px'}}>拖动旋转 · 灰线为底面投影</small>
  </section>;
}
