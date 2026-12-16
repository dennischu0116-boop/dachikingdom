/** 天下王朝排行榜。舊三表只讀取並備份，不覆寫。 */
const DYNASTY_RANK_SHEET='王朝排行榜';
const DYNASTY_RANK_ARCHIVE='王朝榜未辨識紀錄';
const DYNASTY_RANK_MIGRATION_KEY='QING_DYNASTY_RANK_MIGRATION_V1';
const DYNASTY_RANK_RULES_BACKFILL_KEY='QING_DYNASTY_RANK_RULES_V2';
const DYNASTY_RANK_CAMPAIGN_INTRODUCED_AT=1795936543000;
const DYNASTY_RANK_REPORT_KEY='QING_DYNASTY_RANK_REPORT_V1';
const DYNASTY_RANK_HEADERS=['schemaVersion','dynastyId','mode','dynastyName','emperorName','eraName','gameId',
  'dynastyYears','firstUnityYears','maxTreasury','maxMinisterScore','maxChildScore','longestReign',
  'foreignCount','stageCount','endlessHighest','totalMerit','challengeScore','challengePoints',
  'recordJson','updatedAt'];
const DYNASTY_RANK_METRICS=['UNITY','TREASURY','MINISTER','CHILD','REIGN','FOREIGN','ENDLESS','MERIT','CHALLENGE'];
const DYNASTY_FOREIGN_STAGES={foreign_joseon:4,foreign_dai_viet:4,foreign_ayutthaya:5,
  foreign_tokugawa:6,foreign_dzungar:6,foreign_mughal:8,foreign_russia:9,
  foreign_ottoman:9,foreign_england:10,foreign_france:10};
const DYNASTY_ABILITY_SAFE_MAX_=Math.floor(Number.MAX_SAFE_INTEGER/2);

function dynastyRankInt_(value,max=Number.MAX_SAFE_INTEGER) {
  const number=Number(value);
  return Number.isFinite(number)?Math.max(0,Math.min(max,Math.floor(number))):0;
}
function dynastyRankText_(value,max=80) {
  const text=String(value||'').trim().slice(0,max).replace(/[\u0000-\u001f\u007f]/g,'');
  return /^[=+\-@]/.test(text)?"'"+text:text;
}
function dynastyRankTime_(value) {
  const number=Number(value);
  return Number.isSafeInteger(number)&&number>0?number:null;
}
function dynastyRankPeak_(raw,max) {
  const item=raw&&typeof raw==='object'?raw:{};
  return {value:dynastyRankInt_(item.value,max),at:dynastyRankTime_(item.at),
    estimated:item.estimated===true,name:dynastyRankText_(item.name,40),
    emperorName:dynastyRankText_(item.emperorName,40),gameId:dynastyRankText_(item.gameId,120),
    emperorGameId:dynastyRankText_(item.emperorGameId,120),year:dynastyRankInt_(item.year,1000000),
    civil:item.civil==null?null:dynastyRankInt_(item.civil,DYNASTY_ABILITY_SAFE_MAX_),
    military:item.military==null?null:dynastyRankInt_(item.military,DYNASTY_ABILITY_SAFE_MAX_)};
}
function dynastyRankItemStats_(raw) {
  const item=raw&&typeof raw==='object'?raw:{};
  const abilities=item.permanentAbility||{};
  return {ruleVersion:dynastyRankInt_(item.ruleVersion,100),
    acquired:dynastyRankInt_(item.acquired),used:dynastyRankInt_(item.used),
    legendary:dynastyRankInt_(item.legendary),foreignTribute:dynastyRankInt_(item.foreignTribute),
    permanentAbility:Object.fromEntries(['civil','military','aptitude','fertility']
      .map(stat=>[stat,dynastyRankInt_(abilities[stat])]))};
}
function dynastyRankCountryIds_(raw) {
  return [...new Set((Array.isArray(raw)?raw:[]).filter(id=>Object.prototype.hasOwnProperty.call(DYNASTY_FOREIGN_STAGES,id)))].sort();
}
function dynastyRankStageIds_(raw) {
  return [...new Set((Array.isArray(raw)?raw:[]).filter(id=>{
    if(typeof id!=='string')return false;
    const match=/^(foreign_[a-z_]+):([1-9][0-9]?)$/.exec(id);
    return !!match&&Number(match[2])<=Number(DYNASTY_FOREIGN_STAGES[match[1]]||0);
  }))].sort();
}
function dynastyRankRound_(value){return Math.round((Number(value)||0)*10)/10;}
function dynastyRankCampaignRules_(raw) {
  const id=String(raw?.dynastyId||'');
  const match=id.match(/(?:^|_)run_(\d{13})(?:_|$)/);
  if(match&&Number(match[1])<DYNASTY_RANK_CAMPAIGN_INTRODUCED_AT)return 0;
  const value=raw?.campaignRulesVersion;
  if(value!==null&&value!==undefined&&value!==''&&(Number(value)===0||Number(value)===1))return Number(value);
  if(raw?.mode==='challenge'&&(raw?.challenge?.totalStages===10||raw?.challenge?.totalStages===25))
    return raw.challenge.totalStages===25?1:0;
  return null;
}
function dynastyRankChallenge_(record) {
  if(record.mode!=='challenge')return {score:0,base:0,multiplier:1};
  const raw=record.challenge||{},totalStages=raw.totalStages===25?25:10;
  const progress= Math.min(totalStages,dynastyRankInt_(raw.progress,totalStages));
  const treasury=record.treasury.value,population=dynastyRankInt_(raw.population),
    army=dynastyRankInt_(raw.army),stability=dynastyRankInt_(raw.stability,100),
    tech=dynastyRankInt_(raw.tech,17);
  const progressScore=dynastyRankRound_(progress/totalStages*100);
  const survival=dynastyRankRound_(Math.min(record.dynastyYears,10)*2+Math.min(Math.max(record.dynastyYears-10,0),20));
  const treasuryScore=dynastyRankRound_(treasury<=1000?0:Math.min(15,Math.log(treasury/1000)/Math.log(20)*15));
  const populationScore=dynastyRankRound_(Math.max(0,Math.min(15,(population-3000)/3000*15)));
  const armyScore=dynastyRankRound_(Math.max(0,Math.min(15,(army-50)/250*15)));
  const governanceScore=dynastyRankRound_(Math.max(0,(stability-70)/30*10)+tech/17*5);
  const foreignScore=Math.min(100,record.foreign.countries.length*10);
  const base=Math.min(320,Math.round((progressScore+survival+treasuryScore+populationScore+
    armyScore+governanceScore+(record.firstUnification?.value?20:0)+foreignScore)*10)/10);
  const multiplier=1+record.challengePoints/27;
  return {score:Math.min(640,Math.round(base*multiplier)),base,multiplier};
}
function dynastyRankNormalize_(raw) {
  if(!raw||typeof raw!=='object'||Number(raw.version)!==1)throw new Error('王朝成績格式不支援');
  const dynastyId=dynastyRankText_(raw.dynastyId,120),gameId=dynastyRankText_(raw.gameId,120);
  if(!/^dynasty_[A-Za-z0-9_-]{3,112}$/.test(dynastyId)||!/^run_[A-Za-z0-9_-]{1,80}$/.test(gameId))
    throw new Error('王朝或皇帝編號格式錯誤');
  const mode=raw.mode==='challenge'?'challenge':'standard';
  const config=mode==='challenge'?normalizeChallengeConfig_(raw.challengeConfig):{};
  const challengePoints=mode==='challenge'?challengePoints_(config):0;
  if(mode==='challenge'&&(!challengePoints||Number(raw.challengePoints)!==challengePoints))
    throw new Error('挑戰條件與積分不一致');
  const foreign={countries:dynastyRankCountryIds_(raw.foreign?.countries),
    stages:dynastyRankStageIds_(raw.foreign?.stages),at:dynastyRankTime_(raw.foreign?.at)};
  const merit={A:dynastyRankInt_(raw.merit?.A,1e12),B:dynastyRankInt_(raw.merit?.B,1e12),
    C:dynastyRankInt_(raw.merit?.C,1e12),legacyUnsplit:dynastyRankInt_(raw.merit?.legacyUnsplit,1e12),
    at:dynastyRankTime_(raw.merit?.at)};
  merit.total=Math.max(merit.A+merit.B+merit.C,merit.legacyUnsplit);
  const first=raw.firstUnification&&dynastyRankInt_(raw.firstUnification.value,1000000)
    ?dynastyRankPeak_(raw.firstUnification,1000000):null;
  const avatar=normalizeLeaderboardAvatar_(raw.avatarKind,raw.avatarValue);
  const record={version:1,dynastyId,mode,campaignRulesVersion:dynastyRankCampaignRules_({...raw,dynastyId,mode}),
    dynastyName:dynastyRankText_(raw.dynastyName,40)||'大清帝國',
    emperorName:dynastyRankText_(raw.emperorName,40)||'無名氏',eraName:dynastyRankText_(raw.eraName,30),
    gameId,snapshotAt:dynastyRankTime_(raw.snapshotAt),
    emperorNames:[...new Set((Array.isArray(raw.emperorNames)?raw.emperorNames:[])
      .map(name=>dynastyRankText_(name,40)).filter(Boolean))].slice(-100),
    dynastyYears:dynastyRankInt_(raw.dynastyYears,1000000),challengeConfig:config,challengePoints,
    firstUnification:first,treasury:dynastyRankPeak_(raw.treasury,1e15),
    minister:dynastyRankPeak_(raw.minister,Number.MAX_SAFE_INTEGER-1),
    child:dynastyRankPeak_(raw.child,Number.MAX_SAFE_INTEGER-1),
    reign:dynastyRankPeak_(raw.reign,1000000),foreign,
    endless:dynastyRankPeak_(raw.endless,Number.MAX_SAFE_INTEGER-2),merit,
    itemStats:dynastyRankItemStats_(raw.itemStats),
    challenge:mode==='challenge'?{totalStages:raw.challenge?.totalStages===25?25:10,
      progress:dynastyRankInt_(raw.challenge?.progress,25),
      population:dynastyRankInt_(raw.challenge?.population,1e12),
      army:dynastyRankInt_(raw.challenge?.army,1e12),
      stability:dynastyRankInt_(raw.challenge?.stability,100),
      tech:dynastyRankInt_(raw.challenge?.tech,17)}:{},
    avatarKind:avatar.avatarKind,avatarValue:avatar.avatarValue,
    source:dynastyRankText_(raw.source,30)};
  record.challengeResult={...dynastyRankChallenge_(record),
    at:dynastyRankTime_(raw.challengeResult?.at),estimated:raw.challengeResult?.estimated===true};
  return record;
}
function dynastyRankPeakMerge_(a,b) {
  if(b.value>a.value)return b;
  if(a.value>b.value)return a;
  if(b.at&&!b.estimated&&(!a.at||a.estimated))return b;
  if(a.at&&!a.estimated&&(!b.at||b.estimated))return a;
  if(!a.at)return b.at?b:a;
  if(!b.at)return a;
  return b.at<a.at?b:a;
}
function dynastyRankMerge_(old,incoming) {
  if(old.mode!==incoming.mode)throw new Error('同一王朝的遊戲模式不一致，已停止合併');
  if(old.campaignRulesVersion!==null&&incoming.campaignRulesVersion!==null&&
    old.campaignRulesVersion!==incoming.campaignRulesVersion)
    throw new Error('同一王朝的戰爭規則不一致，已停止合併');
  if(old.mode==='challenge'&&JSON.stringify(old.challengeConfig)!==JSON.stringify(incoming.challengeConfig))
    throw new Error('同一王朝的挑戰設定不一致，已停止合併');
  const latest=incoming.dynastyYears>old.dynastyYears||
    (incoming.dynastyYears===old.dynastyYears&&Number(incoming.snapshotAt||0)>=Number(old.snapshotAt||0))
    ?incoming:old;
  const first=old.firstUnification&&incoming.firstUnification
    ?(old.firstUnification.value<incoming.firstUnification.value?old.firstUnification:
      incoming.firstUnification.value<old.firstUnification.value?incoming.firstUnification:
      dynastyRankPeakMerge_(old.firstUnification,incoming.firstUnification))
    :old.firstUnification||incoming.firstUnification;
  const countries=[...new Set([...old.foreign.countries,...incoming.foreign.countries])].sort();
  const stages=[...new Set([...old.foreign.stages,...incoming.foreign.stages])].sort();
  const foreignChanged=countries.length>old.foreign.countries.length||stages.length>old.foreign.stages.length;
  const merit={A:Math.max(old.merit.A,incoming.merit.A),B:Math.max(old.merit.B,incoming.merit.B),
    C:Math.max(old.merit.C,incoming.merit.C),
    legacyUnsplit:Math.max(old.merit.legacyUnsplit||0,incoming.merit.legacyUnsplit||0)};
  merit.total=Math.max(merit.A+merit.B+merit.C,merit.legacyUnsplit);
  merit.at=merit.total>old.merit.total?incoming.merit.at:old.merit.at;
  const itemStats={ruleVersion:Math.max(old.itemStats?.ruleVersion||0,incoming.itemStats?.ruleVersion||0)};
  ['acquired','used','legendary','foreignTribute'].forEach(key=>{
    itemStats[key]=Math.max(old.itemStats?.[key]||0,incoming.itemStats?.[key]||0);
  });
  itemStats.permanentAbility=Object.fromEntries(['civil','military','aptitude','fertility'].map(key=>
    [key,Math.max(old.itemStats?.permanentAbility?.[key]||0,incoming.itemStats?.permanentAbility?.[key]||0)]));
  const merged={...latest,campaignRulesVersion:old.campaignRulesVersion??incoming.campaignRulesVersion,
    firstUnification:first,
    emperorNames:[...new Set([...(old.emperorNames||[]),...(incoming.emperorNames||[])])].slice(-100),
    dynastyYears:Math.max(old.dynastyYears,incoming.dynastyYears),
    treasury:dynastyRankPeakMerge_(old.treasury,incoming.treasury),
    minister:dynastyRankPeakMerge_(old.minister,incoming.minister),
    child:dynastyRankPeakMerge_(old.child,incoming.child),
    reign:dynastyRankPeakMerge_(old.reign,incoming.reign),
    endless:dynastyRankPeakMerge_(old.endless,incoming.endless),
    foreign:{countries,stages,at:foreignChanged?incoming.foreign.at:old.foreign.at||incoming.foreign.at},
    merit,itemStats,challenge:old.mode==='challenge'?{
      totalStages:latest.challenge.totalStages,
      progress:Math.max(old.challenge.progress,incoming.challenge.progress),
      population:Math.max(old.challenge.population,incoming.challenge.population),
      army:Math.max(old.challenge.army,incoming.challenge.army),
      stability:Math.max(old.challenge.stability,incoming.challenge.stability),
      tech:Math.max(old.challenge.tech,incoming.challenge.tech)}:{}};
  merged.challengeResult={...dynastyRankChallenge_(merged),
    at:merged.mode!=='challenge'?null:
      dynastyRankChallenge_(merged).score>old.challengeResult.score?
        incoming.challengeResult.at||(incoming.source==='recovered-save'?null:Date.now()):
      old.challengeResult.at,
    estimated:dynastyRankChallenge_(merged).score>old.challengeResult.score?
      incoming.challengeResult.estimated:old.challengeResult.estimated};
  return merged;
}
function dynastyRankSheet_() {
  const book=SpreadsheetApp.openById(QING_SPREADSHEET_ID);
  let sheet=book.getSheetByName(DYNASTY_RANK_SHEET);
  if(!sheet)sheet=book.insertSheet(DYNASTY_RANK_SHEET);
  if(sheet.getLastRow()===0)sheet.getRange(1,1,1,DYNASTY_RANK_HEADERS.length).setValues([DYNASTY_RANK_HEADERS]);
  else if(JSON.stringify(sheet.getRange(1,1,1,DYNASTY_RANK_HEADERS.length).getValues()[0])!==JSON.stringify(DYNASTY_RANK_HEADERS))
    throw new Error('王朝排行榜欄位版本不符；已停止寫入');
  return sheet;
}
function dynastyRankRow_(record) {
  return [1,record.dynastyId,record.mode,record.dynastyName,record.emperorName,record.eraName,
    record.gameId,record.dynastyYears,record.firstUnification?.value||0,record.treasury.value,
    record.minister.value,record.child.value,record.reign.value,record.foreign.countries.length,
    record.foreign.stages.length,record.endless.value,record.merit.total,record.challengeResult.score,
    record.challengePoints,JSON.stringify(record),Date.now()];
}
function dynastyRankRead_(sheet) {
  const last=sheet.getLastRow();
  if(last<2)return [];
  // Ranking calculations use the JSON record and its update time only.
  return sheet.getRange(2,20,last-1,2).getValues().map((row,index)=>{
    try{return {index:index+2,record:dynastyRankNormalize_(JSON.parse(row[0])),updatedAt:Number(row[1])||0};}
    catch(error){throw new Error('王朝排行榜第 '+(index+2)+' 列資料不完整：'+error.message);}
  });
}
function dynastyRankPublic_(record) {
  return {...record,avatarValue:record.avatarKind==='custom'?'':record.avatarValue,
    challengeConfig:record.mode==='challenge'?record.challengeConfig:{}};
}
function dynastyRankLegacy_(row,headers,mode) {
  const item=Object.fromEntries(headers.map((key,index)=>[key,row[index]]));
  const dynastyId=dynastyRankText_(item.dynastyId,120),gameId=dynastyRankText_(item.gameId,120);
  if(!dynastyId||!gameId)return null;
  const timestamp=dynastyRankTime_(item.timestamp),estimated=true;
  const peak=(value,extra={})=>({value:dynastyRankInt_(value),at:timestamp,estimated,...extra});
  const firstYears=dynastyRankInt_(item.dynastyWinYears||(
    gameId===dynastyId.replace(/^dynasty_/,'')?item.winYears:0),1000000);
  const raw={version:1,dynastyId,mode,campaignRulesVersion:item.campaignRulesVersion,
    dynastyName:(item.eraName||'大清')+'王朝',
    emperorName:item.name||'無名氏',emperorNames:[item.name||'無名氏'],eraName:item.eraName||'',gameId,
    snapshotAt:timestamp,
    dynastyYears:dynastyRankInt_(item.dynastyWinYears||item.years,1000000),
    challengeConfig:mode==='challenge'?item.challengeConfig:{},
    challengePoints:dynastyRankInt_(item.challengePoints,27),
    firstUnification:firstYears?peak(firstYears,{emperorGameId:item.unificationOwnerGameId||gameId,
      emperorName:item.name||'',name:item.name||''}):null,
    treasury:peak(item.maxTreasury,{emperorName:item.name||''}),
    minister:peak(item.maxMinisterScore,{name:item.maxMinisterName||'',emperorName:item.name||''}),
    child:peak(item.maxChildScore,{name:item.maxChildName||'',emperorName:item.name||''}),
    reign:peak(item.years,{emperorName:item.name||'',gameId}),
    foreign:{countries:[],stages:[],at:null},endless:peak(0),
    merit:{A:0,B:0,C:0,total:0,at:null},
    challenge:mode==='challenge'?{totalStages:Number(item.campaignRulesVersion)===1?25:10,
      progress:dynastyRankInt_(item.challengeProgress||item.campaignCompletedStages,25),
      population:dynastyRankInt_(item.challengeMaxPopulation),
      army:dynastyRankInt_(item.challengeMaxArmy),
      stability:dynastyRankInt_(item.challengeMaxStability,100),
      tech:dynastyRankInt_(item.challengeMaxTechCount,17)}:{},
    challengeResult:mode==='challenge'?{at:timestamp,estimated:true}:null,
    avatarKind:item.avatarKind,avatarValue:item.avatarValue,source:'legacy-sheet'};
  try{return dynastyRankNormalize_(raw);}catch(error){
    try{return dynastyRankNormalize_({...raw,avatarKind:'',avatarValue:''});}catch(inner){return null;}
  }
}
function dynastyRankBackup_(book,name) {
  const backup='王朝榜備份_'+name;
  if(!book.getSheetByName(backup))book.getSheetByName(name).copyTo(book).setName(backup);
}
function dynastyRankFromCloudGame_(game) {
  if(!game||!game.gameId)return null;
  if(game.dynastyRanking?.version===1)return dynastyRankNormalize_({...game.dynastyRanking,
    campaignRulesVersion:dynastyRankCampaignRules_({dynastyId:game.dynastyId||game.dynastyRanking.dynastyId,
      campaignRulesVersion:game.campaignVersion})??game.dynastyRanking.campaignRulesVersion});
  const dynastyId=game.dynastyId||'dynasty_'+game.gameId,mode=game.gameMode==='challenge'?'challenge':'standard';
  const year=dynastyRankInt_(game.dynastyYear||game.year,1000000);
  const ministers=[...(game.ministers||[]),...(game.retiredMinisters||[])].filter(person=>!person.royalChildId&&!person.royalId&&
    !isRoyalChildMinisterName_(person.name)).map(person=>({value:dynastyRankInt_(person.civil,DYNASTY_ABILITY_SAFE_MAX_)+
      dynastyRankInt_(person.military,DYNASTY_ABILITY_SAFE_MAX_),name:person.name,civil:person.civil,military:person.military}))
    .sort((a,b)=>b.value-a.value);
  const emperorIds=new Set([game.currentEmperorId,...(game.emperorHistory||[]).map(item=>item.emperorId)].filter(Boolean).map(String));
  const family=(game.royalFamily||[]).filter(person=>person.fatherId&&emperorIds.has(String(person.fatherId)));
  const children=[...(game.childrenList||[]),...family].map(person=>({value:dynastyRankInt_(person.civil,DYNASTY_ABILITY_SAFE_MAX_)+
    dynastyRankInt_(person.military,DYNASTY_ABILITY_SAFE_MAX_),name:person.name,civil:person.civil,military:person.military}))
    .sort((a,b)=>b.value-a.value);
  const former=(game.emperorHistory||[]).slice().sort((a,b)=>Number(b.reignYears||0)-Number(a.reignYears||0))[0];
  const reign=Number(former?.reignYears||0)>Number(game.year||0)
    ?{value:former.reignYears,emperorName:former.name,gameId:former.gameId}:{value:game.year,emperorName:game.playerName,gameId:game.gameId};
  const topMinister=Number(game.statsHistory?.maxMinister?.score||0)>Number(ministers[0]?.value||0)
    ?{value:game.statsHistory.maxMinister.score,name:game.statsHistory.maxMinister.name}:ministers[0]||{value:0};
  const topChild=Number(game.statsHistory?.maxChild?.score||0)>Number(children[0]?.value||0)
    ?{value:game.statsHistory.maxChild.score,name:game.statsHistory.maxChild.name}:children[0]||{value:0};
  const countries=Object.keys(DYNASTY_FOREIGN_STAGES).filter(id=>game.expedition?.A?.countries?.[id]?.completionClaimed);
  const stages=Object.entries(DYNASTY_FOREIGN_STAGES).flatMap(([id,total])=>
    Array.from({length:Math.min(total,dynastyRankInt_(game.expedition?.A?.countries?.[id]?.cleared,total))},
      (_,index)=>id+':'+(index+1)));
  const owner=(game.emperorHistory||[]).find(item=>item.gameId===game.unificationGameId);
  const first=game.unificationDynastyYear&&!game.unificationAttributionUnknown
    ?{value:game.unificationDynastyYear,emperorGameId:game.unificationGameId,
      emperorName:game.unificationGameId===game.gameId?game.playerName:owner?.name||''}:null;
  const raw={version:1,dynastyId,mode,campaignRulesVersion:game.campaignVersion,
    dynastyName:game.dynastyName||
    ((game.emperorHistory||[])[0]?.eraName||game.eraName||'大清')+'王朝',
    emperorName:game.playerName,emperorNames:[...(game.emperorHistory||[]).map(item=>item.name),game.playerName],
    eraName:game.eraName,gameId:game.gameId,dynastyYears:year,
    challengeConfig:game.challengeConfig,challengePoints:mode==='challenge'?challengePoints_(normalizeChallengeConfig_(game.challengeConfig)):0,
    firstUnification:first,treasury:{value:Math.max(Number(game.treasury)||0,Number(game.statsHistory?.maxTreasury)||0)},
    minister:topMinister,child:topChild,reign,foreign:{countries,stages},
    endless:{value:game.expedition?.B?.highestCleared||0},
    merit:{A:game.expedition?.warMerit?.A||0,B:game.expedition?.warMerit?.B||0,C:game.expedition?.warMerit?.C||0},
    challenge:mode==='challenge'?{totalStages:Number(game.campaignVersion)===1?25:10,
      progress:Number(game.campaignVersion)===1
        ?Object.values(game.campaignProgress||{}).reduce((sum,item)=>sum+(item?.cleared?.length||0),0)
        :(game.conqueredEnemies||[]).length,
      population:game.population,army:game.army,stability:game.stability,tech:(game.unlockedTechs||[]).length}:{},
    source:'cloud-save'};
  return dynastyRankNormalize_(raw);
}
function dynastyRankReconcileCloud_(sheet) {
  const index=sheet.getParent().getSheetByName('玩家雲端存檔');
  const report={indexRows:0,imported:0,unreadable:0,linkedLegacyRows:0};
  if(!index||index.getLastRow()<2)return report;
  const oldRows=dynastyRankRead_(sheet),byId=new Map(oldRows.map(item=>[item.record.dynastyId,item]));
  const links=new Map();
  index.getRange(2,1,index.getLastRow()-1,15).getValues().forEach(row=>{
    if(!row[3]||!row[8])return;
    report.indexRows++;
    try{
      const file=DriveApp.getFileById(String(row[3]));
      if(file.isTrashed())throw new Error('trashed');
      const stored=JSON.parse(file.getBlob().getDataAsString('UTF-8'));
      const payload=stored.cloudSaveFormat===1?stored.payload:stored;
      const game=payload?.gameState;
      if(!game||String(game.gameId)!==String(row[8])||
        (stored.cloudSaveFormat===1&&(String(stored.userId)!==String(row[0])||
          String(stored.dynastyId)!==String(game.dynastyId))))throw new Error('index mismatch');
      const candidate=dynastyRankFromCloudGame_(game);
      if(!candidate)throw new Error('missing game');
      const previous=byId.get(candidate.dynastyId);
      const merged=previous?dynastyRankMerge_(previous.record,candidate):candidate;
      byId.set(candidate.dynastyId,{index:previous?.index||null,record:merged});
      [game.gameId,...(game.emperorHistory||[]).map(item=>item.gameId)].filter(Boolean)
        .forEach(id=>links.set(String(id),{dynastyId:candidate.dynastyId,mode:candidate.mode}));
      report.imported++;
    }catch(error){report.unreadable++;}
  });
  const challenge=sheet.getParent().getSheetByName(QING_CHALLENGE_SHEET_NAME);
  const challengeIds=new Set(challenge&&challenge.getLastRow()>1?
    challenge.getRange(2,1,challenge.getLastRow()-1,1).getValues().map(row=>String(row[0])):[]);
  [[QING_SHEET_NAME,QING_HEADERS,'standard'],[QING_CHALLENGE_SHEET_NAME,QING_CHALLENGE_HEADERS,'challenge']]
    .forEach(([name,headers,mode])=>{
      const source=sheet.getParent().getSheetByName(name);
      if(!source||source.getLastRow()<2)return;
      source.getRange(2,1,source.getLastRow()-1,headers.length).getValues().forEach(row=>{
        if(row[headers.indexOf('dynastyId')]||mode==='standard'&&challengeIds.has(String(row[0])))return;
        const link=links.get(String(row[0]||''));
        if(!link||link.mode!==mode)return;
        const patched=[...row];patched[headers.indexOf('dynastyId')]=link.dynastyId;
        const candidate=dynastyRankLegacy_(patched,headers,mode);
        if(!candidate)return;
        const previous=byId.get(link.dynastyId);
        byId.set(link.dynastyId,{index:previous?.index||null,
          record:previous?dynastyRankMerge_(previous.record,candidate):candidate});
        report.linkedLegacyRows++;
      });
    });
  [...byId.values()].forEach(item=>{
    const row=dynastyRankRow_(item.record);
    if(item.index)sheet.getRange(item.index,1,1,row.length).setValues([row]);
    else sheet.appendRow(row);
  });
  SpreadsheetApp.flush();
  return report;
}
function dynastyRankEnsureMigrated_(sheet) {
  const props=PropertiesService.getScriptProperties();
  if(props.getProperty(DYNASTY_RANK_MIGRATION_KEY)==='done')return;
  const book=sheet.getParent();
  [QING_SHEET_NAME,QING_CHALLENGE_SHEET_NAME,QING_EXPEDITION_SHEET_NAME].forEach(name=>dynastyRankBackup_(book,name));
  const archive=book.getSheetByName(DYNASTY_RANK_ARCHIVE)||book.insertSheet(DYNASTY_RANK_ARCHIVE);
  if(archive.getLastRow()===0)archive.appendRow(['sourceSheet','sourceRow','reason']);
  const records=dynastyRankRead_(sheet),byId=new Map(records.map(entry=>[entry.record.dynastyId,entry]));
  const challengeSheet=book.getSheetByName(QING_CHALLENGE_SHEET_NAME);
  const challengeRows=challengeSheet.getLastRow()>1?challengeSheet.getRange(2,1,challengeSheet.getLastRow()-1,QING_CHALLENGE_HEADERS.length).getValues():[];
  const challengeGameIds=new Set(challengeRows.map(row=>String(row[0]||'')));
  const sources=[[QING_SHEET_NAME,QING_HEADERS,'standard'],[QING_CHALLENGE_SHEET_NAME,QING_CHALLENGE_HEADERS,'challenge']];
  const unresolved=[],report={sourceRows:0,existingDynasties:byId.size,mergedRows:0,
    unidentifiedRows:0,conflicts:0,expeditionRows:0};
  sources.forEach(([name,headers,mode])=>{
    const legacy=book.getSheetByName(name),last=legacy.getLastRow();
    if(last<2)return;
    legacy.getRange(2,1,last-1,headers.length).getValues().forEach((row,index)=>{
      report.sourceRows++;
      if(mode==='standard'&&challengeGameIds.has(String(row[0]||'')))return;
      const candidate=dynastyRankLegacy_(row,headers,mode);
      if(!candidate){report.unidentifiedRows++;unresolved.push([name,index+2,'缺少有效王朝 ID 或必要資料']);return;}
      const previous=byId.get(candidate.dynastyId);
      if(previous&&previous.record.mode!==mode){report.conflicts++;unresolved.push([name,index+2,'同一王朝出現在不同模式']);return;}
      const merged=previous?dynastyRankMerge_(previous.record,candidate):candidate;
      byId.set(candidate.dynastyId,{index:previous?.index||null,record:merged});
      if(previous)report.mergedRows++;
    });
  });
  const expedition=book.getSheetByName(QING_EXPEDITION_SHEET_NAME);
  report.expeditionRows=Math.max(0,expedition.getLastRow()-1);
  if(report.expeditionRows)expedition.getRange(2,1,report.expeditionRows,QING_EXPEDITION_HEADERS.length)
    .getValues().forEach((row,index)=>{
      const item=Object.fromEntries(QING_EXPEDITION_HEADERS.map((key,column)=>[key,row[column]]));
      // v1 是實際值；v2 是更新後增量，只能從完整存檔或可核對基準還原。
      if(Number(item.rulesVersion)!==1)return;
      const id=dynastyRankText_(item.dynastyId,120),mode=item.gameMode==='challenge'?'challenge':'standard';
      const previous=byId.get(id);
      if(!id||!previous||previous.record.mode!==mode){
        report.unidentifiedRows++;unresolved.push([QING_EXPEDITION_SHEET_NAME,index+2,'遠征紀錄缺少可核對的王朝主紀錄']);return;
      }
      const record=previous.record;
      const highest=dynastyRankInt_(item.highestCleared,Number.MAX_SAFE_INTEGER-2);
      if(highest>record.endless.value)record.endless={value:highest,at:dynastyRankTime_(item.timestamp),estimated:true};
      const b=dynastyRankInt_(item.merit,1e12),total=dynastyRankInt_(item.totalMerit||item.merit,1e12);
      record.merit.B=Math.max(record.merit.B,b);
      record.merit.legacyUnsplit=Math.max(record.merit.legacyUnsplit||0,total);
      record.merit.total=Math.max(record.merit.A+record.merit.B+record.merit.C,record.merit.legacyUnsplit);
      record.merit.at=record.merit.at||dynastyRankTime_(item.timestamp);
      byId.set(id,previous);
      report.mergedRows++;
    });
  [...byId.values()].forEach(entry=>{
    const row=dynastyRankRow_(entry.record);
    if(entry.index)sheet.getRange(entry.index,1,1,row.length).setValues([row]);
    else sheet.appendRow(row);
  });
  if(unresolved.length){
    const prior=archive.getLastRow()>1?new Set(archive.getRange(2,1,archive.getLastRow()-1,2).getValues().map(row=>row.join(':'))):new Set();
    const fresh=unresolved.filter(row=>!prior.has(row.slice(0,2).join(':')));
    if(fresh.length)archive.getRange(archive.getLastRow()+1,1,fresh.length,3).setValues(fresh);
  }
  report.cloud=dynastyRankReconcileCloud_(sheet);
  report.finalDynasties=Math.max(0,sheet.getLastRow()-1);
  SpreadsheetApp.flush();
  props.setProperty(DYNASTY_RANK_REPORT_KEY,JSON.stringify(report));
  props.setProperty(DYNASTY_RANK_MIGRATION_KEY,'done');
  console.log('王朝榜遷移報告：'+JSON.stringify(report));
}
function dynastyRankBackfillCampaignRules_(sheet) {
  const props=PropertiesService.getScriptProperties();
  if(props.getProperty(DYNASTY_RANK_RULES_BACKFILL_KEY)==='done')return;
  const book=sheet.getParent(),verified=new Map();
  [[QING_SHEET_NAME,QING_HEADERS,'standard'],[QING_CHALLENGE_SHEET_NAME,QING_CHALLENGE_HEADERS,'challenge']]
    .forEach(([name,headers,mode])=>{
      const source=book.getSheetByName(name);
      if(!source||source.getLastRow()<2)return;
      const idColumn=headers.indexOf('dynastyId'),ruleColumn=headers.indexOf('campaignRulesVersion');
      if(idColumn<0||ruleColumn<0)return;
      source.getRange(2,1,source.getLastRow()-1,headers.length).getValues().forEach(row=>{
        const id=String(row[idColumn]||'');
        if(!id)return;
        const rule=dynastyRankCampaignRules_({dynastyId:id,mode,campaignRulesVersion:row[ruleColumn]});
        if(rule===null)return;
        const key=mode+':'+id;
        if(!verified.has(key))verified.set(key,rule);
        else if(verified.get(key)!==rule)verified.set(key,null);
      });
    });
  const changes=dynastyRankRead_(sheet).filter(entry=>entry.record.campaignRulesVersion===null&&
    verified.get(entry.record.mode+':'+entry.record.dynastyId)!=null);
  if(changes.length)dynastyRankBackup_(book,DYNASTY_RANK_SHEET);
  changes.forEach(entry=>{
    const row=dynastyRankRow_({...entry.record,
      campaignRulesVersion:verified.get(entry.record.mode+':'+entry.record.dynastyId)});
    row[row.length-1]=entry.updatedAt;
    sheet.getRange(entry.index,1,1,row.length).setValues([row]);
  });
  if(changes.length)SpreadsheetApp.flush();
  props.setProperty(DYNASTY_RANK_RULES_BACKFILL_KEY,'done');
}
function migrateDynastyLeaderboard_() {
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    const sheet=dynastyRankSheet_();
    dynastyRankEnsureMigrated_(sheet);
    dynastyRankBackfillCampaignRules_(sheet);
    const cloud=dynastyRankReconcileCloud_(sheet);
    const report=JSON.parse(PropertiesService.getScriptProperties().getProperty(DYNASTY_RANK_REPORT_KEY)||'{}');
    return {ok:true,dynasties:Math.max(0,sheet.getLastRow()-1),archiveRows:
      Math.max(0,(sheet.getParent().getSheetByName(DYNASTY_RANK_ARCHIVE)?.getLastRow()||1)-1),
      report:{...report,cloud}};
  }catch(error){return {ok:false,error:String(error.message||error)};}
  finally{lock.releaseLock();}
}
function submitDynastyLeaderboardScore(input) {
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    if(!qingAttemptCheckRank_(input?.dynastyId,input?.rankProof))
      throw new Error('此存檔與王朝挑戰紀錄不符；歷史分支仍可遊玩，但不能提交新的公開排行成績。');
    const incoming=dynastyRankNormalize_(input),sheet=dynastyRankSheet_();
    dynastyRankEnsureMigrated_(sheet);
    dynastyRankBackfillCampaignRules_(sheet);
    const rows=dynastyRankRead_(sheet),old=rows.find(entry=>entry.record.dynastyId===incoming.dynastyId);
    if(incoming.mode==='challenge'&&!incoming.challengeResult.at&&incoming.source!=='recovered-save')
      incoming.challengeResult.at=Date.now();
    const merged=old?dynastyRankMerge_(old.record,incoming):incoming;
    if(old&&JSON.stringify(old.record)===JSON.stringify(merged))return {ok:true,updated:false};
    const row=dynastyRankRow_(merged);
    if(old)sheet.getRange(old.index,1,1,row.length).setValues([row]);
    else sheet.appendRow(row);
    SpreadsheetApp.flush();
    return {ok:true,updated:true};
  }catch(error){console.error('submitDynastyLeaderboardScore: '+error);return {ok:false,error:String(error.message||error)};}
  finally{lock.releaseLock();}
}
function dynastyRankValue_(record,metric) {
  if(metric==='UNITY')return record.firstUnification?.value||0;
  if(metric==='TREASURY')return record.treasury.value;
  if(metric==='MINISTER')return record.minister.value;
  if(metric==='CHILD')return record.child.value;
  if(metric==='REIGN')return record.reign.value;
  if(metric==='FOREIGN')return record.foreign.countries.length;
  if(metric==='ENDLESS')return record.endless.value;
  if(metric==='MERIT')return record.merit.total;
  return record.challengeResult.score;
}
function dynastyRankAchievedAt_(record,metric) {
  const source={UNITY:record.firstUnification,TREASURY:record.treasury,MINISTER:record.minister,
    CHILD:record.child,REIGN:record.reign,FOREIGN:record.foreign,ENDLESS:record.endless,
    MERIT:record.merit,CHALLENGE:record.challengeResult}[metric];
  return source?.at||Number.MAX_SAFE_INTEGER;
}
function dynastyRankReadyForRead_() {
  const props=PropertiesService.getScriptProperties();
  if(props.getProperty(DYNASTY_RANK_MIGRATION_KEY)==='done'&&
    props.getProperty(DYNASTY_RANK_RULES_BACKFILL_KEY)==='done')
    return dynastyRankSheet_();
  // Only the first read may migrate old sheets; normal reads do not wait behind score submissions.
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    const sheet=dynastyRankSheet_();dynastyRankEnsureMigrated_(sheet);
    dynastyRankBackfillCampaignRules_(sheet);
    return sheet;
  }finally{lock.releaseLock();}
}
function getDynastyLeaderboard(mode,metric,search,dynastyId) {
  try{
    const selectedMode=mode==='challenge'?'challenge':'standard';
    const selectedMetric=DYNASTY_RANK_METRICS.includes(metric)?metric:'UNITY';
    if(selectedMetric==='CHALLENGE'&&selectedMode!=='challenge')throw new Error('此榜僅限挑戰模式');
    const sheet=dynastyRankReadyForRead_();
    const stored=dynastyRankRead_(sheet);
    const all=stored.map(item=>item.record).filter(item=>item.mode===selectedMode&&
      item.campaignRulesVersion===1&&
      (dynastyRankValue_(item,selectedMetric)>0||selectedMetric==='FOREIGN'&&item.foreign.stages.length>0));
    all.sort((a,b)=>{
      const primary=dynastyRankValue_(a,selectedMetric)-dynastyRankValue_(b,selectedMetric);
      if(primary)return selectedMetric==='UNITY'?primary:-primary;
      if(selectedMetric==='FOREIGN'){
        const stages=b.foreign.stages.length-a.foreign.stages.length;
        if(stages)return stages;
      }
      return dynastyRankAchievedAt_(a,selectedMetric)-dynastyRankAchievedAt_(b,selectedMetric)||
        a.dynastyId.localeCompare(b.dynastyId);
    });
    const ranked=all.map((record,index)=>({rank:index+1,record:dynastyRankPublic_(record)}));
    const query=dynastyRankText_(search,80).toLocaleLowerCase();
    const matches=query?ranked.filter(item=>[item.record.dynastyName,item.record.emperorName,
      item.record.eraName,...(item.record.emperorNames||[]),item.record.firstUnification?.emperorName,
      item.record.minister?.emperorName,item.record.child?.emperorName,item.record.reign?.emperorName]
      .some(value=>String(value||'').toLocaleLowerCase().includes(query))):ranked.slice(0,20);
    const mine=ranked.find(item=>item.record.dynastyId===String(dynastyId||''))||null;
    const updatedAt=stored.reduce((latest,item)=>Math.max(latest,item.updatedAt),0);
    return {ok:true,data:matches,mine,total:ranked.length,updatedAt};
  }catch(error){console.error('getDynastyLeaderboard: '+error);return {ok:false,error:String(error.message||error),data:[],mine:null};}
}
function getDynastyLeaderboardAvatar(dynastyId) {
  try{
    const id=dynastyRankText_(dynastyId,120);
    if(!/^dynasty_[A-Za-z0-9_-]{3,112}$/.test(id))throw new Error('王朝編號格式錯誤');
    const entry=dynastyRankRead_(dynastyRankReadyForRead_()).find(item=>
      item.record.dynastyId===id&&item.record.campaignRulesVersion===1);
    if(!entry)return {ok:false,error:'找不到王朝紀錄'};
    const avatar=normalizeLeaderboardAvatar_(entry.record.avatarKind,entry.record.avatarValue);
    return {ok:true,kind:avatar.avatarKind,value:avatar.avatarValue};
  }catch(error){return {ok:false,error:String(error.message||error)};}
}
