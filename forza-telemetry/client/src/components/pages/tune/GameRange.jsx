import React, {useState} from 'react';

export function GameRange({label, unit, confidence, min, max, step, onSave}) {
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  if (!onSave) return null;
  const pending = confidence === 'vehicle_specific_unknown';
  const confirmed = confidence === 'player_confirmed';
  return <details style={{margin:'4px 0',fontSize:12}}><summary>{pending ? '录入游戏范围后生成建议' : (confirmed ? '已核实范围' : '目录参考范围')+' '+min+' 至 '+max+' '+unit+' · 步进 '+step}</summary>
    <form key={[min,max,step,confidence].join('/')} onSubmit={async e=>{
      e.preventDefault();const form=e.currentTarget, data=new FormData(form);
      setBusy(true);setError('');
      try {await onSave(Object.fromEntries(['min','max','step'].map(k=>[k,Number(data.get(k))])));form.closest('details').open=false;}
      catch(err){setError(err.message)} finally{setBusy(false)}
    }}>
      <p>按游戏当前配件填写{label}的范围{unit ? '（'+unit+'）' : ''}。</p>
      {Object.entries({min:'最小值',max:'最大值',step:'步进'}).map(([k,name])=><label key={k} style={{display:'inline-grid',marginRight:6}}>{name}<input required type="number" step="any" name={k} style={{width:'7em'}} defaultValue={confirmed ? {min,max,step}[k] : ''}/></label>)}
      <button type="submit" disabled={busy}>保存游戏范围</button>{error && <p role="alert">{error}</p>}
    </form></details>;
}
