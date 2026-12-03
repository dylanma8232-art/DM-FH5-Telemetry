import React,{useEffect,useState} from 'react';
import {FIX_PARAM_MAP} from '../../../utils/tuneForm.js';
import {api} from '../../../services/api.js';

export function PersonalBaselines({vehicleId,tracks,targetPi,onUse}) {
  const [track,setTrack]=useState('');
  const [result,setResult]=useState(null);
  useEffect(()=>{
    let active=true;setResult(null);
    if(track && vehicleId) api.tunes.personalBaselines({vehicleId,trackId:track,targetPi}).then(r=>{if(active)setResult(r)}).catch(e=>{if(active)setResult({error:e.message})});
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
      const ids={frontDiffAccel:'diff_front_accel',rearDiffAccel:'diff_rear_accel',finalDrive:'final_drive',brakePressure:'brake_pressure',frontRideHeight:'ride_height_front',frontTirePressure:'tire_pressure_front',rearTirePressure:'tire_pressure_rear'};
      for(const change of signal.changes){
        const p=shop.tuneParameters.find(item=>item.id===ids[change.key]);
        if(!p?.range || p.rangeConfidence==='vehicle_specific_unknown' || !FIX_PARAM_MAP[change.key])continue;
        const [group,field]=FIX_PARAM_MAP[change.key].split('.'); const raw=snapshot[group]?.[field];
        if(raw==null || raw==='' || !Number.isFinite(Number(raw)))continue;
        const {min,max,step}=p.range;
        const base=Number(raw);const proposed=base+(change.relative ? base*change.delta/100 : change.delta);
        const value=Number(Math.max(min,Math.min(max,min+Math.round((proposed-min)/step)*step)).toFixed(8));
        if(base===value)continue;
        onUse({...snapshot,[group]:{...snapshot[group],[field]:value}, notes:[snapshot.notes,signal.title+'：'+change.parameter+' '+base+' → '+value+' '+change.unit+'；同赛道复测。'].filter(Boolean).join('\n')});return;
      }
      setMessage('此建议缺少已确认的范围或当前值，或参数已到边界。');
    } catch(e){if(version===context.current)setMessage(e.message)} finally{setBusy(false)}
  }
  if(!vehicleId)return null;
  return <details><summary>从我的比赛选择试车基线</summary><label>赛道 <select aria-label="历史试车赛道" value={track} onChange={e=>setTrack(e.target.value)}><option value="">选择赛道</option>{tracks.map(t=><option key={t.id} value={t.id}>{t.name || t.trackName || t.id}</option>)}</select></label>
    {track && <div aria-live="polite">{result?.error || (!result ? '正在读取比赛…' : !result.baselines.length ? '需要同车同赛道至少两场有效圈成绩，并在复盘中确认相同调校版本和实际 PI。' : result.baselines.map((b,i)=><p key={i}>{b.snapshot.name} · PI {b.pi} · 赛道版本 {b.revision} · {b.sessions} 场 · {b.median == null ? '缺少可比较的完整用时' : '各场最佳圈中位数 '+b.median.toFixed(3)+' 秒'} <button type="button" onClick={()=>onUse(b.snapshot)}>以此创建试车副本</button>{b.recurring?.map(sig=><span key={sig.title} style={{display:'block'}}>{sig.count} 场出现「{sig.title}」 <button disabled={busy} type="button" onClick={()=>tryChange(b.snapshot,sig)}>生成单项调整副本</button></span>)}</p>))}</div>}
    {message && <p role="status">{message}</p>}
  </details>;
}
