import {tuneVersion} from './workshop-history.js';
import {TUNE_FIELD_PATHS} from './upgrade-catalog.js';
import {equipmentKey} from './workshop-build.js';
const median = values => {
  const sorted=[...values].sort((a,b)=>a-b);
  return (sorted[Math.floor((sorted.length-1)/2)]+sorted[Math.floor(sorted.length/2)])/2;
};
// Compare consecutive blocks within one track revision and hardware configuration.
export function trialOutcomes(rows,vehicleId,trackId,targetPi) {
  const series=new Map();
  for(const row of rows) {
    const tune=row.tuneSnapshot, pi=row.vehicle?.performanceIndex, time=row.laps?.best;
    const date=Date.parse(row.savedAt);
    if(!tune?.confirmedAt || String(row.vehicle?.ordinal)!==vehicleId || String(tune.vehicleId ?? tune.carOrdinal)!==vehicleId || row.trackId!==trackId || row.geometryRevision==null || !Number.isInteger(pi) || pi>targetPi || Number(tune.totalPi)!==pi || !(time>0) || !Number.isFinite(date) || Object.keys(row.trainingLabels || {}).length || Object.keys(row.trainingRanges || {}).length)continue;
    const key=JSON.stringify([pi,row.geometryRevision,equipmentKey(tune.parts),tune.driveType,Object.entries(tune.tuningCapabilities || {}).sort()]);
    const group=series.get(key) || [];group.push({time,date,pi,tune,version:tuneVersion(tune),sectors:row.trialSectors,revision:row.geometryRevision});series.set(key,group);
  }
  const outcomes=[];
  for(const group of series.values()) {
    const blocks=[];
    for(const sample of group.sort((a,b)=>a.date-b.date)) {
      if(blocks.at(-1)?.[0].version!==sample.version)blocks.push([]);
      blocks.at(-1).push(sample);
    }
    for(let i=2;i<blocks.length;i++) {
      const [a,b,again]=blocks.slice(i-2,i+1);
      if(a[0].version!==again[0].version || Math.min(a.length,b.length,again.length)<2)continue;
      const changes=Object.entries(TUNE_FIELD_PATHS).filter(([, [k,f]])=>a[0].tune[k]?.[f]!==b[0].tune[k]?.[f]);
      if(changes.length!==1)continue;
      const [parameter,[k,f]]=changes[0];const from=a[0].tune[k]?.[f], to=b[0].tune[k]?.[f];
      if(![from,to].every(Number.isFinite))continue;
      const times=[a,b,again].map(block=>median(block.map(s=>s.time)));
      const threshold=Math.max(.05,Math.abs(times[0]-times[2]));
      const faster=Math.min(times[0],times[2])-times[1]>threshold;
      const slower=times[1]-Math.max(times[0],times[2])>threshold;
      const sectors=[0,1,2].map(j=>[a,b,again].every(block=>block.every(s=>Number.isFinite(s.sectors?.[j]))) ? [a,b,again].map(block=>median(block.map(s=>s.sectors[j]))) : null);
      outcomes.push({parameter,from,to,build:a[0].version,pi:a[0].pi,times,sectors,counts:[a.length,b.length,again.length],revision:a[0].revision,verdict:faster?'复测较快':slower?'复测较慢':'差异未超出波动'});
    }
  }
  return outcomes;
}
