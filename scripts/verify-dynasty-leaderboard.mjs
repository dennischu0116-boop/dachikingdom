import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=fs.readFileSync(path.join(root,'CodeDynastyLeaderboard.js'),'utf8');
const clientSource=fs.readFileSync(path.join(root,'ClientDynastyLeaderboard.html'),'utf8');
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const weights={recruitment:3,income:3,playerPower:6,enemyPower:6,energyCost:3,corruptionFloor:3,stabilityDrain:3};
const normalizeChallengeConfig_=raw=>{
  const parsed=typeof raw==='string'?JSON.parse(raw):raw||{};
  return Object.fromEntries(Object.keys(weights).map(key=>[key,Math.max(0,Math.min(3,Number(parsed[key])||0))]));
};
const challengePoints_=config=>Object.entries(weights).reduce((sum,[key,max])=>sum+Number(config[key]||0)*max/3,0);
const clientContext={Date,Math,JSON,Object,Array,String,Number,Set,Map,
  EXPEDITION_COUNTRIES:[{id:'foreign_joseon',stageCount:4}],
  isRoyalChildMinister:person=>!!person.royalChildId,
  normalizeChallengeConfig_,calculateChallengePoints:challengePoints_,
  emperorLeaderboardAvatarPayload:()=>({avatarKind:'',avatarValue:''}),
  CAMPAIGN_RULES_VERSION:1,campaignRulesVersionOf:state=>Number(state?.campaignVersion)===1?1:0,
  campaignCompletedStageCount:()=>0};
vm.createContext(clientContext);
vm.runInContext(clientSource+'\nglobalThis.buildDynasty=dynastyLeaderboardOf;',clientContext);
const firstRuler=clientContext.buildDynasty({gameId:'run_first',dynastyId:'dynasty_run_first',
  gameMode:'standard',playerName:'初帝',eraName:'建元',year:12,dynastyYear:12,treasury:5000,
  ministers:[{name:'賢臣',civil:110,military:90}],childrenList:[{name:'皇子',civil:100,military:80}],
  statsHistory:{},unificationGameId:'run_first',unificationDynastyYear:11,
  expedition:{A:{countries:{foreign_joseon:{cleared:2}}},B:{highestCleared:20},
    warMerit:{A:100,B:200,C:50}}});
const nextRuler=clientContext.buildDynasty({gameId:'run_second',dynastyId:'dynasty_run_first',
  dynastyRanking:firstRuler,gameMode:'standard',playerName:'二帝',eraName:'永安',year:1,dynastyYear:13,
  treasury:2000,ministers:[{name:'新人',civil:40,military:40}],childrenList:[],statsHistory:{},
  unificationGameId:'run_first',unificationDynastyYear:11,
  expedition:{A:{countries:{foreign_joseon:{cleared:2}}},B:{highestCleared:20},
    warMerit:{A:100,B:200,C:50}}});
assert(nextRuler.firstUnification.value===11&&nextRuler.minister.value===200&&
  nextRuler.child.value===180&&nextRuler.treasury.value===5000&&nextRuler.merit.total===350&&
  nextRuler.campaignRulesVersion===0,
  'client save snapshot must keep dynasty peaks through succession');
let sheetRows=[];
const rankingReads=[];
let rankingReadLockWaits=0;
const sheet={
  getLastRow:()=>sheetRows.length,
  getRange:(row,col,count,width)=>{rankingReads.push({row,col,count,width});return {
    getValues:()=>sheetRows.slice(row-1,row-1+count).map(items=>items.slice(col-1,col-1+width))};},
  getParent:()=>book
};
const book={getSheetByName:name=>name==='王朝排行榜'?sheet:null};
const context={console,Date,Math,JSON,Object,Array,String,Number,Boolean,RegExp,Error,Set,Map,
  QING_SPREADSHEET_ID:'test',normalizeChallengeConfig_,challengePoints_,
  normalizeLeaderboardAvatar_:(kind,value)=>({avatarKind:kind||'',avatarValue:value||''}),
  SpreadsheetApp:{openById:()=>book},
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>'done'})},
  LockService:{getScriptLock:()=>({waitLock:()=>{rankingReadLockWaits++;},releaseLock:()=>{}})}};
vm.createContext(context);
vm.runInContext(source+'\nglobalThis.api={normalize:dynastyRankNormalize_,merge:dynastyRankMerge_,row:dynastyRankRow_,get:getDynastyLeaderboard,headers:DYNASTY_RANK_HEADERS,legacy:dynastyRankLegacy_};',context);
const {normalize,merge,row,get,headers,legacy}=context.api;
const config=Object.fromEntries(Object.keys(weights).map(key=>[key,3]));
const base=(id,mode='standard')=>({
  version:1,dynastyId:'dynasty_run_'+id,gameId:'run_'+id,mode,campaignRulesVersion:1,
  emperorName:'初帝',dynastyName:'建元王朝',dynastyYears:1,
  challengeConfig:mode==='challenge'?config:{},challengePoints:mode==='challenge'?27:0,
  treasury:{value:1000,at:100},minister:{value:100,name:'名臣',at:100},
  child:{value:90,name:'皇子',at:100},reign:{value:1,emperorName:'初帝',at:100},
  foreign:{countries:[],stages:[]},endless:{value:0},merit:{A:0,B:0,C:0},
  challenge:{totalStages:25,progress:0,population:3000,army:50,stability:70,tech:0}
});
const max=base('max','challenge');
Object.assign(max,{dynastyYears:30,firstUnification:{value:20,emperorName:'初帝',at:200},
  treasury:{value:20000,at:200},foreign:{countries:[
    'foreign_joseon','foreign_dai_viet','foreign_ayutthaya','foreign_tokugawa','foreign_dzungar',
    'foreign_mughal','foreign_russia','foreign_ottoman','foreign_england','foreign_france'],stages:[]},
  challenge:{totalStages:25,progress:25,population:6000,army:300,stability:100,tech:17}});
assert(normalize(max).challengeResult.score===640,'challenge maximum must equal 640');
const first=normalize({...base('merge'),firstUnification:{value:10,at:120,emperorName:'初帝'}});
const successor=normalize({...base('merge'),gameId:'run_second',emperorName:'二帝',dynastyYears:25,
  treasury:{value:5000,at:210},minister:{value:80,name:'新臣',at:210},
  child:{value:120,name:'新皇子',at:210},reign:{value:7,emperorName:'二帝',at:210},
  endless:{value:50,at:220},merit:{A:100,B:200,C:300,at:220}});
const merged=merge(first,successor);
assert(merged.firstUnification.value===10&&merged.firstUnification.emperorName==='初帝',
  'succession must retain first unification and its emperor');
assert(merged.treasury.value===5000&&merged.minister.value===100&&merged.child.value===120&&
  merged.reign.value===7&&merged.endless.value===50&&merged.merit.total===600,
  'dynasty merge must keep individual peaks and absolute merit');
assert(merge(merged,successor).merit.total===600,'retries must not add merit twice');
const legacyMerit=normalize({...base('merit'),merit:{A:0,B:100,C:0,legacyUnsplit:300}});
const laterMerit=normalize({...base('merit'),merit:{A:200,B:100,C:0}});
assert(merge(legacyMerit,laterMerit).merit.total===300,
  'unattributed old merit must not be added to mode totals twice');
assert(merge(legacyMerit,normalize({...base('merit'),merit:{A:300,B:100,C:0}})).merit.total===400,
  'verified absolute mode totals may surpass an old unsplit merit baseline');
const early=normalize({...base('time'),treasury:{value:2000,at:100}});
const late=normalize({...base('time'),treasury:{value:2000,at:200}});
assert(merge(early,late).treasury.at===100,'equal peaks must retain their first achievement time');
const latest=normalize({...base('order'),snapshotAt:300,emperorName:'新皇帝'});
const stale=normalize({...base('order'),snapshotAt:200,emperorName:'舊畫面'});
assert(merge(latest,stale).emperorName==='新皇帝',
  'an older save retry must not replace the current emperor');
assert(normalize({...base('classic'),campaignRulesVersion:0}).campaignRulesVersion===0&&
  normalize({...base('unknown'),campaignRulesVersion:null}).campaignRulesVersion===null,
  'classic and unverified rule provenance must remain distinguishable');
let rejectedRules=false;
try{merge(normalize(base('same')),normalize({...base('same'),campaignRulesVersion:0}));}
catch(error){rejectedRules=true;}
assert(rejectedRules,'one dynasty must not mix 10-stage and 25-stage scores');
assert(legacy(['run_orphan'],['gameId','dynastyId'],'standard')===null,
  'old rows without dynasty ID must stay unmatched');
assert(source.includes("const backup='王朝榜備份_'+name")&&source.includes('dynastyRankReconcileCloud_'),
  'migration must preserve old sheets and reconcile verified cloud saves');
sheetRows=[Array.from(headers),...Array.from({length:25},(_,index)=>{
  const record=normalize({...base('search_'+index),emperorName:index===24?'搜尋目標':'皇帝'+index,
    treasury:{value:25-index,at:100+index}});
  return Array.from(row(record));
}),Array.from(row(normalize({...base('classic'),campaignRulesVersion:0,
  emperorName:'經典舊帝',treasury:{value:999999}}))),
  Array.from(row(normalize({...base('unknown'),campaignRulesVersion:null,
    emperorName:'規則未明',treasury:{value:999999}})))];
const top=get('standard','TREASURY','',null);
const found=get('standard','TREASURY','搜尋目標',null);
assert(rankingReads.some(read=>read.row===2&&read.col===20&&read.width===2)&&
  !rankingReads.some(read=>read.row===2&&read.width===headers.length)&&rankingReadLockWaits===0,
  'normal leaderboard reads must fetch only JSON and update time without taking the write lock');
assert(top.ok&&top.data.length===20&&found.ok&&found.data.length===1&&found.data[0].rank===25,
  'search must scan all dynasties and preserve original rank');
assert(get('standard','TREASURY','經典舊帝','dynasty_run_classic').data.length===0&&
  get('standard','TREASURY','規則未明','dynasty_run_unknown').mine===null&&
  top.data[0].record.treasury.value===25,
  'all in-game rankings must exclude classic and unverified dynasties');
assert(get('challenge','TREASURY','',null).data.length===0,'general and challenge modes must stay separate');
sheetRows=[Array.from(headers),Array.from(row(normalize({...base('partial'),
  foreign:{countries:[],stages:['foreign_joseon:1']}})))];
assert(get('standard','FOREIGN','',null).data.length===1,
  'foreign conquest ranking must include partial progress before a country is conquered');
const legacyHeaders=['gameId','dynastyId','name','eraName','years','maxMinisterScore','maxMinisterName',
  'maxChildScore','maxChildName','timestamp','gameWon','winYears','dynastyWinYears','maxTreasury','campaignRulesVersion'];
const challengeHeaders=[...legacyHeaders,'challengeConfig','challengePoints','challengeProgress'];
const expeditionHeaders=['gameId','dynastyId','name','eraName','gameMode','difficulty','rulesVersion',
  'highestCleared','merit','wins','challengePoints','timestamp','totalMerit'];
const tabs=new Map(),properties=new Map();
class FakeSheet {
  constructor(name,rows=[]){this.name=name;this.rows=rows.map(row=>[...row]);tabs.set(name,this);}
  getLastRow(){return this.rows.length;}
  getRange(row,col,count,width){return {
    getValues:()=>Array.from({length:count},(_,index)=>Array.from({length:width},(_,offset)=>
      this.rows[row-1+index]?.[col-1+offset]??'')),
    setValues:values=>values.forEach((cells,index)=>{
      const target=row-1+index;
      while(this.rows.length<=target)this.rows.push([]);
      cells.forEach((value,offset)=>{this.rows[target][col-1+offset]=value;});
    })
  };}
  appendRow(row){this.rows.push([...row]);}
  getParent(){return fakeBook;}
  copyTo(){return new FakeSheet('temporary_copy_'+tabs.size,this.rows);}
  setName(name){tabs.delete(this.name);this.name=name;tabs.set(name,this);return this;}
}
const fakeBook={getSheetByName:name=>tabs.get(name)||null,insertSheet:name=>new FakeSheet(name)};
const legacyRow=(id,name,treasury)=>['run_'+id,id==='orphan'?'':'dynasty_run_root',name,'建元',
  5,100,'名臣',90,'皇子',1000,false,0,0,treasury,0];
new FakeSheet('世界排行榜',[legacyHeaders,legacyRow('root','初帝',1000),
  legacyRow('second','二帝',2000),legacyRow('orphan','未辨識',3000)]);
new FakeSheet('挑戰模式排行榜',[challengeHeaders]);
new FakeSheet('無盡遠征排行榜',[expeditionHeaders,
  ['run_root','dynasty_run_root','初帝','建元','standard','一般',1,50,100,50,0,1000,300],
  ['run_root','dynasty_run_root','初帝','建元','standard','一般',2,999,999,999,0,2000,999]]);
const migrationContext={console,Date,Math,JSON,Object,Array,String,Number,Boolean,RegExp,Error,Set,Map,
  QING_SPREADSHEET_ID:'test',QING_SHEET_NAME:'世界排行榜',
  QING_CHALLENGE_SHEET_NAME:'挑戰模式排行榜',QING_EXPEDITION_SHEET_NAME:'無盡遠征排行榜',
  QING_HEADERS:legacyHeaders,QING_CHALLENGE_HEADERS:challengeHeaders,QING_EXPEDITION_HEADERS:expeditionHeaders,
  normalizeChallengeConfig_,challengePoints_,
  normalizeLeaderboardAvatar_:(kind,value)=>({avatarKind:kind||'',avatarValue:value||''}),
  SpreadsheetApp:{openById:()=>fakeBook,flush:()=>{}},
  PropertiesService:{getScriptProperties:()=>({getProperty:key=>properties.get(key)||null,
    setProperty:(key,value)=>properties.set(key,value)})},
  LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})}};
vm.createContext(migrationContext);
vm.runInContext(source+'\nglobalThis.migrate=migrateDynastyLeaderboard_;globalThis.backfill=dynastyRankBackfillCampaignRules_;',migrationContext);
const originalCount=tabs.get('世界排行榜').getLastRow();
const migrated=migrationContext.migrate();
const again=migrationContext.migrate();
assert(migrated.ok&&migrated.report.sourceRows===3&&migrated.report.unidentifiedRows===1&&
  migrated.dynasties===1&&again.dynasties===1,
  'migration must merge one dynasty, archive missing IDs, and remain idempotent');
const migratedRecord=JSON.parse(tabs.get('王朝排行榜').rows[1][19]);
assert(migratedRecord.endless.value===50&&migratedRecord.merit.total===300,
  'migration must preserve verified v1 totals and never treat v2 deltas as absolute totals');
assert(migratedRecord.campaignRulesVersion===0,
  'classic migration must retain its original campaign rule and stay out of the current ranking');
const campaignLegacy=legacyRow('campaign','新王朝',8000);
campaignLegacy[1]='dynasty_run_campaign';campaignLegacy[campaignLegacy.length-1]=1;
tabs.get('世界排行榜').appendRow(campaignLegacy);
tabs.get('王朝排行榜').appendRow(row(normalize({...base('campaign'),campaignRulesVersion:null})));
properties.delete('QING_DYNASTY_RANK_RULES_V2');
migrationContext.backfill(tabs.get('王朝排行榜'));
assert(JSON.parse(tabs.get('王朝排行榜').rows.at(-1)[19]).campaignRulesVersion===1&&
  JSON.parse(tabs.get('王朝排行榜').rows[1][19]).campaignRulesVersion===0,
  'historical source sheets must classify only verified 25-stage records without changing classic ones');
assert(tabs.has('王朝榜備份_世界排行榜')&&
  tabs.get('王朝榜備份_世界排行榜').getLastRow()===originalCount&&
  tabs.get('世界排行榜').getLastRow()===originalCount+1,
  'migration must copy and preserve original ranking rows');
console.log('Dynasty leaderboard scoring, succession, idempotence, migration safeguards and full-rank search verified.');
