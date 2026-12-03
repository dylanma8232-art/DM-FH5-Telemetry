import React,{useState} from 'react';
import {api} from '../../../services/api';
import {TUNE_DEFAULT_KEY_MAP} from '../../../utils/gameTuneParameters';
import {PARAM_NAMES_ZH} from './tuneConstants';

export function GameChecklist({vehicleId,parts,capabilities,onSaved}) {
  const [sheet,setSheet]=useState(null),[preview,setPreview]=useState(null),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
  const [pendingOnly,setPendingOnly]=useState(false);
  async function action(fn){setBusy(true);setMsg('');try{await fn()}catch(e){setMsg(e.message)}finally{setBusy(false)}}
  function change(next){setSheet(next);setPreview(null)}
  function label(row){const field=TUNE_DEFAULT_KEY_MAP[row.parameter]?.[1];return row.label || PARAM_NAMES_ZH[field] || (field?.startsWith('gear')?field.slice(4)+' 档齿比':field) || row.parameter}
  const filled=row=>['min','max','step'].every(k=>row[k]!=='' && row[k]!=null);
  return <details><summary>逐项核对游戏菜单</summary><p>按游戏中的单位填写，可只保存本次核对的项目。</p>
    <button type="button" disabled={busy} onClick={()=>action(async()=>change(await api.vehicles.verificationTemplate(vehicleId,{parts:JSON.stringify(parts || {}),capabilities:JSON.stringify(capabilities || null)})))}>读取当前构型清单</button>
    {sheet && <fieldset disabled={busy} style={{minWidth:0}}><legend>{sheet.vehicleName}</legend>
    <label>实测整车 PI <input type="number" value={sheet.actualPi} onChange={e=>change({...sheet,actualPi:e.target.value})}/></label>
    <p>{sheet.ranges.filter(filled).length} / {sheet.ranges.length} 项已填　<label><input type="checkbox" checked={pendingOnly} onChange={e=>setPendingOnly(e.target.checked)}/>只看未填</label></p>
    {sheet.ranges.map((row,i)=>(!pendingOnly || !filled(row)) && <details key={row.parameter}><summary>{label(row)} {row.unit}</summary>{['min','max','step'].map((k,j)=><label key={k} style={{display:'block'}}>{['最小值','最大值','步进'][j]} <input type="number" step="any" value={row[k]} onChange={e=>change({...sheet,ranges:sheet.ranges.map((r,n)=>n===i?{...r,[k]:e.target.value}:r)})}/></label>)}</details>)}
    <button type="button" onClick={()=>action(async()=>setPreview(await api.vehicles.importVerificationTemplate(vehicleId,{...sheet,preview:true})))}>核对差异</button>
    {preview && <div><p>将更新 {preview.changes.length} 项范围　实测 PI {preview.actualPi ?? '留空'}</p>{preview.changes.map(r=><p key={r.parameter}>{label(r)}：{r.previous && [r.previous.min,r.previous.max,r.previous.step].join(' / ')+' → '}{[r.min,r.max,r.step].join(' / ')}</p>)}<button type="button" onClick={()=>action(async()=>{await api.vehicles.importVerificationTemplate(vehicleId,{...sheet,accepted:preview});setPreview(null);await onSaved();setMsg('游戏核对已保存')})}>确认保存核对结果</button></div>}
    </fieldset>}{msg && <p role="status">{msg}</p>}</details>;
}
