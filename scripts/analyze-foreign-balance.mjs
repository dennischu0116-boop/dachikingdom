import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const context={Math,Number,Object,Array,Set,Map,
  hasConqueredAllEnemies:()=>true,nationalBattleCost:(_state,cost)=>cost,
  applyChallengeEnergyCost:value=>value,armyBasePowerMultiplier:state=>state.tech?1.5:1,
  armyDefensePowerMultiplier:state=>state.tech?1.725:1,
  challengePlayerPowerMultiplier:()=>1,challengeEnemyPowerMultiplier:()=>1,
  emperorPolicyBonus:()=>0,battlePlayerSpecialPowerBonus:()=>0,battleEnemyPowerReduction:()=>0,
  battleLossMultiplier:()=>1,battleOutcome:()=>({kind:'win',casualty:.05}),nationalWarMorale:(_state,value)=>value};
vm.createContext(context);
vm.runInContext(`${read('ClientForeignNations.html')}\n${read('ClientExpedition.html')}\n`+
  `globalThis.balance={EXPEDITION_COUNTRIES,EXPEDITION_BALANCE,expeditionAStage,warBattlePreview,warRecommendedTroops,
    expeditionNationalPower,expeditionBBasePower,expeditionBStageType};`,context);
const x=context.balance;
const stages=x.EXPEDITION_COUNTRIES.flatMap(country=>Array.from({length:country.stageCount},(_,index)=>({country,...x.expeditionAStage(country.id,index)})));
const rewardSilver=stages.reduce((sum,stage)=>sum+x.EXPEDITION_BALANCE.A[stage.kind].rewardSilver,0)+
  x.EXPEDITION_COUNTRIES.reduce((sum,country)=>sum+country.completionSilver,0);
const merit=stages.reduce((sum,stage)=>sum+x.EXPEDITION_BALANCE.A[stage.kind].merit,0)+
  x.EXPEDITION_COUNTRIES.reduce((sum,country)=>sum+country.completionMerit,0);
const energy=stages.reduce((sum,stage)=>sum+x.EXPEDITION_BALANCE.A[stage.kind].energy,0);
const fixedTotal=stages.reduce((sum,stage)=>sum+x.EXPEDITION_BALANCE.A[stage.kind].silver,0);
const candidates=[];
for(const scenario of [{name:'普通武將・無科技',military:90,tech:false},
    {name:'優秀武將・無科技',military:200,tech:false},
    {name:'優秀武將・西洋操典',military:200,tech:true}]){
  const state={tech:scenario.tech};
  const deployed=stages.map(stage=>{
    const enemyBase=stage.basePower*(stage.country.traitKind==='enemyPower'?1+stage.country.traitRate:1)*
      (stage.isBoss&&stage.country.bossKind==='enemyPower'?1+stage.country.bossRate:1);
    const ourMultiplier=(stage.country.traitKind==='attackPower'?1+stage.country.traitRate:1)*
      (stage.isBoss&&stage.country.bossKind==='attackPower'?1+stage.country.bossRate:1);
    return x.warRecommendedTroops(100000,troops=>x.warBattlePreview(state,{troops,enemyBasePower:enemyBase,
      enemyTroops:enemyBase,commander:{military:scenario.military},ourPowerMultiplier:ourMultiplier}),95).troops;
  });
  for(const fixedRate of [.5,.75,1])for(const unitCost of [.05,.10,.15,.20,.30]){
    const cost=stages.reduce((sum,stage,index)=>{
      const trait=stage.country.traitKind==='silver'?stage.country.traitRate:0;
      return sum+Math.ceil((Math.ceil(x.EXPEDITION_BALANCE.A[stage.kind].silver*fixedRate)+
        Math.ceil(deployed[index]*unitCost))*(1+trait));
    },0);
    candidates.push({scenario:scenario.name,fixedRate,unitCost,cost,net:rewardSilver-cost,
      troops:deployed.reduce((sum,value)=>sum+value,0),estimatedCasualties:deployed.reduce((sum,value)=>sum+Math.floor(value*.05),0)});
  }
}
const tribute=[2500,6900,20000,50000].map(income=>({income,power:x.expeditionNationalPower(income),
  atRelation50:Math.floor(x.EXPEDITION_COUNTRIES.reduce((sum,country)=>sum+
    Math.floor(country.tributeBase*x.expeditionNationalPower(income)*.5),0)),
  atRelation80:Math.floor(x.EXPEDITION_COUNTRIES.reduce((sum,country)=>sum+
    Math.floor(country.tributeBase*x.expeditionNationalPower(income)*.8),0))}));
const endless=[50,100,250,500,1000].flatMap(stage=>[.5,.8,1].map(alpha=>({stage,alpha,
  reward:Math.floor(x.EXPEDITION_BALANCE.B[x.expeditionBStageType(stage)].rewardSilver*
    Math.pow(x.expeditionBBasePower(stage)/1440,alpha))})));
console.log(JSON.stringify({rewardSilver,merit,energy,fixedTotal,candidates,tribute,endless},null,2));
