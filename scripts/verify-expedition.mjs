import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const context={hasConqueredAllEnemies:state=>state.originalRegionsComplete===true,
    nationalBattleCost:(state,value)=>value,applyChallengeEnergyCost:value=>value,armyBasePowerMultiplier:()=>1,
    challengePlayerPowerMultiplier:()=>1,challengeEnemyPowerMultiplier:()=>1,emperorPolicyBonus:()=>0,
    battlePlayerSpecialPowerBonus:()=>0,battleEnemyPowerReduction:()=>0,battleLossMultiplier:()=>1,
    battleOutcome:(rate,random)=>random()<rate/100?{key:'win',label:'勝利',kind:'win',casualty:.1}:{key:'defeat',label:'戰敗',kind:'loss',casualty:.4},
    nationalWarMorale:(state,value)=>value};
vm.createContext(context);
vm.runInContext(`${read('ClientExpedition.html')}\nglobalThis.expeditionTest={createExpeditionState,normalizeExpeditionState,expeditionHasUnsupportedVersion,expeditionPrepareDeployment,expeditionRememberSuccessfulDeployment,expeditionAStage,expeditionAQuote,expeditionASettle,expeditionSubjectTribute,EXPEDITION_MODE_READY,EXPEDITION_COUNTRIES};`,context);
const x=context.expeditionTest;
const oldSave={treasury:7654,army:20,stability:83,population:4321,originalRegionsComplete:false,dynastyYear:11};
const migrated=x.normalizeExpeditionState(oldSave);
assert(migrated.expedition.dataVersion===1&&!migrated.expedition.unlocked,'unfinished old save must stay locked');
assert(['treasury','army','stability','population'].every(key=>migrated[key]===oldSave[key]),'migration changed original resources');
assert(JSON.stringify(x.normalizeExpeditionState(migrated))===JSON.stringify(migrated),'migration must be idempotent');
assert(x.normalizeExpeditionState({...oldSave,gameWon:true}).expedition.unlocked,'old unified save must unlock');
const achieved=x.normalizeExpeditionState({...oldSave,originalRegionsComplete:true});
assert(achieved.expedition.unlocked&&achieved.expedition.unlockedYear===11,'conquest must unlock in the current dynasty year');
assert(x.normalizeExpeditionState({...achieved,originalRegionsComplete:false}).expedition.unlocked,'unlock must persist after territory loss');
const future={...oldSave,expedition:{dataVersion:2,unknownField:'keep'}};
assert(x.expeditionHasUnsupportedVersion(future),'future version must be detected');
assert(x.normalizeExpeditionState(future)===future,'future version must remain untouched');
assert(x.expeditionHasUnsupportedVersion({...future,expedition:{dataVersion:'invalid'}}),'malformed version must not be rewritten');
assert(x.EXPEDITION_MODE_READY.A&&!x.EXPEDITION_MODE_READY.B&&!x.EXPEDITION_MODE_READY.C,'only the completed conquest mode may open');
assert(x.EXPEDITION_COUNTRIES.reduce((sum,country)=>sum+country.stageCount,0)===18,'first conquest set must have 18 stages');
const ministers=[{id:1,name:'在朝主將'},{id:2,name:'失效副將',alive:false},{id:3,name:'地方軍師'},{id:4,name:'防守軍師'}];
const remembered=x.expeditionRememberSuccessfulDeployment({...migrated,ministers,provinces:[{officials:[3,null]}],pendingBattleLines:[{strategistId:4}]},'A',
    {troops:40,commanderId:1,viceId:2,strategistId:3});
const prepared=x.expeditionPrepareDeployment(remembered,'A');
assert(prepared.deployment.troops===20&&prepared.deployment.commanderId===1,'troops must clamp without losing valid commander');
assert(prepared.deployment.viceId===null&&prepared.deployment.strategistId===null,'dead and locally assigned ministers must be cleared');
assert(prepared.notices.length===3,'each automatic correction must be explained');
assert(remembered.expedition.lastDeployment.A.troops===40,'deployment preparation must not modify remembered slot');
assert(remembered.expedition.lastDeployment.B.troops===0,'mode deployments must be separate');
const b=x.expeditionRememberSuccessfulDeployment(remembered,'B',{troops:7,commanderId:4});
assert(b.expedition.lastDeployment.A.troops===40&&b.expedition.lastDeployment.B.troops===7,'saving B must not overwrite A');
const occupied=x.expeditionPrepareDeployment({...b,expedition:{...b.expedition,lastDeployment:{...b.expedition.lastDeployment,B:{troops:7,commanderId:4,viceId:null,strategistId:null}}}},'B');
assert(occupied.deployment.commanderId===null,'minister assigned to defense must not be reused');
assert(x.expeditionAStage('dai_viet',0).basePower===1440&&x.expeditionAStage('dai_viet',3).basePower===2880,'fixed P0 and stage scaling must not depend on player resources');
assert(x.expeditionAStage('timurid',5).basePower===3744&&x.expeditionAStage('mongol',7).basePower===4608,'country and final-stage multipliers must match');
let conquest=x.normalizeExpeditionState({...oldSave,gameWon:true,army:10000,treasury:100000,energy:100,dynastyYear:22,enemyDiplomacy:{}});
const deployed={troops:5000,commanderId:null,viceId:null,strategistId:null};
const quote=x.expeditionAQuote(conquest,'dai_viet',deployed);
assert(quote.cost===800&&quote.energy===20&&quote.deployment.troops===5000&&quote.winRate>0,'A quote must use actual troops and configured cost');
assert(!x.expeditionAQuote({...conquest,pendingBattleLines:[{id:'pending'}]},'dai_viet',deployed).canFight,'mandatory defense must block expedition attack');
assert(x.expeditionAQuote(conquest,'timurid',deployed).cost===960,'Timurid military cost must rise 20 percent');
assert(Math.abs(x.expeditionAQuote(conquest,'mongol',deployed).enemyPower-1440*1.6*1.1)<.001,'Mongol national trait must affect enemy power');
const defeated=x.expeditionASettle(conquest,'dai_viet',deployed,'battle-loss',[1,1]);
assert(defeated.result?.outcome.kind==='loss'&&defeated.state.expedition.A.countries.dai_viet.cleared===0&&defeated.state.stability===80,'defeat must preserve stage and deduct 3 morale');
const first=x.expeditionASettle(conquest,'dai_viet',deployed,'battle-one',[0,0]);
assert(first.result?.won&&first.state.expedition.A.countries.dai_viet.cleared===1&&first.state.treasury===99500,'victory must deduct cost once and award silver');
assert(first.state.army===9500&&first.state.expedition.warMerit.A===100,'only deployed casualties may be deducted');
assert(first.state.expedition.A.battleLog[0].id==='battle-one','battle history must retain settlement identity');
const repeated=x.expeditionASettle(first.state,'dai_viet',deployed,'battle-one',[0,0]);
assert(repeated.result===null&&repeated.state.treasury===first.state.treasury&&repeated.state.army===first.state.army,'duplicate battle id must not settle twice');
let next=first.state;
for(let index=1;index<4;index++)next=x.expeditionASettle(next,'dai_viet',deployed,`battle-${index}`,[0,0]).state;
assert(next.expedition.A.countries.dai_viet.completionClaimed&&next.enemyDiplomacy.dai_viet.relation===50,'final victory must create a subject with relation 50');
assert(x.expeditionSubjectTribute(next,22).total===0,'conquest year must not pay tribute');
assert(x.expeditionSubjectTribute(next,23).total===200,'next year tribute must use relation 50');
assert(x.expeditionSubjectTribute({...next,enemyDiplomacy:{dai_viet:{relation:19}}},23).total===0,'relation below 20 stops tribute');
assert(x.expeditionSubjectTribute({...next,enemyDiplomacy:{dai_viet:{relation:50,lastTributeYear:23}}},23).total===0,'paid year cannot pay again');
assert(read('AppState.html').includes('lastTributeYear:nextState.dynastyYear'),'annual settlement must mark subject payment year');
assert(read('AppRoyal.html').includes('域外藩屬國')&&read('ClientCourt.html').includes('const subjects='),'subjects must use existing diplomacy and court screens');
assert(read('Index.html').includes("include('ClientExpedition')")&&read('Index.html').includes("include('AppExpedition')"),'expedition fragments must be included');
assert(read('ClientRules.html').includes('expeditionHasUnsupportedVersion(raw.gameState)'),'unknown save versions must be rejected before cleaning');
assert(read('ClientShell.html').includes('return normalizeExpeditionState('),'local and cloud saves must normalize expedition');
assert(read('ClientShell.html').includes('const writeLocalGameSave=')&&read('AppState.html').includes('writeLocalGameSave(JSON.stringify(payload))'),'local writes must guard unknown future versions');
assert(!read('AppState.html').includes('localStorage.setItem(QING_SAVE_KEY'),'game code must not bypass protected local writes');
console.log('Expedition phase 1 migration, deployment, lock, and integration verified.');
