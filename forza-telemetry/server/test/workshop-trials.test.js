import test from 'node:test';
import assert from 'node:assert/strict';
import {trialOutcomes} from '../src/services/workshop-trials.js';
import {checkedAdvice} from '../src/services/workshop-advisor.js';

test('建议按游戏单位、步进和解锁字段逐项检验',()=>{
 const field={id:'tire_pressure_front',current:2,path:['tires','frontPressure'],range:{min:1,max:3,step:.1},unit:'bar'};
 const change={id:field.id,target:2.1,unit:'bar',evidence:'玩家报告出弯推头'};
 const result=checkedAdvice({summary:'试车',changes:[{...change,unit:'PSI'},{...change,target:2.11},{...change,id:'not_unlocked'},change]},[field]);
 assert.equal(result.rejected.length,3);assert.equal(result.changes[0].delta,.1);
});
test('同构型六次复测才比较，版本或事故隔离',()=>{
 const rows=[60,62,57,57,60,62].map((time,i)=>({vehicle:{ordinal:1,performanceIndex:700},trackId:'t',geometryRevision:'g',savedAt:new Date(i*1000).toISOString(),laps:{best:time},trialSectors:[time/3,time/3,time/3],tuneSnapshot:{vehicleId:1,totalPi:700,confirmedAt:'ok',tires:{frontPressure:i===2 || i===3?2:2.1}}}));
 const run=()=>trialOutcomes(rows,'1','t',800);
 assert.equal(run()[0].verdict,'复测较快');assert.deepEqual(run()[0].times,[61,57,61]);rows[2].trainingLabels={0:'事故'};assert.deepEqual(run(),[]);
});
