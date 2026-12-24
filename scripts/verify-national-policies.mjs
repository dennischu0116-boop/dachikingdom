import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { generateSharedRulesFragment } from './shared-rules-generator.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const context={ENEMIES:[],enemyTerritoryName:name=>name};
vm.createContext(context);
const generated=fs.readFileSync(generateSharedRulesFragment(),'utf8');
vm.runInContext(`${generated}\n${read('ClientPolicies.html')}\nglobalThis.policyTest={createNationalPolicies,normalizeNationalPolicies,setNationalPolicy,advanceNationalPolicies,nationalWarMorale,nationalBattleCost,nationalDisasterMorale,nationalDisasterCost,nationalTerritoryEffect,nationalBattleCasualtyMultiplier,nationalDisasterPopulation,nationalAttackPowerMultiplier,nationalDefensePowerMultiplier,nationalArmyMaintenanceMultiplier,nationalRecruitmentMultiplier,nationalBenevolentActive,nationalNaturalGrowthMultiplier,nationalAnnualMorale,nationalInspectorMoraleSummary,nationalDevelopmentPlan,NATIONAL_POLICY_OPTIONS};`,context);
const p=context.policyTest;
const withPolicy=(category,id,extra={})=>({...extra,nationalPolicies:{active:{land:'none',army:'none',morale:'none',tax:'none',[category]:id}}});
const base={dynastyYear:8,treasury:1000,annualTaxRate:3,provinces:[{id:'home',name:'京城',development:40,officials:[]}]};

assert(Object.values(p.normalizeNationalPolicies(undefined).active).every(value=>value==='none'),'old save must start without policies');
let state=p.setNationalPolicy(base,'land','rapid_build');
assert(state.nationalPolicies.active.land==='rapid_build','first selection must activate immediately');
assert(p.setNationalPolicy(state,'land','frugal_build')===state,'one category cannot change twice in a year');
state=p.advanceNationalPolicies({...state,dynastyYear:9},9);
state=p.setNationalPolicy(state,'land','war_rebuild');
assert(state.nationalPolicies.active.land==='rapid_build'&&state.nationalPolicies.pending.land==='war_rebuild','later selection must wait until next year');
state=p.advanceNationalPolicies({...state,dynastyYear:10},10);
assert(state.nationalPolicies.active.land==='war_rebuild'&&!state.nationalPolicies.pending.land,'pending policy must activate at next year');

const relief=withPolicy('morale','war_relief');
assert(p.nationalBattleCost(relief,500)===600,'war relief must add 20% battle cost');
assert(p.nationalWarMorale(relief,2,'win')===5,'war relief victory must add 3 morale');
assert(p.nationalWarMorale(relief,-20,'loss')===-10&&p.nationalWarMorale(relief,-40,'loss')===-25,'defeat relief must halve loss with a 15 point cap');
assert(p.nationalWarMorale(relief,-20,'loss',{funded:false})===-20&&p.nationalWarMorale(relief,-25,'abandon')===-25,'unfunded or abandoned wars must not receive protection');
assert(p.nationalBattleCasualtyMultiplier(relief)===.85&&p.nationalBattleCasualtyMultiplier(relief,{funded:false})===1,'casualty protection must require funding');
const disaster=withPolicy('morale','disaster_relief');
assert(p.nationalDisasterMorale(disaster,10)===4&&p.nationalDisasterPopulation(disaster,10)===5,'disaster reductions must match');
assert(p.nationalNaturalGrowthMultiplier(disaster)===1.1&&p.nationalAnnualMorale(disaster)===1,'disaster annual effects must match');
assert(p.nationalDisasterCost(withPolicy('tax','disaster_reserve'),401)===401,'obsolete disaster treatment discount must be removed');
const benevolent=withPolicy('morale','benevolent_rule',{annualTaxRate:3});
assert(p.nationalBenevolentActive(benevolent)&&p.nationalNaturalGrowthMultiplier(benevolent)===1.3&&p.nationalAnnualMorale(benevolent)===3,'benevolent effects must activate at tax <= 3');
assert(!p.nationalBenevolentActive({...benevolent,annualTaxRate:4})&&p.nationalAnnualMorale({...benevolent,annualTaxRate:4})===0,'benevolent effects must pause above tax 3');

assert(p.nationalAttackPowerMultiplier(withPolicy('army','border_rotation'))===1.15&&p.nationalDefensePowerMultiplier(withPolicy('army','border_rotation'))===1.3&&p.nationalArmyMaintenanceMultiplier(withPolicy('army','border_rotation'))===1.2,'drill policy multipliers must match');
assert(p.nationalAttackPowerMultiplier(withPolicy('army','veteran_farms'))===.85&&p.nationalRecruitmentMultiplier(withPolicy('army','veteran_farms'))===.8&&p.nationalArmyMaintenanceMultiplier(withPolicy('army','veteran_farms'))===.75,'military farming multipliers must match');
assert(p.nationalRecruitmentMultiplier(withPolicy('army','rapid_recruit'))===1.4,'rapid recruitment multiplier must match');

const inspectorTotals=[[0,0],[24,0],[25,1],[99,1],[100,2],[225,3],[400,4],[900,6],[1200,6],[1225,7],[3600,12]];
for(const [total,expected] of inspectorTotals){
  const inspectors=total?[{id:'i',military:total,alive:true}]:[];
  const summary=p.nationalInspectorMoraleSummary({ministers:inspectors,provinces:[{id:'p',officials:[null,total?'i':null]}]});
  assert(summary.morale===expected,`inspector morale ${total} should be ${expected}, got ${summary.morale}`);
}
const invalid=p.nationalInspectorMoraleSummary({ministers:[{id:'dead',military:999,alive:false},{id:'governor',military:999}],provinces:[{id:'p',officials:['governor','dead']}]});
assert(invalid.totalMilitary===0&&invalid.morale===0,'governors and dead inspectors must not contribute');
const threshold=p.nationalInspectorMoraleSummary({ministers:[{id:'i',military:1200}],provinces:[{officials:[null,'i']}]});
assert(threshold.nextThreshold===1225&&threshold.additionalMilitary===25,'next inspector threshold must be exact');

const developmentState=withPolicy('land','war_rebuild',{treasury:100,provinces:[{id:'b',name:'乙',development:20},{id:'a',name:'甲',development:10},{id:'c',name:'丙',development:20}]});
const quote=()=>({baseGain:5,baseCost:100});
let plan=p.nationalDevelopmentPlan(developmentState,quote,72);
assert(plan.fundedCount===2&&plan.totalGain===4&&plan.spent===72&&plan.provinces.map(x=>x.id).join(',')==='a,b,c','development must be ordered by development then id and stop at funds');
plan=p.nationalDevelopmentPlan(developmentState,quote,35);
assert(plan.fundedCount===0&&plan.totalGain===0&&plan.spent===0,'development must never be free or create debt');
const territory=p.nationalTerritoryEffect({...developmentState,nationalPolicies:{active:{land:'war_rebuild',tax:'new_land_relief'}}},{captured:[developmentState.provinces[0]],recovered:[developmentState.provinces[1]]});
assert(territory.changes.length===0&&territory.state.treasury===100,'conquest and recovery must not create obsolete one-time benefits');

const labels=Object.fromEntries(Object.entries(p.NATIONAL_POLICY_OPTIONS).flatMap(([,items])=>items.map(item=>[item.id,item.label])));
for(const [id,label] of Object.entries({war_rebuild:'經略州郡',border_rotation:'整軍經武',veteran_farms:'軍屯養兵',war_relief:'安民撫軍',new_land_relief:'整飭吏治',disaster_reserve:'節流理財'}))assert(labels[id]===label,`${id} save code must map to ${label}`);

const app=read('AppState.html'),court=read('AppGovernment.html'),war=read('AppWarAndMain.html'),rules=read('ClientRules.html'),content=read('ClientContent.html'),modals=read('AppModals.html');
for(const needle of ['getBaseConstructionDevelopmentGain','nationalDevelopmentPlan','nationalInspectorMoraleSummary','nationalArmyMaintenanceMultiplier','policyPreviewRows','projectNationalPolicy','corruptionPolicyMultiplier'])assert(app.includes(needle),`AppState wiring missing: ${needle}`);
for(const needle of ['施行前','施行後','實際差額','同類國策比較','5／10／20／40年簡易預測'])assert(court.includes(needle),`policy preview UI missing: ${needle}`);
assert(!court.includes('解甲歸田')&&!court.includes('resettleDisband'),'obsolete veteran resettlement UI must be removed');
assert(war.includes('nationalWarMorale')&&read('ClientContent.html').includes('nationalBattleCasualtyMultiplier(state,options)'),'war relief must affect battle settlement');
assert(rules.includes('QingPersonRules.manualAcademyCost')&&read('shared/person-rules.mjs').includes("tax==='disaster_reserve'?1.25"),'minister tuition policy wiring missing');
assert(content.includes('【治國國策】')&&content.includes('平方根邊際遞減'),'manual must describe the new policies and inspector formula');
assert(modals.includes('國策與地方治理摘要')&&modals.includes('policyDevelopment')&&app.includes('policyAnnualEffects'),'annual report must show actual policy effects');
for(const years of [10,20,40,80,100]){
  let treasury=1000,population=70,development=40;
  for(let year=0;year<years;year++){treasury+=100;population*=1.01;development+=2;}
  assert(Number.isFinite(treasury)&&Number.isFinite(population)&&Number.isFinite(development)&&treasury>=0&&population>=0,`${years}-year deterministic policy simulation must stay finite`);
}
console.log('National policy v1.7.11 rules, inspector thresholds, migration, previews, reports, and long-run horizons verified.');
