import React, { useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, ReferenceLine } from 'recharts';

export function LapReview({ analysis, sessions, selectedLap, setSelectedLap, referenceLap, setReferenceLap,
  referenceId, setReferenceId, advanced, labelLap }) {
  const [inspected,setInspected] = useState(null);
  if (!analysis?.laps?.length) return null;
  const active = selectedLap ?? analysis.defaultLap;
  const knownLap = analysis.laps.some(l => l.number === active);
  const car = analysis.vehicle?.ordinal;
  const history = sessions.filter(s => car != null && analysis.trackId && s.trackId === analysis.trackId && (s.geometryRevision ?? null) === (analysis.geometryRevision ?? null) &&
    String(s.vehicle?.ordinal) === String(car) && s.id !== analysis.sessionId && s.savedAt <= analysis.date);
  const currentData = advanced?.sessionId === analysis.sessionId && advanced.selection === selectedLap && advanced.reference === referenceLap && advanced.referenceId === referenceId ? advanced : null;
  const compact = { display:'flex', flexWrap:'wrap', gap:12, marginBottom:12 };
  const rows=currentData?.timeDelta || [];
  const largest=rows.reduce((max,r)=>!max || r.loss>max.loss ? r : max,null);
  const point=rows.find(r=>r.distance===inspected) || largest;
  return <section aria-label="圈次与比较" style={{ marginBottom:12 }}>
    <div style={compact}>
      <label>查看圈次 <select value={selectedLap ?? ''} onChange={e => setSelectedLap(e.target.value === '' ? null : Number(e.target.value))}>
        <option value="">自动选择{knownLap ? ' · 第 ' + (analysis.defaultLap + 1) + ' 圈' : ''}</option>
        {analysis.laps.filter(l => l.number != null).map(l => <option key={l.number} value={l.number}>第 {l.number+1} 圈 · {l.time ? l.time.toFixed(3)+' 秒' : l.completed ? '已过线' : '录制片段'}</option>)}
      </select></label>
      <label>参考比赛 <select value={referenceId} onChange={e => { setReferenceId(e.target.value); setReferenceLap(null); }}>
        <option value="">本场</option>{history.map(s => <option key={s.id} value={s.id}>{new Date(s.savedAt).toLocaleString()} · {s.tuneName || '未记录调校'}</option>)}
      </select></label>
      {!referenceId && <label>参考圈 <select value={referenceLap ?? ''} onChange={e=>setReferenceLap(e.target.value === '' ? null : Number(e.target.value))}>
        <option value="">首个覆盖完整的圈</option>{analysis.laps.filter(l=>l.time>0 && !analysis.trainingLabels?.[l.number]).map(l=><option key={l.number} value={l.number}>第 {l.number+1} 圈</option>)}
      </select></label>}
      {knownLap && <label>个人训练标记 <select value={analysis.trainingLabels?.[active] || ''} onChange={e=>labelLap(active,e.target.value)}>
        <option value="">计入训练统计</option>{['事故','回退','测试'].map(k=><option key={k}>{k}</option>)}
      </select></label>}
    </div>
    {currentData?.timeDelta?.length > 0 && (referenceId || active !== currentData.referenceNumber) && <>
      <strong>相对参考第 {currentData.referenceNumber+1} 圈的累计时差</strong>
      <ResponsiveContainer width="100%" height={138}><LineChart data={currentData.timeDelta} onClick={e=>setInspected(e?.activePayload?.[0]?.payload?.distance ?? null)}>
        <XAxis dataKey="distance" type="number" domain={['dataMin','dataMax']} unit="米"/><YAxis unit="秒"/><Tooltip/><ReferenceLine y={0}/>
        <Line dataKey="seconds" name="落后时间" unit="秒" stroke="var(--accent)" isAnimationActive={false}/>
      </LineChart></ResponsiveContainer>
      {point && <details open><summary>速度与踏板对照 · {point.distance} 米</summary>
        <label>查看位置 <input type="range" aria-label="时差曲线位置" min="0" max={rows.length-1} value={rows.indexOf(point)} onChange={e=>setInspected(rows[Number(e.target.value)].distance)}/></label>
        <table><thead><tr><th>指标</th><th>当前圈</th><th>参考圈</th></tr></thead><tbody>
          {[['speed','速度（千米/小时）'],['brake','刹车（%）'],['throttle','油门（%）']].map(([k,label])=><tr key={k}><td>{label}</td><td>{point.current[k] ?? '暂无'}</td><td>{point.reference[k] ?? '暂无'}</td></tr>)}
        </tbody></table>
      </details>}
    </>}
    {currentData && !currentData.hasMatchedLap && <p>当前圈或参考圈缺少可匹配的完整分段。</p>}
    {referenceId && currentData?.training && <div style={compact}>{['current','reference'].map(key=>{
      const s=currentData.training[key]; return <div key={key}><strong>{key==='current'?'本场':'参考场'} · {(key==='current'?currentData.training.tune:currentData.training.referenceTune) || '未记录调校'}</strong> · {s ? s.count+' 个有效圈，中位数 '+s.median.toFixed(3)+' 秒，最快 '+s.best.toFixed(3)+' 秒，极差 '+s.spread.toFixed(3)+' 秒' : '无有效圈'}</div>;
    })}</div>}
  </section>;
}
