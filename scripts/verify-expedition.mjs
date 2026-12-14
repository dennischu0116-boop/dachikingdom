import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const context={hasConqueredAllEnemies:state=>state.originalRegionsComplete===true,
    nationalBattleCost:(state,value)=>value,applyChallengeEnergyCost:value=>value,armyBasePowerMultiplier:()=>1,
    armyDefensePowerMultiplier:()=>1,
    challengePlayerPowerMultiplier:()=>1,challengeEnemyPowerMultiplier:()=>1,emperorPolicyBonus:()=>0,
    battlePlayerSpecialPowerBonus:(state,commander,strategist,troops,enemy)=>
        (commander?.specialId==='han_xin'&&troops>=enemy?troops>=enemy*2?15:10:0),
    battleEnemyPowerReduction:(mode,commander,vice,strategist,troops,enemy)=>
        strategist?.specialId==='zhou_yu'&&troops<enemy?15:0,battleLossMultiplier:()=>1,
    battleOutcome:(rate,random)=>random()<rate/100?{key:'win',label:'勝利',kind:'win',casualty:.1}:{key:'defeat',label:'戰敗',kind:'loss',casualty:.4},
    nationalWarMorale:(state,value)=>value,
    imperialBattleHorseHolder:(commander,vice,strategist)=>[commander,vice,strategist].find(person=>Number(person?.horseBattleCharges)>0)||null,
    consumeImperialBattleHorse:state=>state,claimImperialItemReward:state=>state,
    rollImperialWarItem:()=>null,drawInventoryItem:()=>null,
    IMPERIAL_CONQUEST_REWARDS:Object.fromEntries(['foreign_joseon','foreign_dai_viet','foreign_ayutthaya',
        'foreign_tokugawa','foreign_dzungar','foreign_mughal','foreign_russia','foreign_ottoman',
        'foreign_england','foreign_france'].map(id=>[id,'test_item']))};
vm.createContext(context);
vm.runInContext(`${read('ClientForeignNations.html')}\n${read('ClientExpedition.html')}\n${read('ClientExpeditionC.html')}\nglobalThis.expeditionTest={createExpeditionState,normalizeExpeditionState,expeditionHasUnsupportedVersion,expeditionPrepareDeployment,expeditionRememberSuccessfulDeployment,expeditionAStage,expeditionAQuote,expeditionASettle,expeditionSubjectTribute,expeditionBStageType,expeditionBBasePower,expeditionBEnsureEnemy,expeditionBQuote,expeditionRecommendedTroops,warRecommendedTroops,warBattlePreview,warBattleCost,expeditionBSettle,expeditionLeaderboardPayload,expeditionCGenerateMap,expeditionCStart,expeditionCAvailableNodes,expeditionCQuote,expeditionCBattle,expeditionCResolveNode,expeditionCFinish,expeditionCCanMarch,expeditionCAnnualUsed,EXPEDITION_C_EVENTS,EXPEDITION_MODE_READY,EXPEDITION_COUNTRIES,FOREIGN_NATIONS,foreignNationArtStyle};`,context);
const x=context.expeditionTest;
const oldSave={treasury:7654,army:20,stability:83,population:4321,originalRegionsComplete:false,dynastyYear:11};
const migrated=x.normalizeExpeditionState(oldSave);
assert(migrated.expedition.dataVersion===2&&!migrated.expedition.unlocked,'unfinished old save must stay locked');
assert(['treasury','army','stability','population'].every(key=>migrated[key]===oldSave[key]),'migration changed original resources');
assert(JSON.stringify(x.normalizeExpeditionState(migrated))===JSON.stringify(migrated),'migration must be idempotent');
assert(x.normalizeExpeditionState({...oldSave,gameWon:true}).expedition.unlocked,'old unified save must unlock');
const achieved=x.normalizeExpeditionState({...oldSave,originalRegionsComplete:true});
assert(achieved.expedition.unlocked&&achieved.expedition.unlockedYear===11,'conquest must unlock in the current dynasty year');
assert(x.normalizeExpeditionState({...achieved,originalRegionsComplete:false}).expedition.unlocked,'unlock must persist after territory loss');
const future={...oldSave,expedition:{dataVersion:3,unknownField:'keep'}};
assert(x.expeditionHasUnsupportedVersion(future),'future version must be detected');
assert(x.normalizeExpeditionState(future)===future,'future version must remain untouched');
assert(x.expeditionHasUnsupportedVersion({...future,expedition:{dataVersion:'invalid'}}),'malformed version must not be rewritten');
assert(Object.values(x.EXPEDITION_MODE_READY).every(Boolean),'all three completed modes must open');
assert(x.EXPEDITION_COUNTRIES.length===10&&x.EXPEDITION_COUNTRIES.reduce((sum,country)=>sum+country.stageCount,0)===71,'ten nations must have 71 stages');
assert(x.foreignNationArtStyle('foreign_joseon').backgroundPosition==='0% 0%'&&
    x.foreignNationArtStyle('foreign_france').backgroundPosition==='100% 100%',
    'all ten foreign paintings must map to their own sprite cell');
const nationArt=fs.readFileSync(path.join(root,'assets/foreign/nations-1700.webp'));
assert(nationArt.subarray(0,4).toString()==='RIFF'&&nationArt.subarray(8,12).toString()==='WEBP'&&nationArt.length<900000,
    'foreign nation artwork must be a real, compact WebP asset');
assert(x.warBattleCost({},800,5000).finalCost===1100&&x.warBattleCost({},800,5000,.15).finalCost===1265,
    'fixed cost, troop cost, then foreign logistics must apply in order');
const attackBattle=x.warBattlePreview({}, {troops:300,enemyBasePower:1000,commander:{military:100}});
const defenseBattle=x.warBattlePreview({}, {kind:'DEFEND',troops:300,enemyBasePower:1000,commander:{military:100},development:100});
assert(defenseBattle.ourPower>attackBattle.ourPower&&attackBattle.winRate>0,
    'shared battle core must apply local development to defense while preserving attack');
assert(x.EXPEDITION_COUNTRIES.every(country=>country.ordinary+country.advanced+1===country.stageCount),
    'every nation must have the configured ordinary, advanced, and boss stage counts');
assert(x.EXPEDITION_COUNTRIES.reduce((sum,country)=>sum+country.ordinary,0)===27&&
    x.EXPEDITION_COUNTRIES.reduce((sum,country)=>sum+country.advanced,0)===34,
    'the ten nations must contain 27 ordinary and 34 advanced stages');
const legacyV1={...oldSave,treasury:1000,enemyDiplomacy:{dzungar:{relation:93,lastGiftYear:8}},
    courtAnnual:{yearKey:11,pools:{diplomacy:[{instanceId:'court-old',eventId:'foreign_envoy',targetEnemyId:'dzungar'},
        {instanceId:'court-removed',eventId:'foreign_envoy',targetEnemyId:'hui'}]},pendingEvent:{instanceId:'court-old'}},
    royalMarriages:[{id:'marriage-old',kind:'foreign',enemyId:'dzungar',status:'active'}],
    expedition:{dataVersion:1,unlocked:true,warMerit:{A:1234,B:2345,C:3456},
        A:{countries:{dai_viet:{cleared:2,completionClaimed:false},timurid:{cleared:6,completionClaimed:true},
            mongol:{cleared:8,completionClaimed:true}},battleLog:[{id:'dai-battle',countryId:'dai_viet'}]},
        B:{highestCleared:25,stats:{wins:25},currentEnemy:{stage:26,countryId:'mongol',kind:'ordinary',basePower:10000}},
        C:{active:{id:'old-campaign',map:{nodes:[{id:'old-node',countryId:'timurid'}]}}}}};
const migratedV1=x.normalizeExpeditionState(legacyV1);
assert(migratedV1.treasury===12000&&migratedV1.expedition.legacyArchive.compensationTransactionIds.length===2&&
    migratedV1.expedition.legacyArchive.compensationSilver===11000,'conquered removed nations must receive ten years of old tribute once');
assert(JSON.stringify(x.normalizeExpeditionState(migratedV1))===JSON.stringify(migratedV1),
    'legacy compensation and ID migration must be idempotent');
assert(migratedV1.expedition.A.countries.foreign_dai_viet.cleared===2&&
    migratedV1.expedition.A.countries.foreign_dai_viet.warOpened&&
    migratedV1.expedition.B.currentEnemy.countryId==='mongol'&&
    migratedV1.expedition.C.active.map.nodes[0].countryId==='timurid','old progress and generated enemies must remain intact');
assert(migratedV1.enemyDiplomacy.foreign_dzungar.relation===93&&
    migratedV1.royalMarriages[0].enemyId==='foreign_dzungar'&&
    migratedV1.royalMarriages[0].legacyEnemyId==='dzungar','valid old diplomacy and marriage histories must map to the new nation');
assert(migratedV1.courtAnnual.pools.diplomacy[0].targetEnemyId==='foreign_dzungar'&&
    migratedV1.courtAnnual.pools.diplomacy[1].targetEnemyId===null&&
    migratedV1.courtAnnual.pools.diplomacy[1].legacyTargetEnemyId==='hui',
    'pending court diplomacy must map surviving nations and ask again for archived nations');
assert(x.expeditionLeaderboardPayload({...migratedV1,gameId:'run_1790000000000_standard'})===null,
    'legacy B progress and merit must not enter the new rules ranking on migration');
const afterNewB={...migratedV1,gameId:'run_1790000000000_standard',expedition:{...migratedV1.expedition,
    B:{...migratedV1.expedition.B,highestCleared:26,stats:{wins:26}},warMerit:{...migratedV1.expedition.warMerit,B:2445}}};
const newRank=x.expeditionLeaderboardPayload(afterNewB);
assert(newRank.highestCleared===1&&newRank.wins===1&&newRank.merit===100,
    'new ranking must count only post-migration stages and merit');
const preExpedition=x.normalizeExpeditionState({...oldSave,enemyDiplomacy:{japan:{relation:77,lastGiftYear:10}},
    royalMarriages:[{id:'earlier-marriage',kind:'foreign',enemyId:'japan',status:'active'}]});
assert(preExpedition.enemyDiplomacy.foreign_tokugawa.relation===77&&
    preExpedition.royalMarriages[0].enemyId==='foreign_tokugawa'&&
    preExpedition.expedition.legacyArchive.originalDiplomacy.japan.relation===77,
    'pre-expedition saves must retain foreign diplomacy and marriage history');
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
assert(x.expeditionAStage('foreign_dai_viet',0).basePower===1440&&x.expeditionAStage('foreign_dai_viet',3).basePower===2880,'fixed P0 and stage scaling must not depend on player resources');
assert(x.expeditionAStage('foreign_joseon',3).basePower===2304&&x.expeditionAStage('foreign_france',9).basePower===6912,'country and final-stage multipliers must match');
let conquest=x.normalizeExpeditionState({...oldSave,gameWon:true,army:10000,treasury:100000,energy:100,dynastyYear:22,enemyDiplomacy:{}});
const deployed={troops:5000,commanderId:null,viceId:null,strategistId:null};
const quote=x.expeditionAQuote(conquest,'foreign_dai_viet',deployed);
for(const mode of ['A','B'])for(const specialId of ['xiang_yu','han_xin','zhou_yu']){
    const state=mode==='A'?conquest:x.expeditionBEnsureEnemy(conquest,.1);
    const candidate={...state,army:3000,ministers:[{id:101,alive:true,military:80,specialId},{id:102,alive:true,civil:70,specialId}]};
    const deployment={troops:0,commanderId:specialId==='zhou_yu'?null:101,viceId:null,strategistId:specialId==='zhou_yu'?102:null};
    const actual=x.expeditionRecommendedTroops(candidate,mode,'foreign_dai_viet',deployment);
    let brute={troops:1,winRate:-1};
    for(let troops=1;troops<=candidate.army;troops++){
        const quote=mode==='A'?x.expeditionAQuote(candidate,'foreign_dai_viet',{...deployment,troops}):x.expeditionBQuote(candidate,{...deployment,troops});
        if(quote.winRate>brute.winRate)brute={troops,winRate:quote.winRate};
    }
    assert(actual.troops===brute.troops&&actual.winRate===brute.winRate,`${mode} ${specialId} recommendation must match complete search`);
    for(const target of [70,85,95]){
        const quoteFor=troops=>mode==='A'?x.expeditionAQuote(candidate,'foreign_dai_viet',{...deployment,troops}):x.expeditionBQuote(candidate,{...deployment,troops});
        const selected=x.warRecommendedTroops(candidate.army,quoteFor,target);
        const reached=Array.from({length:candidate.army},(_,index)=>index+1).find(troops=>quoteFor(troops).winRate>=target);
        assert(selected.troops===(reached||brute.troops),`${mode} ${specialId} ${target}% strategy must choose the minimum legal army`);
    }
}
assert(quote.cost===1100&&quote.costParts.fixedCost===600&&quote.costParts.troopCost===500&&
    quote.energy===20&&quote.deployment.troops===5000&&quote.winRate>0,'A quote must combine fixed and deployed-troop cost');
assert(!x.expeditionAQuote({...conquest,pendingBattleLines:[{id:'pending'}]},'foreign_dai_viet',deployed).canFight,'mandatory defense must block expedition attack');
assert(x.expeditionAQuote(conquest,'foreign_tokugawa',deployed).cost===1265,'Tokugawa military cost must rise 15 percent after troop cost');
assert(Math.abs(x.expeditionAQuote(conquest,'foreign_france',deployed).enemyPower-Math.round(1440*2.4)*1.2)<.001,'French national trait must affect enemy power');
const defeated=x.expeditionASettle(conquest,'foreign_dai_viet',deployed,'battle-loss',[1,1]);
assert(defeated.result?.outcome.kind==='loss'&&defeated.state.expedition.A.countries.foreign_dai_viet.cleared===0&&defeated.state.stability===80,'defeat must preserve stage and deduct 3 morale');
assert(defeated.state.enemyDiplomacy.foreign_dai_viet.relation===45&&
    defeated.state.expedition.A.countries.foreign_dai_viet.warOpened,
    'the first valid battle must reduce relation by 20 even after defeat');
assert(x.expeditionASettle(defeated.state,'foreign_dai_viet',deployed,'battle-second-loss',[1,1]).state.enemyDiplomacy.foreign_dai_viet.relation===40,
    'later valid battles must reduce relation by five');
assert(conquest.enemyDiplomacy.foreign_dai_viet==null,'preview must leave diplomacy unchanged');
const first=x.expeditionASettle(conquest,'foreign_dai_viet',deployed,'battle-one',[0,0]);
assert(first.result?.won&&first.state.expedition.A.countries.foreign_dai_viet.cleared===1&&first.state.treasury===99200,'victory must deduct cost once and award silver');
assert(first.state.army===9500&&first.state.expedition.warMerit.A===100,'only deployed casualties may be deducted');
assert(first.state.expedition.A.battleLog[0].id==='battle-one','battle history must retain settlement identity');
const repeated=x.expeditionASettle(first.state,'foreign_dai_viet',deployed,'battle-one',[0,0]);
assert(repeated.result===null&&repeated.state.treasury===first.state.treasury&&repeated.state.army===first.state.army,'duplicate battle id must not settle twice');
let next=first.state;
for(let index=1;index<4;index++)next=x.expeditionASettle(next,'foreign_dai_viet',deployed,`battle-${index}`,[0,0]).state;
assert(next.expedition.A.countries.foreign_dai_viet.completionClaimed&&next.enemyDiplomacy.foreign_dai_viet.relation===50,'final victory must create a subject with relation 50');
assert(x.expeditionASettle(next,'foreign_dai_viet',deployed,'extra-clear',[0,0]).result===null,'cleared nations must not be farmable');
assert(x.expeditionSubjectTribute(next,22).total===0,'conquest year must not pay tribute');
assert(x.expeditionSubjectTribute(next,23).total===225,'next year tribute must use relation 50');
assert(x.expeditionSubjectTribute(next,23,80000).total===450&&
    x.expeditionSubjectTribute(next,23,80000).power===2,'domestic income must scale subject tribute without including tribute itself');
assert(x.expeditionSubjectTribute({...next,enemyDiplomacy:{foreign_dai_viet:{relation:19}}},23).total===0,'relation below 20 stops tribute');
assert(x.expeditionSubjectTribute({...next,enemyDiplomacy:{foreign_dai_viet:{relation:19}}},23).items[0].pausedReason,
    'paused subjects must expose the reason in revenue details');
assert(x.expeditionSubjectTribute({...next,enemyDiplomacy:{foreign_dai_viet:{relation:50,lastTributeYear:23}}},23).total===0,'paid year cannot pay again');
const allSubjects=x.normalizeExpeditionState({...next,expedition:{...next.expedition,A:{...next.expedition.A,countries:Object.fromEntries(x.EXPEDITION_COUNTRIES.map(country=>[country.id,{cleared:country.stageCount,completionClaimed:true,conqueredYear:22}]))}},enemyDiplomacy:Object.fromEntries(x.EXPEDITION_COUNTRIES.map(country=>[country.id,{relation:50,lastTributeYear:null}]))});
assert(x.expeditionSubjectTribute(allSubjects,23).total===4048,'all ten subjects at relation 50 must stay within balanced annual tribute');
assert(x.expeditionBBasePower(1)===1440&&x.expeditionBBasePower(5)===Math.round(1440*1.1*1.15),'B ordinary and elite scaling must match');
assert(x.expeditionBStageType(10)==='boss'&&x.expeditionBBasePower(10)===Math.round(1440*1.225*1.3),'boss must take precedence over elite');
assert(Number.isFinite(x.expeditionBBasePower(1000000))&&Number.isFinite(x.expeditionBBasePower(Number.MAX_SAFE_INTEGER)),'extreme B stages must remain finite');
for(const stage of [50,100,250,500,1000]){
    const enemy={stage,countryId:'foreign_france',kind:x.expeditionBStageType(stage),basePower:x.expeditionBBasePower(stage)};
    const late={...conquest,expedition:{...conquest.expedition,B:{...conquest.expedition.B,highestCleared:stage-1,currentEnemy:enemy}}};
    const lateQuote=x.expeditionBQuote(late,deployed);
    assert(Number.isSafeInteger(lateQuote.rewardSilver)&&lateQuote.rewardSilver>=0&&
        Number.isFinite(lateQuote.cost)&&lateQuote.enemyPower>0,`B stage ${stage} must have finite cost and reward`);
}
let endless=x.expeditionBEnsureEnemy(conquest,.8);
assert(endless.expedition.B.currentEnemy.countryId==='foreign_england','B first enemy must use saved random faction');
assert(x.expeditionBEnsureEnemy(endless,.1).expedition.B.currentEnemy.countryId==='foreign_england','B enemy must not reroll on reload');
const bLose=x.expeditionBSettle(endless,deployed,'endless-loss',[1,1,.2]);
assert(bLose.result?.outcome.kind==='loss'&&bLose.state.expedition.B.currentEnemy.countryId==='foreign_england'&&bLose.state.expedition.B.highestCleared===0,'B defeat must keep the same enemy and stage');
const bWin=x.expeditionBSettle(endless,deployed,'endless-win',[0,0,.2]);
assert(bWin.result?.won&&bWin.state.expedition.B.highestCleared===1&&bWin.state.expedition.B.currentEnemy.countryId==='foreign_ayutthaya','B victory must generate and save the next enemy');
assert(x.expeditionBSettle(bWin.state,deployed,'endless-win',[0,0,.1]).result===null,'B duplicate battle must not pay twice');
const milestone=x.normalizeExpeditionState({...conquest,expedition:{...conquest.expedition,B:{...conquest.expedition.B,highestCleared:49,currentEnemy:null}}});
const milestoneEnemy=x.expeditionBEnsureEnemy(milestone,.1),mileWin=x.expeditionBSettle(milestoneEnemy,deployed,'mile-50',[0,0,.3]);
assert(mileWin.result?.milestone&&mileWin.result.merit===Math.round(300*1)+1500&&
    mileWin.result.rewardSilver===mileWin.result.quote.rewardSilver+5000,'level 50 must grant one fixed milestone reward');
assert(mileWin.state.expedition.B.claimedMilestones.includes('50'),'milestone claim must persist');
assert(x.EXPEDITION_C_EVENTS.length===12&&x.EXPEDITION_C_EVENTS.every(event=>event.options.length>=2),'C must have twelve usable events');
for(const [size,count] of [['small',5],['medium',10],['large',15]]){
    const map=x.expeditionCGenerateMap(size,123456);
    assert(map.nodes.length===count&&JSON.stringify(map)===JSON.stringify(x.expeditionCGenerateMap(size,123456)),'C map count and seed must be stable');
    for(const node of map.nodes){
        const next=map.edges[node.id];
        assert(node.layer===map.layers-1?node.kind==='boss'&&next.length===0:next.length>0,'every legal route must lead forward to a boss');
    }
    const forced=Array.from({length:map.layers},(_,layer)=>map.nodes.filter(node=>node.layer===layer).map(node=>node.kind));
    assert(forced.some(kinds=>kinds.every(kind=>kind==='supply'))&&forced.some(kinds=>kinds.every(kind=>kind==='rest')),'every route must encounter supply and rest');
}
for(const size of ['small','medium','large'])for(let seed=1;seed<=200;seed++){
    const map=x.expeditionCGenerateMap(size,seed);
    let reachable=new Set(map.nodes.filter(node=>node.layer===0).map(node=>node.id));
    for(let layer=1;layer<map.layers;layer++){
        reachable=new Set([...reachable].flatMap(id=>map.edges[id]||[]));
        assert(reachable.size>0,'every generated map layer must remain connected');
    }
    assert([...reachable].every(id=>map.nodes.find(node=>node.id===id)?.kind==='boss'),'every branch must reach the final boss');
}
const cStart=x.expeditionCStart(conquest,'small',deployed,3000,123456,'campaign-one');
assert(cStart.result?.active&&cStart.state.army===5000&&cStart.state.treasury===97000,'C must reserve army and war chest exactly once');
assert(JSON.stringify(x.normalizeExpeditionState(cStart.state).expedition.C.active.map)===JSON.stringify(cStart.state.expedition.C.active.map),'C map must survive save normalization');
const cSerialized=JSON.parse(JSON.stringify(cStart.state));
assert(JSON.stringify(x.normalizeExpeditionState(cSerialized).expedition.C.active.map)===JSON.stringify(cStart.state.expedition.C.active.map),'C seed and map must survive a real JSON save round trip');
const cRetreat=x.expeditionCFinish(cStart.state,'voluntary');
assert(cRetreat.state.army===10000&&cRetreat.state.treasury===100000&&cRetreat.result.merit===0,'withdrawal before battle must restore all reserved resources');
assert(x.expeditionCFinish(cRetreat.state,'voluntary').result===null,'C resources must not be returned twice');
assert(x.expeditionCStart(cStart.state,'small',deployed,3000,654,'second-campaign').result===null,'only one C campaign may be active');
const wounded={...cStart.state,expedition:{...cStart.state.expedition,C:{...cStart.state.expedition.C,active:{...cStart.state.expedition.C.active,troops:4500,injured:125,merit:1000,defeatCount:1}}}};
assert(x.expeditionCFinish(wounded,'voluntary').result.merit===800,'voluntary withdrawal retains eighty percent merit');
assert(x.expeditionCFinish(wounded,'forced').result.merit===300,'forced withdrawal retains thirty percent merit');
assert(x.expeditionCFinish(wounded,'wiped').result.merit===0,'army destruction retains no merit');
assert(x.expeditionCFinish(wounded,'voluntary').result.returnedTroops===4625,'living troops and wounded return without creating soldiers');
const eventMap=x.expeditionCGenerateMap('small',123456),eventNode=eventMap.nodes.find(node=>node.kind==='event');
if(eventNode){
    const active={...cStart.state.expedition.C.active,map:eventMap,pendingNodeId:eventNode.id};
    const eventState={...cStart.state,expedition:{...cStart.state.expedition,C:{...cStart.state.expedition.C,active}}};
    const chosen=x.expeditionCResolveNode(eventState,eventNode.id,0,'event-food');
    const option=x.EXPEDITION_C_EVENTS.find(item=>item.id===eventNode.eventId).options[0];
    assert(chosen.result&&chosen.state.expedition.C.active.food===Math.min(100,100+Number(option.effect.food||0)-5),'every ordinary event must consume five base food');
}
let campaign=cStart.state;
for(let step=0;step<10&&campaign.expedition.C.active;step++){
    const node=x.expeditionCAvailableNodes(campaign.expedition.C.active)[0];
    assert(node,'unfinished campaign must have a reachable node');
    const actionId=`action-${step}`;
    const action=['ordinary','elite','boss'].includes(node.kind)?x.expeditionCBattle(campaign,node.id,actionId,[0,0]):
        x.expeditionCResolveNode(campaign,node.id,0,actionId);
    assert(action.result,'C route action must settle');
    const repeated=['ordinary','elite','boss'].includes(node.kind)?x.expeditionCBattle(action.state,node.id,actionId,[0,0]):
        x.expeditionCResolveNode(action.state,node.id,0,actionId);
    assert(repeated.result===null,'C node transaction must be idempotent');
    campaign=action.state;
    const active=campaign.expedition.C.active;
    if(active)assert(active.troops+active.injured<=active.initialTroops,'healing must not create soldiers');
}
assert(campaign.expedition.C.lastResult?.status==='victory'&&campaign.expedition.C.lastResult.merit>0,'every C route must be able to finish');
assert(campaign.enemyDiplomacy===conquest.enemyDiplomacy||JSON.stringify(campaign.enemyDiplomacy)===JSON.stringify(conquest.enemyDiplomacy),'C must not alter diplomacy');
const capped=x.normalizeExpeditionState({...conquest,expedition:{...conquest.expedition,C:{...conquest.expedition.C,annualMarchYear:22,annualMarches:22}}});
assert(x.expeditionCStart(capped,'small',deployed,3000,654,'blocked').result===null,'22 annual marches must block new C campaigns');
assert(read('AppState.html').includes('if(gameState.expedition?.C?.active){showMessage('),'year end must stop during an active C campaign');
assert(read('AppState.html').includes('lastTributeYear:nextState.dynastyYear'),'annual settlement must mark subject payment year');
assert(read('AppRoyal.html').includes('域外藩屬國')&&read('ClientCourt.html').includes('const subjects='),'subjects must use existing diplomacy and court screens');
assert(['expedition_subject','expedition_endless_50','expedition_campaign'].every(id=>read('ClientContent.html').includes(`id: '${id}'`)),'expedition achievements must use the existing achievement list');
assert(read('AppRoyal.html').includes('expeditionRecord')&&read('AppState.html').includes('expeditionRecord:{'),'emperor chronicle must archive expedition statistics');
assert(read('Index.html').includes("include('ClientExpedition')")&&read('Index.html').includes("include('AppExpedition')"),'expedition fragments must be included');
assert(read('ClientRules.html').includes('expeditionHasUnsupportedVersion(raw.gameState)'),'unknown save versions must be rejected before cleaning');
assert(read('ClientShell.html').includes('const normalized=normalizeExpeditionState(')&&
  read('ClientShell.html').includes('dynastyRanking:dynastyLeaderboardOf(normalized)'),
  'local and cloud saves must normalize expedition and preserve dynasty records');
assert(read('ClientShell.html').includes('const writeLocalGameSave=')&&read('AppState.html').includes('writeLocalGameSave(JSON.stringify(payload))'),'local writes must guard unknown future versions');
assert(!read('AppState.html').includes('localStorage.setItem(QING_SAVE_KEY'),'game code must not bypass protected local writes');
console.log('Expedition phase 1 migration, deployment, lock, and integration verified.');
