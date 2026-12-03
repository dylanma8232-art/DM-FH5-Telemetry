import React,{useState} from 'react';
import {PARAM_NAMES_ZH} from './tuneConstants';

function readPreferences(key){try{return JSON.parse(localStorage.getItem(key)) || {}}catch{return {}}}
export function AdviceReview({report,tune,sessionId,problems,onPreview}){
  const key='fh5:advice:'+tune.vehicleId;
  const [choices,setChoices]=useState(()=>readPreferences(key));
  const [hidden,setHidden]=useState([]);
  if(report.sourceTune!==JSON.stringify(tune) || report.sessionId!==(sessionId || null) || report.problemNames!==problems.map(p=>p.name).join('/'))return <p>选择已变化，请重新诊断。</p>;
  function remember(id,direction,choice){
    const entry=id+':'+direction;
    const next={...readPreferences(key)};next[entry]={...next[entry],[choice]:(next[entry]?.[choice] || 0)+1};
    try{localStorage.setItem(key,JSON.stringify(next))}catch{}setChoices(next);
  }
  function score(c){const p=choices[c.id+':'+Math.sign(c.delta)];return (p?.try || 0)-(p?.skip || 0)}
  return <section aria-label="可试车的调整"><p>{report.diagnosis}</p><small>{report.model} · {report.promptVersion} · {report.cached?'复用报告':'新报告'} · {report.tokens ?? '未知'} 词元</small>
    {report.rejected?.length>0 && <p>已排除的建议：{report.rejected.join('、')}</p>}
    {[...report.changes].sort((a,b)=>score(b)-score(a)).filter(c=>!hidden.includes(c.id)).map(c=><div key={c.id}><strong>{PARAM_NAMES_ZH[c.path[1]] || c.path[1]}　{c.current} → {c.target} {c.unit}</strong><p>{c.evidence} {c.risk}</p><small>{c.rangeConfidence==='player_confirmed'?'玩家实测范围':'目录范围'} {c.range.min} 至 {c.range.max} · 步进 {c.range.step} · AI 推断</small><p><button onClick={()=>{remember(c.id,Math.sign(c.delta),'try');onPreview(tune,{[c.path[0]]:{[c.path[1]]:c.delta}},'AI 单项试车 · '+c.evidence,{id:c.id,type:'AI',model:report.model,promptVersion:report.promptVersion,sessionId:report.sessionId,evidence:c.evidence,risk:c.risk})}}>预览此项副本</button> <button onClick={()=>{remember(c.id,Math.sign(c.delta),'skip');setHidden([...hidden,c.id])}}>跳过此项</button></p></div>)}
    {hidden.length>0 && <button onClick={()=>setHidden([])}>重新显示跳过的建议</button>}
  </section>;
}
