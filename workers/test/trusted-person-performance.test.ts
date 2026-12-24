import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInitialDynastyCore} from '../../shared/dynasty-rules.mjs';
import {PERSON_RULES_ENGINE_VERSION,ageConsortForNewYear,ageRoyalChild,settleMinisterYear,
  updatePersonHistoryPeaks} from '../../shared/person-rules.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const bytes=(value:unknown)=>Buffer.byteLength(JSON.stringify(value));
const initial=createInitialDynastyCore({mode:'standard',eraName:'天命',playerName:'玄燁'});
Object.assign(initial,{personRulesVersion:PERSON_RULES_ENGINE_VERSION,currentEmperorId:'trusted-emperor-1',
  emperorHistory:[],royalFamily:[],retiredMinisters:[],deceasedConsorts:[]});

const makeChild=(index:number,age=0)=>({id:`child-${index}`,royalId:`royal-${index}`,fatherId:'trusted-emperor-1',
  motherId:`consort-${index%3+1}`,name:`皇嗣${index}`,gender:index%2?'male':'female',age,aptitude:50+index%40,
  civil:10+index%50,military:10+(index*3)%50,educationTalent:index%3===0?'civil':index%3===1?'military':'balanced',
  alive:true,isAdult:age>=16,isAppointed:false});

const project=(years:number)=>{
  let state=structuredClone(initial);
  for(let year=1;year<=years;year++){
    state.ministers=(state.ministers||[]).map((item:any,index:number)=>settleMinisterYear(item,state,index%2,.0));
    state.consorts=(state.consorts||[]).map((item:any,index:number)=>ageConsortForNewYear(item,(year+index)%100/100).consort);
    state.childrenList=(state.childrenList||[]).map(ageRoyalChild);
    if(year%3===0)state.childrenList.push(makeChild(year/3));
    state.year=year+1;state.dynastyYear=year+1;state.age=16+year;
    state.statsHistory=updatePersonHistoryPeaks(state);
  }
  return state;
};

const eventPayload={eventId:'people-annual-event-0001',sequence:1,rulesVersion:'dynasty-v1',
  type:'ANNUAL_PERSON_SETTLEMENT',input:{expectedDynastyYear:2},idempotencyKey:'people-annual-operation-0001'};
const checkpoints=Object.fromEntries([10,50,100].map(years=>{
  const state=project(years);
  return [years,{bytes:bytes(state),ministers:state.ministers.length,consorts:state.consorts.length,
    children:state.childrenList.length,emperorHistory:state.emperorHistory.length}];
}));
const denseChildren=Object.fromEntries([100,500,1000].map(count=>[count,bytes({...initial,childrenList:Array.from({length:count},(_,index)=>makeChild(index))})]));
const result={measuredAt:'local-fixture',personRulesVersion:PERSON_RULES_ENGINE_VERSION,
  initialCanonicalCoreBytes:bytes(initial),annualPersonEventBytes:bytes(eventPayload),checkpoints,denseChildren,
  estimates:{method:'linear JSON payload projection; excludes SQLite pages, indexes, WAL, protocol audit and production telemetry',
    dynastyCounts:Object.fromEntries([100,1000,10000].map(count=>[count,{
      initialMegabytes:Number((bytes(initial)*count/1_000_000).toFixed(3)),
      hundredYearCheckpointMegabytes:Number(((checkpoints[100] as any).bytes*count/1_000_000).toFixed(3)),
      oneAnnualEventMegabytes:Number((bytes(eventPayload)*count/1_000_000).toFixed(3))
    }]))},retention:'No production retention period is selected; use bounded event windows plus trusted checkpoints and audit summaries.'};
assert.ok((checkpoints[100] as any).bytes>(checkpoints[10] as any).bytes);
assert.ok(denseChildren[1000]>denseChildren[100]);
fs.writeFileSync(path.join(root,'workers/trusted-person-cost-results.json'),`${JSON.stringify(result,null,2)}\n`);
console.log(JSON.stringify(result));
