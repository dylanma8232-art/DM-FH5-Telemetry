import React,{useEffect,useState} from 'react';
import {FIX_PARAM_MAP} from '../../../utils/tuneForm.js';
import {gameTarget,TUNE_DEFAULT_KEY_MAP} from '../../../utils/gameTuneParameters.js';
import {PARAM_NAMES_ZH} from './tuneConstants.js';
import {api} from '../../../services/api.js';

export function PersonalBaselines({vehicleId,tracks,targetPi,onUse}) {
  const [track,setTrack]=useState('');
  const [result,setResult]=useState(null);
  useEffect(()=>{
    let active=true;setResult(null);
    if(track && vehicleId) api.tunes.personalBaselines({vehicleId,trackId:track,targetPi,trials:1}).then(r=>{if(active)setResult(r)}).catch(e=>{if(active)setResult({error:e.message})});
    return ()=>{active=false};
  },[vehicleId,track,targetPi]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const context=React.useRef(0);
  useEffect(()=>{context.current++;setMessage('');return ()=>{context.current++}},[vehicleId,track,targetPi]);
  async function tryChange(snapshot,signal) {
    const version=context.current;
    setBusy(true);setMessage('');
    try {
      const shop=await api.vehicles.getUpgrades(vehicleId,{selections:JSON.stringify(snapshot.parts || {}), driveType:snapshot.driveType || '',...(snapshot.tuningCapabilities ? {capabilities:JSON.stringify(snapshot.tuningCapabilities)} : {})});
      if (version!==context.current)return;
      for(const change of signal.changes){
        const path=FIX_PARAM_MAP[change.key]; if(!path)continue;
        const [group,field]=path.split('.'); const raw=snapshot[group]?.[field];
        const base=Number(raw), value=gameTarget(shop.tuneParameters,path,raw,change.delta,change.relative);
        if(value==null || base===value)continue;
        onUse({...snapshot,[group]:{...snapshot[group],[field]:value}, notes:[snapshot.notes,signal.title+'：'+change.parameter+' '+base+' → '+value+' '+change.unit+'；同赛道复测。'].filter(Boolean).join('\n')});return;
      }
      setMessage('此建议缺少已确认的范围或当前值，或参数已到边界。');
    } catch(e){if(version===context.current)setMessage(e.message)} finally{setBusy(false)}
  }
  if(!vehicleId)return null;
  return <details><summary>从我的比赛选择试车基线</summary><label>赛道 <select aria-label="历史试车赛道" value={track} onChange={e=>setTrack(e.target.value)}><option value="">选择赛道</option>{tracks.map(t=><option key={t.id} value={t.id}>{t.name || t.trackName || t.id}</option>)}</select></label>
    {track && <div aria-live="polite">{result?.error || (!result ? '正在读取比赛…' : !result.baselines.length ? '同车同赛道至少两场，复盘中确认相同方案和实测 PI。有完整成绩可比较圈速，有遥测可核对重复症状。' : result.baselines.map((b,i)=><p key={i}>{b.snapshot.name} · PI {b.pi} · 赛道版本 {b.revision} · {b.sessions} 场 · {b.median == null ? '缺少可比较的完整用时' : '各场最佳圈中位数 '+b.median.toFixed(3)+' 秒'} <button type="button" onClick={()=>onUse(b.snapshot)}>以此创建试车副本</button>{b.recurring?.map(sig=><span key={sig.title} style={{display:'block'}}>{sig.count} 场出现「{sig.title}」 <button disabled={busy} type="button" onClick={()=>tryChange(b.snapshot,sig)}>生成单项调整副本</button></span>)}</p>))}</div>}
    {result?.trials?.length>0 && <section><h4>原方案 → 调整 → 恢复原方案</h4><p>{result.trials.length} 组复测 · {result.trials.filter(t=>t.verdict==='复测较快').length} 组较快 · {result.trials.filter(t=>t.verdict==='复测较慢').length} 组较慢</p>{result.trials.map((t,i)=><p key={i}>{PARAM_NAMES_ZH[TUNE_DEFAULT_KEY_MAP[t.parameter]?.[1]] || TUNE_DEFAULT_KEY_MAP[t.parameter]?.[1]} {t.from} → {t.to} · {t.verdict}<br/>三组各场最佳的中位数 {t.times.map(v=>v.toFixed(3)).join(' / ')} 秒（{t.counts.join(' / ')} 场）{t.sectors.map((v,j)=>v && <small key={j} style={{display:'block'}}>第 {j+1} 段 {v.map(n=>n.toFixed(3)).join(' / ')} 秒</small>)}</p>)}</section>}
    {track && result?.trials?.length===0 && <small>复测需同车同赛道同 PI，原方案、单项调整、恢复原方案各至少两场。</small>}
    {message && <p role="status">{message}</p>}
  </details>;
}
