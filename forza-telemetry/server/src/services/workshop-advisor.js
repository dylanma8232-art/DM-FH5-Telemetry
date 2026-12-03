import {TUNE_FIELD_PATHS,validateTunePayload} from './upgrade-catalog.js';
import {callChatCompletion,getAiConfig} from './ai-client.js';
import {createHash} from 'node:crypto';

export const advisorVersion = 'workshop-2';
export function gameUnit(id) {
  if (id.startsWith('tire_pressure')) return 'bar';
  if (/camber|toe|caster/.test(id)) return '°';
  if (id.startsWith('spring_')) return 'kgf/mm';
  if (id.startsWith('ride_height')) return 'cm';
  if (id.startsWith('downforce')) return 'kgf';
  if (/^(brake_|diff_)/.test(id)) return '%';
  return '';
}
export function editableFields(profile,tune) {
  const {resolved} = validateTunePayload(profile,tune);
  return resolved.tuneParameters.flatMap(({id,range,rangeConfidence})=>{
    const path=TUNE_FIELD_PATHS[id];
    const value=path && tune[path[0]]?.[path[1]];
    if(!path || !range || !(range.step>0) || rangeConfidence==='vehicle_specific_unknown' || value==null || value==='' || !Number.isFinite(Number(value))) return [];
    return [{id,path,current:Number(value),range,unit:gameUnit(id),rangeConfidence}];
  });
}
export function checkedAdvice(reply,fields) {
  if(typeof reply?.summary!=='string' || !Array.isArray(reply.changes)) throw new Error('模型回复缺少摘要或调整清单');
  const changes=[], rejected=[], used=new Set();
  for(const suggestion of reply.changes.slice(0,50)) {
    const field=fields.find(f=>f.id===suggestion?.id);
    const target=suggestion?.target;
    if(!field || used.has(field.id) || !Number.isFinite(target) || suggestion.unit!==field.unit || typeof suggestion.evidence!=='string' || !suggestion.evidence.trim()) {rejected.push('字段、单位或依据无效');continue;}
    const {min,max,step}=field.range;
    const ticks=(target-min)/step;
    if(target<min || target>max || Math.abs(ticks-Math.round(ticks))>1e-6){rejected.push(field.id+' 超出范围或不符合步进');continue;}
    if(target===field.current)continue;
    used.add(field.id);
    changes.push({...field,target,delta:Number((target-field.current).toFixed(8)),evidence:suggestion.evidence.slice(0,500),risk:String(suggestion.risk || '').slice(0,300)});
  }
  return {diagnosis:reply.summary.slice(0,5000),changes,rejected};
}
const cache=new Map(), pending=new Map(), starts=[];
export async function workshopCompletion(options) {
  const config=getAiConfig();
  const key=createHash('sha256').update(JSON.stringify([advisorVersion,config,options])).digest('hex');
  const hit=cache.get(key);
  if(hit && Date.now()-hit.time<300000)return {...hit.value,cached:true};
  if(pending.has(key))return pending.get(key);
  if(pending.size>=2)throw Object.assign(new Error('有两项分析正在进行，请稍后重试'),{status:429});
  const now=Date.now();
  while(starts.length && now-starts[0]>=60000)starts.shift();
  if(starts.length>=8)throw Object.assign(new Error('一分钟内已发送 8 次模型请求，请稍后重试'),{status:429});
  starts.push(now);
  const task=callChatCompletion({...options,config,timeoutMs:45000}).then(({content,model,raw})=>{
    const value={content,model,promptVersion:advisorVersion,tokens:raw?.usage?.total_tokens ?? null,cached:false};
    if(cache.size>=32)cache.delete(cache.keys().next().value);
    cache.set(key,{time:Date.now(),value});return value;
  }).finally(()=>pending.delete(key));
  pending.set(key,task);return task;
}
