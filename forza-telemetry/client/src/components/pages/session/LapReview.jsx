import './LapReview.css';
import React, { useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, ReferenceDot, ReferenceLine } from 'recharts';

export function LapReview({ analysis, sessions, selectedLap, setSelectedLap, referenceLap, setReferenceLap,
  referenceId, setReferenceId, advanced, labelLap, saveReviewPlan, inspected, setInspected, tunes }) {
  const [rangeStart,setRangeStart] = useState('');
  const [rangeEnd,setRangeEnd] = useState('');
  if (!analysis) return null;
  if (!analysis.laps?.length) return <p>仅有比赛摘要，可查看游戏成绩。缺少逐帧数据，无法按圈绘图。</p>;
  const active = selectedLap ?? analysis.defaultLap;
  const knownLap = analysis.laps.some(l => l.number === active);
  const car = analysis.vehicle?.ordinal;
  const history = sessions.filter(s => car != null && analysis.trackId && s.trackId === analysis.trackId && (s.geometryRevision ?? null) === (analysis.geometryRevision ?? null) &&
    String(s.vehicle?.ordinal) === String(car) && s.id !== analysis.sessionId && s.savedAt <= analysis.date);
  const currentData = advanced?.sessionId === analysis.sessionId && advanced.selection === selectedLap && advanced.reference === referenceLap && advanced.referenceId === referenceId ? advanced : null;
  const compact = { display:'flex', flexWrap:'wrap', gap:12, marginBottom:12 };
  const rows=(currentData?.timeDelta || []).filter(r=>r.current && r.reference && r.seconds != null);
  const largest=rows.reduce((max,r)=>!max || r.loss>max.loss ? r : max,null);
  const point=rows.find(r=>r.distance===inspected) || largest;
  return <section className="lap-review" aria-label="圈次与比较" style={{ marginBottom:12 }}>
    <p>{analysis.routeFormat} · 游戏最快圈 · {analysis.成绩?.最快圈速 > 0 ? Number(analysis.成绩.最快圈速).toFixed(3)+' 秒' : '暂无成绩'}　记录用时 · {analysis.成绩?.总时长 > 0 ? (analysis.成绩.总时长/1000).toFixed(1)+' 秒'+(analysis.durationUnit ? '' : '（按历史毫秒格式）') : '未知'}</p>
    <div style={compact}>
      <label>查看圈次 <select value={selectedLap ?? ''} onChange={e => setSelectedLap(e.target.value === '' ? null : Number(e.target.value))}>
        <option value="">{analysis.defaultLapReason || '自动选择'}{knownLap ? ' · 第 ' + (analysis.defaultLap + 1) + ' 圈' : ''}</option>
        {analysis.laps.filter(l => l.number != null).map(l => <option key={l.number} value={l.number}>第 {l.number+1} 圈 · {l.time ? Number(l.time).toFixed(3)+' 秒' : l.completed ? '已过线' : '录制片段'}</option>)}
      </select></label>
      <label>参考比赛 <select value={referenceId} onChange={e => { setReferenceId(e.target.value); setReferenceLap(null); }}>
        <option value="">本场</option>{history.map(s => <option key={s.id} value={s.id}>{new Date(s.savedAt).toLocaleString()} · {(s.tuneName || '未记录调校') + ' · PI ' + (s.vehicle?.performanceIndex ?? '未知')}</option>)}
      </select></label>
      {<label>参考圈 <select value={referenceLap ?? ''} onChange={e=>setReferenceLap(e.target.value === '' ? null : Number(e.target.value))}>
        <option value="">{referenceId ? "最快的可比圈" : "首个覆盖完整的圈"}</option>{(referenceId ? currentData?.referenceOptions || [] : analysis.laps).filter(l=>l.time>0 && (referenceId || !analysis.trainingLabels?.[l.number])).map(l=><option key={l.number} value={l.number}>第 {l.number+1} 圈</option>)}
      </select></label>}
      {knownLap && <label>个人训练标记 <select value={analysis.trainingLabels?.[active] || ''} onChange={e=>labelLap(active,e.target.value)}>
        <option value="">计入训练统计</option>{['事故','回退','测试'].map(k=><option key={k}>{k}</option>)}
      </select></label>}
    </div>
    <details key={analysis.sessionId}><summary>调校验证记录</summary>
      <form onSubmit={e=>{e.preventDefault(); const fields=Object.fromEntries(new FormData(e.currentTarget)); saveReviewPlan({...fields, referenceId});}}>
        <label>实测调校 <select name="tuneId" defaultValue={analysis.tuneId || ''}><option value="">未指定</option>{Object.values(tunes || {}).filter(t=>car != null && String(t.vehicleId ?? t.carOrdinal)===String(car)).map(t=><option key={t.id} value={t.id}>{t.name || t.id}</option>)}</select></label>
        {[['change','本次改动'],['expected','预期改善'],['section','测试区段']].map(([name,label])=><label key={name}>{label} <input name={name} maxLength={500} defaultValue={analysis.reviewPlan?.[name] || ''}/></label>)}
        <button type="submit">保存验证记录</button>
      </form>
      {analysis.reviewPlan?.referenceId && <p>记录时的对照比赛 · {analysis.reviewPlan.referenceId}</p>}
    </details>
    {currentData && <p>分段依据 · {currentData.timingSource || '缺少轨迹'}。{history.length === 0 ? '没有同车、同赛道版本的更早比赛可供比较。' : ''}</p>}
    {knownLap && <details><summary>区间训练标记</summary>
      <label>开始圈内秒数 <input type="number" min="0" value={rangeStart} onChange={e=>setRangeStart(e.target.value)}/></label>
      <label>结束圈内秒数 <input type="number" min="0" value={rangeEnd} onChange={e=>setRangeEnd(e.target.value)}/></label>
      {['事故','测试','回退'].map(label=><button key={label} disabled={rangeStart === '' || Number(rangeStart)<0 || Number(rangeEnd)<=Number(rangeStart)} onClick={()=>labelLap(active,label,[Number(rangeStart),Number(rangeEnd)])}>{label}</button>)}
      {(analysis.trainingRanges?.[active] || []).map(r=><p key={r.start+'-'+r.end}>{r.start} 至 {r.end} 秒 · {r.label} <button onClick={()=>labelLap(active,'',[r.start,r.end])}>撤销</button></p>)}
    </details>}
    {currentData?.timeDelta?.length > 0 && (referenceId || active !== currentData.referenceNumber) && <>
      <strong>相对参考第 {currentData.referenceNumber+1} 圈的累计时差</strong>
      <ResponsiveContainer width="100%" height={138}><LineChart data={currentData.timeDelta} onClick={e=>setInspected(e?.activePayload?.[0]?.payload?.distance ?? null)}>
        <XAxis dataKey="distance" type="number" domain={['dataMin','dataMax']} unit="米"/><YAxis unit="秒"/><Tooltip/><ReferenceLine y={0}/>
        <Line dot={false} dataKey="seconds" name="落后时间" unit="秒" stroke="var(--accent)" isAnimationActive={false}/>
      </LineChart></ResponsiveContainer>
      {point && <details open><summary>速度与踏板对照 · {point.distance} 米</summary>
        <label>查看位置 <input type="range" aria-label="时差曲线位置" min="0" max={rows.length-1} value={rows.indexOf(point)} onChange={e=>setInspected(rows[Number(e.target.value)].distance)}/></label>
        <ResponsiveContainer width="100%" height={150}><LineChart data={rows.map(r=>r.current)}>
          <XAxis type="number" dataKey="x" domain={['dataMin','dataMax']} hide/><YAxis type="number" domain={['dataMin','dataMax']} hide/>
          <Line dataKey="z" name="当前圈轨迹" stroke="var(--accent)" dot={false} isAnimationActive={false}/>
          <ReferenceDot x={point.current.x} y={point.current.z} r={5} fill="var(--text-primary)"/>
        </LineChart></ResponsiveContainer>
        <table><thead><tr><th>指标</th><th>当前圈</th><th>参考圈</th></tr></thead><tbody>
          {[['speed','速度（千米/小时）'],['brake','刹车（%）'],['throttle','油门（%）']].map(([k,label])=><tr key={k}><td>{label}</td><td>{point.current[k] ?? '暂无'}</td><td>{point.reference[k] ?? '暂无'}</td></tr>)}
        </tbody></table>
      </details>}
    </>}
    {analysis.recordedSeconds > 0 && !analysis.laps.some(l=>l.completed) && <p>游戏比赛计时 {Number(analysis.recordedSeconds).toFixed(3)} 秒 · 完赛状态待定</p>}
    {currentData && !currentData.hasMatchedLap && <p>当前圈或参考圈缺少可匹配的完整分段。</p>}
    {referenceId && currentData?.training && <div style={compact}>{['current','reference'].map(key=>{
      const s=currentData.training[key]; return <div key={key}><strong>{key==='current'?'本场':'参考场'} · {(key==='current'?currentData.training.tune:currentData.training.referenceTune) || '未记录调校'}</strong> · {s ? s.count+' 个有效圈，中位数 '+s.median.toFixed(3)+' 秒，最快 '+s.best.toFixed(3)+' 秒，极差 '+s.spread.toFixed(3)+' 秒' : '无有效圈'}</div>;
    })}</div>}
  </section>;
}
