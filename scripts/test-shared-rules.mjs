import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {generateSharedRulesFragment} from './shared-rules-generator.mjs';
import {calculateInitialAnnualCore,createInitialDynastyCore} from '../shared/dynasty-rules.mjs';
import {reduceTrustedGameEvent} from '../workers/src/trusted-events.ts';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const generatedPath=generateSharedRulesFragment();
const context=vm.createContext({globalThis:{}});
vm.runInContext(fs.readFileSync(generatedPath,'utf8'),context);
const browserRules=context.globalThis.QingDynastyRules;
assert.ok(browserRules,'GAS/Pages generated rule fragment must expose QingDynastyRules');

const challengeConfig={recruitment:1,income:2,playerPower:0,enemyPower:1,energyCost:0,corruptionFloor:1,stabilityDrain:2};
const modes=[{mode:'standard',challengeConfig:{}},{mode:'challenge',challengeConfig}];
const project=(state,calculator,years)=>{
  let current=JSON.parse(JSON.stringify(state));
  for(let index=0;index<years;index+=1){
    const annual=calculator(current);
    current={...current,year:Number(current.year)+1,dynastyYear:Number(current.dynastyYear)+1,age:Number(current.age)+1,
      treasury:annual.resources.treasury,population:annual.resources.population,stability:annual.resources.stability,
      health:annual.resources.health,statsHistory:{...current.statsHistory,
        maxTreasury:Math.max(Number(current.statsHistory.maxTreasury)||0,annual.resources.treasury)}};
  }
  return current;
};

// Phase 3A 前端舊公式的凍結參考：僅涵蓋無政策、無科技、無年度事件的正式初始 fixture。
const legacyInitialYear=state=>{
  const stability=Math.min(100,Math.max(0,Number(state.stability)||0));
  const basePopulationTax=Math.floor(state.population*.10*(stability/100));
  const civil=(state.provinces||[]).reduce((sum,p)=>sum+(Number(p.development)||0),0);
  const province=Math.floor(Math.floor(basePopulationTax*(civil/100)*.8));
  const rawIncome=600+basePopulationTax+province;
  const reduction=state.gameMode==='challenge'?[0,10,20,30][state.challengeConfig.income||0]:0;
  const income=Math.floor(rawIncome*(1-reduction/100));
  const army=(Number(state.army)||0)*4,palace=150+state.consorts.length*30+state.childrenList.length*20;
  const salary=state.ministers.length*20,corruption=Math.floor(income*Number(state.corruptionRate));
  const treasury=state.treasury+income-army-palace-salary-corruption;
  const taxPolicies={1:[4,1],2:[2,.5],3:[0,0],4:[-2,-.5],5:[-5,-1],6:[-9,-2],7:[-14,-3],8:[-20,-5],9:[-27,-8],10:[-35,-12]};
  const [taxStability,taxPopulation]=taxPolicies[state.annualTaxRate];
  const drain=state.gameMode==='challenge'?[0,2,4,6][state.challengeConfig.stabilityDrain||0]:0;
  const debt=treasury<0?5+Math.floor(Math.abs(treasury)/500):0;
  return {income:{total:income},expenses:{total:army+palace+salary+corruption},resources:{treasury,
    stability:state.stability-debt+taxStability-drain,population:Math.round(state.population*(1+(2+taxPopulation)/100)*10)/10,
    health:Math.max(0,state.health-(state.age>50?3:1)-(state.energy<10?5:0))}};
};

for(const fixture of modes){
  const input={...fixture,eraName:'天命',playerName:'玄燁'};
  const shared=createInitialDynastyCore(input);
  const browser=browserRules.createInitialDynastyCore(input);
  assert.deepEqual(JSON.parse(JSON.stringify(browser)),shared,`${fixture.mode} initial state differs in generated GAS/Pages fragment`);
  assert.equal(shared.ministers.length,11); assert.equal(shared.provinces.length,2); assert.equal(shared.consorts.length,3);
  const legacy=legacyInitialYear(shared),annual=calculateInitialAnnualCore(shared),browserAnnual=browserRules.calculateInitialAnnualCore(browser);
  for(const key of ['treasury','stability','population','health'])assert.equal(annual.resources[key],legacy.resources[key],
    `${fixture.mode} shared annual core ${key} differs from frozen v1.7.8 formula`);
  assert.equal(annual.income.total,legacy.income.total); assert.equal(annual.expenses.total,legacy.expenses.total);
  assert.deepEqual(JSON.parse(JSON.stringify(browserAnnual)),annual,`${fixture.mode} browser annual core differs`);
  for(const years of [1,10,50,100])assert.deepEqual(project(browser,browserRules.calculateInitialAnnualCore,years),
    project(shared,calculateInitialAnnualCore,years),`${fixture.mode} ${years}-year deterministic projection differs`);
}

const standard=createInitialDynastyCore({mode:'standard',eraName:'天命',playerName:'玄燁'});
const workerState={schemaVersion:2,rulesVersion:'dynasty-v1',rulesEngineVersion:'dynasty-core-v1',mode:'standard',
  challengeConfig:standard.challengeConfig,challengePoints:0,core:standard,annualCoreSettlements:0,
  verification:{fullyVerified:false,unsupportedDependencies:['annual-events']},lastSequence:0};
const worker=reduceTrustedGameEvent(workerState,{eventId:'event-annual-0001',sequence:1,rulesVersion:'dynasty-v1',
  type:'ANNUAL_CORE_SETTLEMENT',input:{expectedDynastyYear:2},idempotencyKey:'operation-annual-0001'});
const expected=project(standard,calculateInitialAnnualCore,1);
for(const key of ['year','dynastyYear','age','treasury','population','stability','health'])assert.equal(worker.core[key],expected[key]);
assert.equal(worker.verification.fullyVerified,false);
assert.throws(()=>reduceTrustedGameEvent(worker,{eventId:'event-annual-0002',sequence:2,rulesVersion:'dynasty-v1',
  type:'ANNUAL_CORE_SETTLEMENT',input:{expectedDynastyYear:3},idempotencyKey:'operation-annual-0002'}),
  error=>error?.code==='ANNUAL_DEPENDENCIES_UNVERIFIED');

const insolvent={...standard,treasury:0,army:10_000,energy:0};
const boundary=calculateInitialAnnualCore(insolvent);
assert.ok(boundary.resources.treasury<0); assert.ok(boundary.resources.stability<standard.stability);
assert.equal(boundary.resources.health,94);
console.log('Shared rules differential passed: v1.7.8 frozen fixture, generated GAS/Pages, SPA source and Workers annual reducer agree.');
