import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { transformSync } from '@babel/core';
import presetReact from '@babel/preset-react';
import BabelStandalone from '@babel/standalone';
import { generateSharedRulesFragment } from './shared-rules-generator.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const assert = (condition, message) => { if (!condition) throw new Error(message); };

const packageJson = JSON.parse(read('package.json'));
const packageLock = JSON.parse(read('package-lock.json'));
const gameVersion = `v${packageJson.version}`;
const clientVersion = read('ClientVersion.html').match(/const APP_VERSION\s*=\s*["']([^"']+)["']/)?.[1];
const manifest = JSON.parse(read('assets/characters/manifest.json'));
const audioManifest = JSON.parse(read('assets/audio/manifest.json'));
assert(/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(packageJson.version), 'package.json version must be valid semver');
assert(packageLock.version === packageJson.version && packageLock.packages?.['']?.version === packageJson.version,
  'package-lock.json release version must match package.json');
assert(clientVersion === gameVersion, `ClientVersion version ${clientVersion || '(missing)'} does not match package ${gameVersion}`);
assert(read('Index.html').includes("include('ClientVersion')"), 'GAS and Pages must include the generated game version');
const releaseNotes = read('ClientContent.html');
assert(releaseNotes.match(/PALACE_RELEASE_NOTES\s*=\s*\[\s*\{version:'([^']+)'/)?.[1] === gameVersion,
  'the newest release note must match the game version');
for (const publishedVersion of ['v1.7.14', 'v1.7.12', 'v1.7.11', 'v1.7.10']) {
  assert(releaseNotes.includes(`{version:'${publishedVersion}'`), `${publishedVersion} release history is missing`);
}
assert(/^v\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(manifest.version) && manifest.status === 'PRODUCTION',
  'character manifest must have a valid production asset version');
assert(audioManifest.version === 'v1.5.4' && audioManifest.status === 'PRODUCTION', 'audio manifest is not production v1.5.4');
assert(/const QING_SAVE_KEY\s*=\s*'qing_saveData'/.test(read('ClientShell.html')), 'production save key is missing');
assert(read('Index.html').includes('https://unpkg.com/@babel/standalone@7.28.5/babel.min.js'), 'source preview Babel version must stay pinned to 7.28.5');
assert(read('ImageBeta.html').includes('const BETA_IMAGE_BASE=String(globalThis.QING_IMAGE_BETA_ASSET_BASE || "https://'), 'production image base must use the GAS-safe single-line literal');
assert(read('ClientPreferences.html').includes('const PALACE_AUDIO_BASE=String(globalThis.QING_AUDIO_ASSET_BASE || "https://'), 'production audio base must use the GAS-safe single-line literal');
assert(read('ClientPreferences.html').includes("const PALACE_AUDIO_REVISION='v1.5.4'")&&
  read('ClientPreferences.html').includes('const PALACE_MUSIC_DUCK_GAIN=.45')&&
  read('ClientPreferences.html').includes('const PALACE_CUE_ATTACK_MS=100'),
  'production audio revision, ducking, or cue attack is missing');
assert(read('scripts/build-beta-preview.mjs').includes('window.QING_AUDIO_ASSET_BASE="/assets/audio/"'), 'beta preview must use local audio assets');
assert(read('scripts/build-beta-preview.mjs').includes('window.QING_CITY_ASSET_BASE="/assets/cities/"'), 'beta preview must use local city assets');
assert(read('scripts/build-beta-preview.mjs').includes('window.QING_FOREIGN_ASSET_BASE="/assets/foreign/"')&&
  read('.github/workflows/deploy-character-pages.yml').includes('cp assets/foreign/*.webp _site/assets/foreign/'),
  'foreign nation artwork must be served in preview and published alongside the game assets');
assert(!read('AppWarAndMain.html').includes("bg-[url('https://"), 'external background URLs must not be embedded in JSX utility classes');
assert(read('AppWarAndMain.html').includes('game-main-surface flex-1') && read('Styles.html').includes('.game-main-surface {'), 'main background must use the GAS-safe CSS class');
assert(read('ClientPreferences.html').includes('root.dataset.palaceTextScale=String(preferences.textScale)')&&
  read('Styles.html').includes(':root[data-palace-text-scale="100"] .qing-game-side-ads')&&
  read('Styles.html').includes(':root[data-palace-text-scale="100"] .qing-adsense-bottom { display:none; }')&&
  read('ClientRewardAds.html').includes("document.documentElement.dataset.palaceTextScale === '100'")&&
  read('ClientRewardAds.html').includes("!root.querySelector('.fixed.inset-0')")&&
  read('ClientRewardAds.html').includes("document.visibilityState !== 'visible'")&&
  read('AppWarAndMain.html').includes("WAR:'天下征伐'")&&
  read('AppWarAndMain.html').includes("WORKS:'科技研發'")&&
  read('ClientRewardAds.html').includes('QING_DISPLAY_AD_MIN_LIFETIME_MS = 60000')&&
  read('ClientRewardAds.html').includes('QING_DISPLAY_AD_TIMEOUT_MS = 30000')&&
  !read('ClientRewardAds.html').includes('}, 12000)'),
  'font scaling must switch wide side ads to the in-flow bottom placement');
assert(read('AppWarAndMain.html').includes("currentView === 'THRONE'?'game-main-throne-scroll':''")&&
  read('Styles.html').includes('#root .game-main-surface.game-main-throne-scroll { overflow-x:hidden; overflow-y:auto')&&
  read('Styles.html').includes('.throne-columns { grid-template-columns:repeat(3,minmax(0,1fr)); min-height:100%; height:auto; overflow:visible; }'),
  'throne view must keep a single reliable desktop scroll owner');
assert(read('Styles.html').includes('--palace-dark-page:#080a0d')&&
  read('Styles.html').includes(':root[data-palace-theme="dark"] #root .game-app-shell')&&
  read('Styles.html').includes(':root[data-palace-theme="dark"] #root :is(input:not([type="range"]'),
  'complete graphite dark theme overrides are missing');
assert(read('AppWarAndMain.html').includes("onClick={()=>setShowCloudPanel(true)}") && read('AppWarAndMain.html').includes("cloudSessionChecking?'雲端核對中…':currentSaveLocation")&&read('AppWarAndMain.html').includes('cloudSyncUi.label'), 'in-game cloud slot button or sync status is missing');
assert(read('AppWarAndMain.html').includes('appBooting&&<AppLoadingScreen message={appBootStatus}/>') && !read('AppWarAndMain.html').includes('appBooting||cloudSessionChecking'), 'cloud session checks must not trigger the full-screen loader');
assert(read('AppWarAndMain.html').includes("cloudSessionChecking?'雲端核對中…'"), 'cloud session check needs a non-blocking status indicator');
assert(read('AppState.html').includes('const bootRequiresCloudCheck=!!initialCloudBinding||!!initialCloudDraft')&&
  read('AppState.html').includes('useState(bootRequiresCloudCheck)')&&read('AppState.html').includes('雲端回應較慢'),
  'guest boot bypass or staged cloud-loading status is missing');
const shellSource=read('ClientShell.html');
const startStyles=read('Styles.html');
assert(shellSource.includes("['/about#official-trailer','宣傳影片']")&&
  read('pages/site-content.mjs').includes("videoId: 'I1d5cLRETC4'")&&
  read('pages/site-content.mjs').includes('www.youtube-nocookie.com/embed/')&&
  read('pages/site.css').includes('.trailer-player {'),
  'official trailer must remain Pages-only, responsive, and click-to-load');
assert(shellSource.includes('start-screen-layout')&&shellSource.includes('start-screen-profile')&&shellSource.includes('start-screen-actions'), 'responsive start screen structure is missing');
assert(startStyles.includes('grid-template-columns:minmax(0,1.15fr) minmax(340px,.85fr)')&&startStyles.includes('.start-screen-profile .emperor-avatar-options { grid-template-columns:repeat(2'), 'desktop start screen columns or 2x2 avatar grid are missing');
assert(startStyles.includes('@media(max-width:1023px)')&&startStyles.includes('.start-screen-layout { grid-template-columns:1fr; }')&&startStyles.includes('@media(max-width:639px)'), 'tablet or mobile start screen fallback is missing');
assert(shellSource.includes('<div className="start-screen-scroll text-left" role="region" aria-label="新遊戲設定" tabIndex={0}>\n                      <fieldset disabled={cloudBusy||!!cloudDraft} className="start-screen-fields">')&&
  shellSource.includes('</fieldset>\n                      </div>\n                      <div className="start-screen-actions">')&&
  startStyles.includes('.start-screen-scroll { min-height:0; flex:1 1 auto; overflow-x:hidden; overflow-y:auto')&&
  startStyles.includes('.start-screen-fields { min-width:0; margin:0; padding:0; border:0; }')&&
  startStyles.includes('.start-challenge-panel { overflow:visible; }')&&
  !startStyles.includes('.start-challenge-panel { max-height:')&&
  !startStyles.includes('.start-screen-actions { position:relative; z-index:2;'),
  'challenge options must scroll in the start form without being covered by the action row');
assert(startStyles.includes('scroll-padding-bottom:24px')&&startStyles.includes('background:#7f1d1d')&&
  startStyles.includes('@media(min-width:1024px) and (max-height:900px)')&&startStyles.includes('max-width:140px'),
  'start screen avatar upload must remain visible above the fixed action area');
assert(shellSource.includes('25關戰役制')&&!shellSource.includes('onClick={()=>setCampaignVersion(0)}')&&
  shellSource.includes('campaignVersion:CAMPAIGN_RULES_VERSION')&&
  read('AppState.html').includes('const campaignVersion=CAMPAIGN_RULES_VERSION;'),
  'new games must use 25 stages while loaded classic saves keep their rules');
assert(read('AppWarAndMain.html').includes("currentView === 'WAR' && CampaignWarView()")&&read('AppWarAndMain.html').includes('const campaignMode=usesCampaignRules(gameState);'), 'regional war screen does not honor the locked rules version');
assert(read('AppState.html').includes("const syncCloudNow = async () =>")&&
  read('AppState.html').includes("showMessage(`雲端槽位 ${cloudSlot} 同步完成`,'success')")&&
  read('AppModals.html').includes("onClick={syncCloudNow}")&&read('AppModals.html').includes("manualCloudSyncing?'同步中…':'立即同步'"),
  'manual cloud sync progress or success feedback is missing');
assert(read('AppGovernment.html').includes("{id:'investigation',label:'待調查',cases:investigationCases}")&&
  read('AppGovernment.html').includes("{id:'judgment',label:'待裁決',cases:judgmentCases}")&&
  read('AppGovernment.html').includes("{id:'completed',label:'已完成',cases:completedCases}")&&
  read('AppGovernment.html').includes("const completedStatuses=['lenient','convicted','convicted_no_rate','wrongful','cleared']"),
  'corruption case classification tabs or final statuses are missing');
assert(read('AppWarAndMain.html').includes('待調查 {(gameState.corruptionCases||[])')&&
  read('AppWarAndMain.html').includes("待裁決 {(gameState.corruptionCases||[]).filter(c=>c.status==='evidence').length}"),
  'throne corruption counts are not separated');
assert(read('ClientContent.html').includes("version:'v1.7.3'")&&read('ClientContent.html').includes("version:'v1.7.1'")&&read('ClientContent.html').includes("version:'v1.7.0'")&&read('ClientContent.html').includes("version:'v1.6.13'")&&read('ClientContent.html').includes("version:'v1.6.12'")&&read('ClientContent.html').includes("version:'v1.6.11'")&&read('ClientContent.html').includes("version:'v1.6.10'")&&read('ClientContent.html').includes("version:'v1.6.9'")&&
  read('ClientContent.html').includes('【官員書院與進修】')&&
  read('ClientContent.html').includes('五類科技樹全面重製')&&read('ClientContent.html').includes('工部 - 五類科技樹')&&
  read('ClientContent.html').includes('【新版特殊武將技能】'),
  'v1.6.9 release notes or gameplay manual updates are missing');
assert(read('ClientContent.html').includes('【遠征司】')&&read('ClientContent.html').includes('【域外藩屬朝貢】'),
  'expedition gameplay manual updates are missing');
assert(read('ClientContent.html').includes('【天災治理費與分期】')&&read('ClientContent.html').includes('商路與稅收銀損依人口倍率'),
  'disaster and border balance rules must appear in the game manual');
assert(read('ClientContent.html').includes('【城市四級景觀】')&&read('AppRoyal.html').includes('appointments={preferences.cityImageSize===\'medium\'?appointmentControls:null}')&&
  read('Index.html').includes("include('ClientCityImages')")&&read('Styles.html').includes('prefers-reduced-motion:reduce'),
  'city image UI, tutorial, or reduced-motion treatment is missing');
assert(read('Styles.html').includes('@container (min-width:400px)')&&read('Styles.html').includes('@container (min-width:300px)')&&
  read('Styles.html').includes('grid-template-areas:\'summary summary\' \'art appointments\' \'controls controls\'')&&
  read('Styles.html').includes('grid-template-areas:\'art summary\' \'art controls\'')&&
  read('ClientCityImages.html').includes('size===\'medium\'&&appointments&&<div className="city-tier-appointments">')&&
  read('ClientCityImages.html').includes('<div className="city-tier-controls">{children}</div>')&&
  read('AppRoyal.html').includes("preferences.cityImageSize!=='medium'&&appointmentControls"),
  'only medium city cards should move appointments beside the image and construction below');
assert(read('AppState.html').includes("synced:{label:'資料已同步'")&&
  read('AppModals.html').includes('以本機進度覆蓋雲端')&&read('AppModals.html').includes('下載本機備份是選用匯出'),
  'cloud save status, overwrite action, or button explanation is missing');
assert(read('AppModals.html').includes('原連結槽位・待核對')&&read('AppModals.html').includes('{active&&<span')&&
  read('AppModals.html').includes("cloudGuard.type==='sync'&&cloudToken?")&&read('AppModals.html').includes("cloudGuard.type==='conflict'&&overwriteTarget?"),
  'cloud slot status must distinguish verified and original bindings and explain available actions');
assert(read('AppState.html').includes('if(feedbackTimerRef.current)clearTimeout(feedbackTimerRef.current)')&&
  read('AppState.html').includes("type==='success'?3000:type==='error'?8000:5000")&&
  read('AppModals.html').includes('onClick={dismissFeedback}'), 'feedback must auto-close by type and clear stale timers');
assert(read('AppWarAndMain.html').includes('const attackBlockReason=')&&read('AppWarAndMain.html').includes('銀兩還差')&&
  read('AppWarAndMain.html').includes('體力還差')&&read('AppWarAndMain.html').includes('disabled={!!attackBlockReason}')&&
  read('AppState.html').includes('const yearEndPendingItems=')&&read('AppModals.html').includes('年結前待辦'),
  'attack preconditions or year-end checklist is missing');
assert(read('AppState.html').includes('const throneNotificationKeys=')&&read('AppState.html').includes('seenThroneNotificationsRef.current.has(key)')&&
  read('AppModals.html').includes('const ThroneNotificationsPanel = () =>')&&read('AppModals.html').includes('aria-expanded={vacantPostsExpanded}')&&
  read('AppWarAndMain.html').includes('<ThroneNotificationsPanel />')&&
  !read('AppWarAndMain.html').includes('aria-label="年結前待辦"'),
  'unified bell notifications or auto expansion is missing');
assert(read('AppGovernment.html').includes('const courtTabs=')&&read('AppGovernment.html').includes('{courtTabs}')&&
  read('AppGovernment.html').includes('role="tablist" aria-label="上朝政務分頁"')&&
  !read('AppGovernment.html').includes('<b className="text-red-950">政務奏摺</b>')&&
  read('ClientContent.html').includes('【朝堂通知與年結待辦】')&&read('ClientContent.html').includes('【上朝分頁】'),
  'shared court tabs or gameplay help is missing');
assert(read('AppState.html').includes("thirdLabel:'下載備份（選用）'")&&read('AppState.html').includes("{label:'保留網頁進度並同步',value:'local'}")&&
  read('AppState.html').includes("{label:'讀取雲端進度',value:'cloud'}")&&read('AppState.html').includes('compareLocalAndCloudProgress(slotRecord)')&&
  !read('AppState.html').includes('請確認備份已下載'), 'cloud loading must compare both snapshots and allow either one without forcing a backup');
assert(read('AppWarAndMain.html').includes('blockingLoadMessage&&<AppLoadingScreen')&&read('ClientShell.html').includes('正在讀取並驗證備份檔')&&
  read('AppWarAndMain.html').includes('replacingCloudSlot={!!pendingCloudReplace}'), 'save loading overlay or same-slot restart flow is missing');
assert(read('AppState.html').includes('rankedLocalAttempt(state,actionKey,deployment,rollCount)')&&
  read('AppState.html').includes('rankedAttemptPendingRef.current=true')&&
  read('AppModals.html').includes('戰鬥排行紀錄：')&&
  read('AppWarAndMain.html').includes('戰果無法顯示：')&&
  read('AppModals.html').includes('{saveModeLabel(slot)}')&&
  read('CodeSave.js').includes("gameMode: g.gameMode === 'challenge'"),
  'instant battle, visible recapture errors or save mode summaries are missing');
assert(read('AppState.html').includes("title:'核對王朝進度'")&&
  read('AppState.html').includes('progressCards:cloudSwitchCards(loaded),warning:cloudSwitchWarning()')&&
  read('ClientShell.html').includes('progressActions[index]')&&
  read('ClientShell.html').includes('sm:grid-cols-2')&&read('ClientShell.html').includes('最後存檔：'),
  'same-dynasty comparison must show responsive save time and gameplay progress cards');
assert(read('CodeSave.js').includes('campaignRulesVersion: qcsCampaignRulesVersion_(g)')&&read('CodeSave.js').includes('QCS_CAMPAIGN_RULES_INTRODUCED_AT_'), 'cloud slot summary does not apply the legacy dynasty war-rules migration');
const stateSource=read('AppState.html'),warSource=read('AppWarAndMain.html');
const comparisonStart=stateSource.indexOf('        const cloudSwitchCards=');
const comparisonEnd=stateSource.indexOf('        const loadCloudSlot =',comparisonStart);
assert(comparisonStart>=0&&comparisonEnd>comparisonStart,'cloud progress comparison helper is missing');
let comparisonSavedAt=200000;
const comparisonContext={
  cloudBindingRef:{current:{revision:2,dirty:true,clockOffsetMs:0}},cloudDirtyRef:{current:true},
  cloudSyncPhase:'unsynced',isGameStarted:true,cloudBindingMatches:()=>true,
  readAutoSave:()=>({savedAt:comparisonSavedAt}),
  saveModeLabel:state=>state.gameMode==='challenge'?'🔥 挑戰模式':'👑 一般模式',
  saveProgressSummary:()=>({dynastyYear:8,army:90,provinceCount:5,domesticCleared:12,domesticTotal:25,
    expeditionCountries:1,expeditionCountryTotal:10,endlessHighest:20}),
  gameState:{eraName:'本機朝',year:8,playerName:'本機帝',treasury:600}
};
vm.createContext(comparisonContext);
vm.runInContext(`${stateSource.slice(comparisonStart,comparisonEnd)}\nglobalThis.__compare=compareLocalAndCloudProgress;globalThis.__warning=cloudSwitchWarning;`,comparisonContext);
assert(comparisonContext.__warning().includes('清除瀏覽器資料後可能遺失'),
  'unsynced progress must display an explicit loss warning before switching');
const comparisonSlot={revision:2,updatedAt:100000,eraName:'雲端朝',year:7,emperorName:'雲端帝',treasury:500};
assert(comparisonContext.__compare(comparisonSlot).recommended==='local','a dirty local save based on the same cloud revision must be newer');
assert(comparisonContext.__compare({...comparisonSlot,slot:3,contentSavedAt:90000}).cards[0].provinceCount===5&&
  comparisonContext.__compare({...comparisonSlot,slot:3,contentSavedAt:90000}).cards[1].savedAt===90000,
  'comparison must show local progress and the cloud file save time');
comparisonContext.cloudBindingRef.current.revision=2;
assert(comparisonContext.__compare({...comparisonSlot,revision:3}).recommended==='local','when both changed, a later local save must be recommended');
comparisonSavedAt=100000;
assert(comparisonContext.__compare({...comparisonSlot,revision:3,updatedAt:200000}).recommended==='cloud','when both changed, a later cloud save must be recommended');
comparisonSavedAt=210000;
assert(comparisonContext.__compare({...comparisonSlot,revision:3,updatedAt:200000}).recommended==='uncertain','near-equal timestamps must require an explicit player choice');
delete comparisonContext.cloudBindingRef.current.clockOffsetMs;comparisonSavedAt=300000;
assert(comparisonContext.__compare({...comparisonSlot,revision:3,updatedAt:100000}).recommended==='uncertain','missing server clock calibration must not guess which device is newer');
comparisonContext.cloudBindingRef.current.clockOffsetMs=0;
comparisonSavedAt=300000;
assert(comparisonContext.__compare({...comparisonSlot,revision:3,updatedAt:900000,contentSavedAt:100000}).recommended==='local',
  'renaming a cloud slot must not make its older gameplay progress look newer');
const autoSaveSource=read('ClientRules.html');
const autoSaveStart=autoSaveSource.indexOf('      const readAutoSave = () => {');
const autoSaveEnd=autoSaveSource.indexOf('\n      };',autoSaveStart)+9;
assert(autoSaveStart>=0&&autoSaveEnd>autoSaveStart,'browser save reader is missing');
const autoSaveContext={JSON,Number,Object,console,QING_SAVE_KEY:'save',
  localStorage:{getItem:()=>JSON.stringify({savedAt:1700000000000,gameState:{gameId:'run_a'},cloudBinding:null})},
  normalizeLoadedGame:raw=>({gameState:raw.gameState,logs:[]})};
vm.createContext(autoSaveContext);
vm.runInContext(`${autoSaveSource.slice(autoSaveStart,autoSaveEnd)}\nglobalThis.__read=readAutoSave;`,autoSaveContext);
assert(autoSaveContext.__read().savedAt===1700000000000,
  'browser save cards must show the actual savedAt value from the existing save envelope');
const loadStart=stateSource.indexOf('        const loadCloudSlot ='),loadEnd=stateSource.indexOf('        const overwriteCloudSlotFromLocal =',loadStart);
assert(loadStart>=0&&loadEnd>loadStart,'cloud save switch flow is missing');
const loadEvents=[],loadSlot={slot:1,name:'另一王朝',revision:2,slotIdentity:'slot-1',dynastyId:'dynasty_other'};
const loadContext={cloudToken:'token',cloudUser:{id:'player'},cloudActionRef:{current:false},cloudWritingRef:{current:false},
  cloudBindingRef:{current:null},cloudDirtyRef:{current:false},cloudGuard:null,isGameStarted:true,gameState:{gameId:'run_local'},
  cloudSwitchWarning:()=>'',cloudDynastyId:()=> 'dynasty_local',cloudBindingMatches:()=>false,
  beginCloudAction:()=>{loadContext.cloudActionRef.current=true;},endCloudAction:()=>{loadContext.cloudActionRef.current=false;},
  setBlockingLoadMessage:()=>{},requestGameConfirm:async(...args)=>{loadEvents.push(['confirm',...args]);return true;},
  qingPlatform:{save:{loadCloud:async()=>({...loadSlot,payload:{gameState:{gameId:'run_other'}}})}},
  preserveCurrentProgress:async()=>{loadEvents.push(['preserved']);},
  applyLoadedCloudSave:()=>{loadEvents.push(['applied']);},showMessage:()=>{},refreshCloudSlots:async()=>null};
vm.createContext(loadContext);
vm.runInContext(`${stateSource.slice(loadStart,loadEnd)}\nglobalThis.__load=loadCloudSlot;`,loadContext);
await loadContext.__load(loadSlot);
assert(!loadEvents.some(event=>event[0]==='confirm')&&loadEvents.map(event=>event[0]).join(',')==='preserved,applied',
  'switching between synced, different dynasties should preserve and load directly without a comparison dialog');
loadEvents.length=0;loadContext.cloudSwitchWarning=()=> '尚未同步';
await loadContext.__load(loadSlot);
assert(loadEvents.filter(event=>event[0]==='confirm').length===1&&
  !loadEvents.find(event=>event[0]==='confirm')[2].progressCards&&
  loadEvents.map(event=>event[0]).join(',')==='confirm,preserved,applied',
  'an unsynced dynasty switch must show a short preservation warning, not a progress comparison');
loadEvents.length=0;loadContext.cloudSwitchWarning=()=>'';
loadContext.preserveCurrentProgress=async()=>{throw new Error('復原資料寫入失敗');};
await loadContext.__load(loadSlot);
assert(!loadEvents.some(event=>event[0]==='applied'),
  'a failed pre-switch recovery write must leave the current game visible');
const preserveStart=shellSource.indexOf('      const preserveLocalBeforeSwitch='),
  preserveEnd=shellSource.indexOf('      const expeditionUnknownLocalSave=',preserveStart);
assert(preserveStart>=0&&preserveEnd>preserveStart,'pre-switch recovery protection is missing');
const switchStorage=new Map(),saveKey='qing_saveData',recoveryKey='qing_save_recovery_v175';
const preserveContext={Date,JSON,String,Error,QING_SAVE_KEY:saveKey,QING_RECOVERY_KEY:recoveryKey,
  localStorage:{getItem:key=>switchStorage.get(key)||null,setItem:(key,value)=>switchStorage.set(key,value)},
  normalizeLoadedGame:payload=>payload?.gameState?payload:null,
  writeLocalGameSave:value=>switchStorage.set(saveKey,value),
  recoveryDatabase:async()=>{throw new Error('IndexedDB unavailable');},
  listRecoverySaves:async()=>JSON.parse(switchStorage.get(recoveryKey)||'[]')};
vm.createContext(preserveContext);
vm.runInContext(`${shellSource.slice(preserveStart,preserveEnd)}\nglobalThis.__preserve=preserveLocalBeforeSwitch;`,preserveContext);
let missingSaveBlocked=false;
try{await preserveContext.__preserve();}catch(error){missingSaveBlocked=/沒有可核對的本機存檔/.test(error.message);}
assert(missingSaveBlocked,'switching without a local save must stop');
const liveProgress={version:2,savedAt:123456,gameState:{gameId:'run_live',dynastyId:'dynasty_run_live'},logs:[]};
assert(await preserveContext.__preserve(liveProgress)===true&&
  JSON.parse(switchStorage.get(saveKey)).gameState.gameId==='run_live'&&
  JSON.parse(switchStorage.get(recoveryKey))[0].payload===switchStorage.get(saveKey),
  'switching must write and verify the live game before replacing the browser save');
preserveContext.writeLocalGameSave=()=>{throw new Error('storage full');};
let failedWriteBlocked=false;
try{await preserveContext.__preserve({...liveProgress,savedAt:234567});}
catch(error){failedWriteBlocked=/無法保留目前網頁進度/.test(error.message);}
assert(failedWriteBlocked,'a failed pre-switch write must stop');
assert(JSON.parse(switchStorage.get(saveKey)).savedAt===123456,
  'failed pre-switch preservation must keep the original browser progress');
const rankedStart=stateSource.indexOf('        const prepareRankedAttempt='),rankedEnd=stateSource.indexOf('        const applyAttemptProof=',rankedStart);
assert(rankedStart>=0&&rankedEnd>rankedStart,'shared battle verification helper is missing');
const coreRankSource=read('ClientCore.html');
const coreRankStart=coreRankSource.indexOf('      const rankedHash ='),coreRankEnd=coreRankSource.indexOf('      const cloudBindingMatches',coreRankStart);
assert(coreRankStart>=0&&coreRankEnd>coreRankStart,'deterministic battle draw helpers are missing');
const rankedStorage=new Map();
const rankedContext={console,Math,Number,String,Object,Array,JSON,Promise,setTimeout,clearTimeout,
  rankedAttemptPendingRef:{current:false},cloudDynastyId:()=> 'dynasty_run_test',
  localStorage:{getItem:key=>rankedStorage.get(key)||null,setItem:(key,value)=>rankedStorage.set(key,value)},
  qingCloudGas:()=>{throw new Error('battle must not call GAS before settlement');}};
vm.createContext(rankedContext);
vm.runInContext(`${coreRankSource.slice(coreRankStart,coreRankEnd)}\n${stateSource.slice(rankedStart,rankedEnd)}\nglobalThis.__prepare=prepareRankedAttempt;globalThis.__local=rankedLocalAttempt;globalThis.__normalize=rankedNormalizeProof;globalThis.__ack=rankedAcknowledgeProof;globalThis.__remember=rankedRememberHighWater;globalThis.__older=rankedIsOlderLocalProgress;`,rankedContext);
const rankedState={gameId:'run_test',rankProof:{version:2,seed:'a'.repeat(64),secret:'a'.repeat(64),sequence:0,
  verifiedSequence:0,eligible:true,attempts:{},pending:[]}};
const rankedPending=rankedContext.__prepare(rankedState,'recovery:city:stage',{troops:88},8);
assert(rankedContext.rankedAttemptPendingRef.current,'duplicate attempts must be guarded until local preparation finishes');
assert(await rankedContext.__prepare(rankedState,'recovery:city:stage',{troops:88},8)===null,
  'recapture must reject a duplicate click');
const rankedResolved=await rankedPending;
const sameDraw=rankedContext.__local(rankedState,'recovery:city:stage',{troops:99},8);
assert(rankedResolved.proof.sequence===1&&rankedResolved.proof.pending.length===1&&
  JSON.stringify(rankedResolved.rolls)===JSON.stringify(sameDraw.rolls)&&
  rankedResolved.proof.pending[0].digest!==sameDraw.proof.pending[0].digest&&
  !rankedContext.rankedAttemptPendingRef.current,
  'same restored backup and target must replay the same draw without accepting changed deployment as the same receipt');
const retry=rankedContext.__local({...rankedState,rankProof:rankedResolved.proof},'recovery:city:stage',{troops:88},8);
assert(retry.proof.sequence===2&&retry.proof.pending.length===2&&
  JSON.stringify(retry.rolls)!==JSON.stringify(rankedResolved.rolls),
  'a settled failed attempt must advance the target attempt counter');
const acknowledged=rankedContext.__ack(retry.proof,1);
assert(acknowledged.pending.length===1&&acknowledged.pending[0].sequence===2&&
  acknowledged.verifiedSequence===1&&rankedContext.__ack(acknowledged,2).pending.length===0,
  'background acknowledgements must remove only submitted receipts and support later retries');
const legacyProof=rankedContext.__normalize({gameId:'run_test',rankProof:{secret:'b'.repeat(64),sequence:7,eligible:true}});
assert(legacyProof.version===2&&legacyProof.sequence===7&&legacyProof.secret==='b'.repeat(64)&&
  rankedContext.__normalize({gameId:'run_test'}).seed===rankedContext.__normalize({gameId:'run_test'}).seed,
  'old saves must keep their verified sequence and receive a stable deterministic seed');
rankedContext.__remember({...rankedState,rankProof:retry.proof});
assert(rankedContext.__older({...rankedState,rankProof:rankedResolved.proof})&&
  !rankedContext.__older({...rankedState,rankProof:retry.proof}),
  'loading an older backup must warn without blocking or changing the save');
comparisonContext.cloudDirtyRef.current=false;comparisonContext.cloudBindingRef.current.dirty=false;
assert(comparisonContext.__compare({...comparisonSlot,revision:3}).recommended==='cloud','an unchanged local save must follow a newer cloud revision');
const rulesSource=read('ClientRules.html');
const grainReliefRule=rulesSource.match(/const calculateGrainReliefCost = population => [^\n]+;/)?.[0];
assert(grainReliefRule,'population-scaled grain-relief cost rule is missing');
const grainReliefContext={globalThis:{}};
grainReliefContext.globalThis=grainReliefContext;
vm.runInNewContext(`${grainReliefRule}\nglobalThis.__calculateGrainReliefCost=calculateGrainReliefCost;`,grainReliefContext);
assert(grainReliefContext.__calculateGrainReliefCost(3000)===600&&
  grainReliefContext.__calculateGrainReliefCost(6000)===900&&
  grainReliefContext.__calculateGrainReliefCost(10000)===1300&&
  grainReliefContext.__calculateGrainReliefCost(30000)===3300&&
  grainReliefContext.__calculateGrainReliefCost(60000)===6300&&
  grainReliefContext.__calculateGrainReliefCost(60383.4)===6340,
  'population-scaled grain-relief cost calculation is incorrect');
const academyStart=rulesSource.indexOf('const ROYAL_ACADEMY_FEE =');
const academyEnd=rulesSource.indexOf('// === v1.1.2 官員職涯留存',academyStart);
assert(academyStart>=0&&academyEnd>academyStart,'academy rules cannot be located');
const academyContext={royalIdOf:child=>String(child.royalId),rulerIdOf:()=>String('emperor'),
  scaledSpecialConsortPercent:()=>0,specialConsortMultiplier:()=>0,
  getChildEducationTalent:person=>person.educationTalent||'balanced',
  childTalentCourse:person=>person.educationTalent||'balanced',
  ministerEducationTalent:person=>person.educationTalent||'balanced',
  withMinisterEducationTalent:person=>({...person,educationTalent:person.educationTalent||'balanced'})};
vm.createContext(academyContext);
vm.runInContext(read('ClientSharedRules.html'),academyContext);
vm.runInContext(`${rulesSource.slice(academyStart,academyEnd)}\nglobalThis.__academy={academyTuition,manualAcademyCost,academyRepeatFeeMultiplier,getAcademyCourseGrowth,settleAcademyYear,settleMinisterTrainingYear,applyAcademyGrowth,schoolEligible,withdrawRoyalAcademy,enrollRoyalAcademy};`,academyContext);
const academyRules=academyContext.__academy;
const techGrowth=academyRules.getAcademyCourseGrowth({unlockedTechs:['modern_academy']},'civil',false,
  {royalId:'a',civil:130,military:20,aptitude:50,educationTalent:'civil'});
assert(Math.abs(techGrowth.civil-8.448)<1e-9&&techGrowth.military===0,
  'school growth must combine aptitude, talent, technology and per-stat high-ability decay');
assert(academyRules.academyTuition({civil:50,military:30})===110&&
  academyRules.academyTuition({civil:300,military:100},true)===585&&
  academyRules.manualAcademyCost({civil:200,military:200},true)===7000&&
  academyRules.academyRepeatFeeMultiplier(6)===12.5,
  `academy tuition or manual fee nodes are incorrect: ${[academyRules.academyTuition({civil:50,military:30}),academyRules.academyTuition({civil:300,military:100},true),academyRules.manualAcademyCost({civil:200,military:200},true),academyRules.academyRepeatFeeMultiplier(6)].join(',')}`);
const royalStudent={id:'a',royalId:'a',name:'甲',age:8,civil:20,military:20,aptitude:50,educationTalent:'civil',alive:true};
const royalRecord={a:{royalId:'a',course:'civil',nextCourse:'military',lastSettledDynastyYear:1,history:[]}};
const royalState={treasury:100,academyTuitionVersion:1,dynastyYear:1,year:1,childrenList:[royalStudent],academyRecords:royalRecord,royalFamily:[],age:30};
const royalPaused=academyRules.settleAcademyYear(royalState,[royalStudent],2,31,85);
const royalTrained=academyRules.settleAcademyYear(royalState,[royalStudent],2,31,100);
assert(royalPaused.summary.tuitionPaid===0&&royalPaused.summary.tuitionPaused.length===1&&
  royalTrained.summary.tuitionPaid===86&&royalTrained.children[0].military===27&&
  royalTrained.academyRecords.a.course==='military',
  'royal tuition pause or next-year course must be respected');
const freeTransition=academyRules.settleAcademyYear({...royalState,academyTuitionVersion:0},[royalStudent],2,31,0);
assert(freeTransition.summary.trained.length===1&&freeTransition.summary.tuitionPaid===0,
  'old saves must receive one tuition-free transition year');
const prince={...royalStudent,gender:'male'};
const withdrawnState=academyRules.withdrawRoyalAcademy({...royalState,childrenList:[prince]},prince);
const withdrawnYear=academyRules.settleAcademyYear(withdrawnState,[prince],2,31,100);
assert(withdrawnState.academyRecords.a.withdrawn===true&&withdrawnYear.summary.tuitionPaid===0&&
  withdrawnYear.children[0].military===prince.military&&academyRules.schoolEligible(withdrawnState,prince),
  'withdrawn prince must retain history and ability without annual tuition or growth');
const readmitted=academyRules.enrollRoyalAcademy({...withdrawnState,treasury:600},['a']);
assert(readmitted.treasury===100&&!readmitted.academyRecords.a.withdrawn&&
  readmitted.academyRecords.a.history.some(item=>item.kind==='取消上學')&&
  readmitted.academyRecords.a.history.some(item=>item.kind==='重新入學')&&
  !academyRules.schoolEligible(readmitted,prince)&&
  !academyRules.schoolEligible(withdrawnState,{...prince,age:16}),
  'readmission must charge 500, keep academic history, and obey age limits');
const ministers=[{id:'m1',name:'甲',age:30,civil:50,military:50,aptitude:50,educationTalent:'balanced'},
  {id:'m2',name:'乙',age:30,civil:50,military:50,aptitude:50,educationTalent:'balanced'}];
const ministerYear=academyRules.settleMinisterTrainingYear({dynastyYear:1,academyTuitionVersion:1,
  ministerTrainingLastSettledYear:1,ministerTrainingRoster:{m1:'balanced',m2:'balanced'}},ministers,2,55);
assert(ministerYear.summary.trained.length===1&&ministerYear.summary.paused.length===1&&
  ministerYear.summary.tuitionPaid===55,
  'official tuition must be charged per person without pausing the whole school');
const firstFraction=academyRules.applyAcademyGrowth({civil:20,military:20},{civil:.6,military:.6});
const secondFraction=academyRules.applyAcademyGrowth(firstFraction.person,{civil:.6,military:.6});
assert(firstFraction.person.civil===20&&secondFraction.person.civil===21&&
  Math.abs(secondFraction.person.academyCivilFraction-.2)<1e-9&&
  secondFraction.person.military===21,
  'civil and military fractional school progress must carry over');
assert(rulesSource.includes('const nextCourse=ACADEMY_COURSES[record?.nextCourse]?record.nextCourse:course;')&&
  rulesSource.includes('academyTuitionVersion:saved.academyTuitionVersion===1?1:0'),
  'save migration must preserve selected courses and grant one tuition-free transition year');
assert(stateSource.includes('settleMinisterTrainingYear(gameState,ageingMinisters')&&
  stateSource.includes('retiredTrainees=ministerTraining.summary.trained'),
  'retiring officials must finish their last school year');
assert(warSource.includes('handleAction(8, calculateGrainReliefCost(gameState.population), "賑糧"')&&
  warSource.includes('treasury: s.treasury-calculateGrainReliefCost(s.population)')&&
  warSource.includes('銀-{calculateGrainReliefCost(gameState.population)}')&&
  read('ClientContent.html').includes('銀兩消耗＝300＋目前人口×0.1，再向上取整至10兩'),
  'grain-relief action, live cost display, or gameplay manual is out of sync');
assert(stateSource.includes('const calculateAnnualBudget = (currentState,specialState=currentState,academyPaid=null) =>')&&
  stateSource.includes('const annualBudget = calculateAnnualBudget(tempStateForIncome,gameState,')&&
  stateSource.includes('const academyExpense=academy.summary.tuitionPaid+ministerTraining.summary.tuitionPaid;')&&
  stateSource.includes('const totalExpenses = annualBudget.expenses.total;'),
  'annual projection and settlement must share one fixed-budget calculation');
assert(warSource.includes('const budgetProjection=calculateAnnualBudget(gameState);')&&
  warSource.includes('📊 下次年結預算')&&warSource.includes('結束本年將破產')&&
  warSource.includes('隨機事件、戰爭、退休與臨時操作不計'),
  'live annual budget summary, bankruptcy warning, or scope note is missing');
assert(startStyles.includes('@media(min-width:1280px)')&&
  startStyles.includes('.game-app-shell { height:100dvh; min-height:0; overflow:hidden; }')&&
  startStyles.includes('.game-topbar-inner,.game-content-shell { width:min(100%,90rem); max-width:90rem; }')&&
  startStyles.includes('@media(min-width:1024px) and (max-height:900px)')&&
  startStyles.includes('@media(min-width:768px) and (max-width:1099px)')&&
  startStyles.includes('.screen-docked-actions { flex:0 0 auto; max-height:min(34dvh,230px); overflow-y:auto;'),
  'wide desktop containment, shared width, compact-height mode, top-bar wrapping, or docked-action layout is missing');
assert(warSource.includes('className="throne-columns grid gap-4 p-3 md:p-4"')&&
  warSource.includes('throne-column throne-column-actions')&&
  startStyles.includes('.throne-columns { grid-template-columns:repeat(2,minmax(0,1fr)); }')&&
  startStyles.includes('#root .game-main-surface.game-main-throne-scroll { overflow-x:hidden; overflow-y:auto;')&&
  startStyles.includes('.throne-columns { grid-template-columns:repeat(3,minmax(0,1fr)); min-height:100%; height:auto; overflow:visible; }')&&
  startStyles.includes('.throne-log-panel { height:clamp(260px,42dvh,520px); min-height:260px; flex:1 1 260px; overflow:hidden; }')&&
  startStyles.includes('align-content:start')&&startStyles.includes('.throne-summary-actions button { display:inline-flex; min-height:40px; align-items:center; }')&&
  warSource.includes('throne-summary-actions col-span-full')&&warSource.includes('<ThroneNotificationsPanel />')&&
  stateSource.includes('const [vacantPostsExpanded,setVacantPostsExpanded]=useState(false)')&&
  read('AppModals.html').includes('className="throne-notice-icon"')&&read('AppModals.html').includes('aria-controls="throne-notifications-panel"')&&
  !warSource.includes('annual-budget-card mb-2 rounded border p-2 ${budgetTone}`} open')&&
  warSource.includes('grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5')&&
  startStyles.includes(':root[data-palace-layout="single"] .throne-columns'),
  'responsive throne layout, compact alerts, stable summary actions, visible chronicle, collapsed budget, or resource layout is missing');
const actionsColumnIndex=warSource.indexOf('throne-column throne-column-actions');
const annualSummaryIndex=warSource.indexOf('throne-annual-summary-button');
assert(actionsColumnIndex>=0&&annualSummaryIndex>actionsColumnIndex&&
  (warSource.match(/openAnnualSummary/g)||[]).length===1&&
  startStyles.includes('.throne-annual-summary-button { position:relative; z-index:1; min-height:40px;'),
  'annual summary must stay inside the action column and out of the finance grid row');
const serverSource=read('程式碼.js');
assert(serverSource.includes("'challengeProgress', 'challengeMaxPopulation', 'challengeMaxArmy'")&&
  serverSource.includes('b.challengeTotalScore-a.challengeTotalScore')&&
  read('ClientDynastyLeaderboard.html').includes('tech:Math.max(dynastyRankNumber(challengeOld.tech')&&
  read('CodeDynastyLeaderboard.js').includes('function dynastyRankChallenge_'),
  'legacy challenge scoring and new dynasty development peaks must both remain available');
const challengePerformanceStart=serverSource.indexOf('function roundChallengeScore_');
const challengePerformanceEnd=serverSource.indexOf('function normalizeChallengeScore_',challengePerformanceStart);
assert(challengePerformanceStart>=0&&challengePerformanceEnd>challengePerformanceStart,'challenge performance calculator is missing');
const challengeScoreContext={};
vm.createContext(challengeScoreContext);
vm.runInContext(`${serverSource.slice(challengePerformanceStart,challengePerformanceEnd)}\nglobalThis.__performance=challengePerformance_;`,challengeScoreContext);
const maxChallenge={challengePoints:27,campaignRulesVersion:1,challengeProgress:25,years:30,gameWon:true,
  maxTreasury:20000,challengeMaxPopulation:6000,challengeMaxArmy:300,challengeMaxStability:100,challengeMaxTechCount:17};
const maxPerformance=challengeScoreContext.__performance(maxChallenge);
assert(maxPerformance.challengeProgressScore===100&&maxPerformance.challengeSurvivalScore===40&&
  maxPerformance.challengeDevelopmentScore===60&&maxPerformance.challengeVictoryBonus===20&&
  maxPerformance.challengeMultiplier===2&&maxPerformance.challengeTotalScore===440,
  'maximum challenge score must be 440 with the confirmed component caps');
const cappedSurvival=challengeScoreContext.__performance({...maxChallenge,gameWon:false,challengeProgress:0,years:80,
  maxTreasury:1000,challengeMaxPopulation:3000,challengeMaxArmy:50,challengeMaxStability:70,challengeMaxTechCount:0});
assert(cappedSurvival.challengeSurvivalScore===40&&cappedSurvival.challengeTotalScore===80,
  'challenge survival score must stop increasing after 30 years');
const partialChallenge=challengeScoreContext.__performance({...maxChallenge,gameWon:false,challengeProgress:10,years:20,
  maxTreasury:1000,challengeMaxPopulation:3000,challengeMaxArmy:50,challengeMaxStability:70,challengeMaxTechCount:0});
assert(partialChallenge.challengeProgressScore===40&&partialChallenge.challengeSurvivalScore===30&&partialChallenge.challengeTotalScore===140,
  'partial 27-point challenge runs must receive progress and survival credit without unification');
assert(read('AppModals.html').includes('天下王朝排行榜')&&read('AppModals.html').includes("['CHALLENGE','挑戰功勳']")&&
  read('ClientContent.html').includes('基礎分由國內征服100')&&read('CodeDynastyLeaderboard.js').includes('Math.min(640'),
  'dynasty challenge leaderboard UI or current scoring documentation is missing');
const warRoleStart=stateSource.indexOf("        const WAR_ROLE_KEYS=['commanderId','viceId','strategistId'];");
const warRoleEnd=stateSource.indexOf('        const isMinisterAvailable =',warRoleStart);
assert(warRoleStart>=0&&warRoleEnd>warRoleStart, 'war-role collision guard is missing');
const warRoleContext={};
vm.createContext(warRoleContext);
vm.runInContext(`${stateSource.slice(warRoleStart,warRoleEnd)}\nglobalThis.__isAssigned=isMinisterAssignedToOtherWarRole;globalThis.__compareWarRoleCandidates=compareWarRoleCandidates;`,warRoleContext);
assert(warRoleContext.__isAssigned({targetIndex:2,commanderId:null,viceId:null,strategistId:null},'commanderId',2)===false,'enemy target index must not hide a minister with the same numeric ID');
assert(warRoleContext.__isAssigned({targetIndex:2,commanderId:null,viceId:'2',strategistId:null},'commanderId',2)===true,'another military role must still exclude the same minister');
const strategistCandidates=[{name:'范文程',civil:'95',military:'20'},{name:'周培公',civil:'94',military:'88'},{name:'姚啟聖',civil:'89',military:'70'}]
  .sort((a,b)=>warRoleContext.__compareWarRoleCandidates(a,b,'strategistId','civil'));
assert(strategistCandidates.map(item=>item.name).join(',')==='周培公,姚啟聖,范文程','strategists must sort by numeric civil plus military score');
const commanderCandidates=[{name:'武力低',military:'50'},{name:'武力高',military:'105'},{name:'武力中',military:'84'}]
  .sort((a,b)=>warRoleContext.__compareWarRoleCandidates(a,b,'commanderId'));
assert(commanderCandidates.map(item=>item.name).join(',')==='武力高,武力中,武力低',
  'commanders must sort by numeric military score');
assert((warSource.match(/compareWarRoleCandidates\(a,b,(?:key|roleKey),sortKey|compareWarRoleCandidates\(a,b,key,stat/g)||[]).length===2,
  'defense and the unified regional attack screen must share the military-role comparator');
assert(read('AppExpedition.html').includes('.sort((a,b)=>compareWarRoleCandidates(a,b,key))'),
  'expedition commander, vice and strategist selections must keep the same role-based descending order');
assert((warSource.match(/isMinisterAssignedToOtherWarRole\(gameState\.warSetup,roleKey,m\.id\)/g)||[]).length===1&&!warSource.includes('Object.values(gameState.warSetup)'), 'regional attack must use only the three military roles when filtering ministers');
const modalSource=read('AppModals.html');
const dialogSource=read('ClientShell.html').slice(read('ClientShell.html').indexOf('      const GameDialogModal ='));
assert(!modalSource.includes('const GameDialogModal')&&read('AppWarAndMain.html').includes('key={gameDialog.id} dialog={gameDialog}'),
  'text prompts must preserve a stable input component across game updates');
const promptRefs=[];
const promptResults=[];
const dialogContext={
  React:{createElement:(type,props,...children)=>({type,props,children})},
  useRef:value=>{const ref={current:value};promptRefs.push(ref);return ref;},
  promptResults
};
vm.createContext(dialogContext);
vm.runInContext(transformSync(`${dialogSource}
globalThis.promptTree=GameDialogModal({dialog:{id:1,type:'prompt',value:'景祐'},onResolve:value=>promptResults.push(value)});
`,{presets:[presetReact]}).code,dialogContext);
const promptNodes=(node)=>Array.isArray(node)?node.flatMap(promptNodes):node?.children?[node,...node.children.flatMap(promptNodes)]:[];
const textField=promptNodes(dialogContext.promptTree).find(node=>node.type==='input').props;
const confirmPrompt=promptNodes(dialogContext.promptTree).filter(node=>node.type==='button')[1].props;
textField.ref.current={value:'景祐ㄅ'};
const imeEnter=(timeStamp,nativeEvent={})=>textField.onKeyDown({key:'Enter',timeStamp,nativeEvent,preventDefault(){}});
assert(textField.defaultValue==='景祐'&&textField.value===undefined,'browser must own the composing text');
textField.onCompositionStart();
imeEnter(100);
confirmPrompt.onClick();
textField.ref.current.value='景祐寶';
textField.onCompositionEnd({timeStamp:150});
imeEnter(151);
imeEnter(220,{keyCode:229});
assert(promptResults.length===0,'candidate selection must never submit unfinished input');
imeEnter(250);
assert(promptResults.length===1&&promptResults[0]==='景祐寶','Enter after composition must submit committed Chinese text');
dialogContext.__progressResults=[];
dialogContext.__progressDialog={title:'核對王朝進度',progressCards:[{label:'目前網頁進度'},{label:'雲端槽位 3'}],
  progressActions:[{label:'保留網頁進度並同步',value:'local'},{label:'讀取雲端進度',value:'cloud'}],cancelLabel:'先不切換'};
const progressTree=vm.runInContext('GameDialogModal({dialog:globalThis.__progressDialog,onResolve:value=>globalThis.__progressResults.push(value)})',dialogContext);
const progressSections=promptNodes(progressTree).filter(node=>node.type==='section');
assert(progressSections.length===2&&progressSections.every(section=>promptNodes(section).some(node=>node.type==='button')),
  'each save card must own its corresponding action, including on stacked mobile layouts');
progressSections.forEach(section=>promptNodes(section).find(node=>node.type==='button').props.onClick());
assert(dialogContext.__progressResults.join(',')==='local,cloud',
  'left web-save action and right cloud-save action must keep their source order');
assert(!modalSource.includes('完成 Google 登入'), 'manual cloud-login completion button remains');
assert(modalSource.includes("beginCloudLogin('same_tab')")&&modalSource.includes('改在目前頁面登入'), 'same-tab OAuth fallback is missing');
const cloudServer=read('CodeSave.js');
assert(cloudServer.includes("mode === 'same_tab'")&&cloudServer.includes('window.location.replace('), 'same-tab OAuth return is missing');
assert(cloudServer.includes('setTimeout(function(){window.close();},700)')&&cloudServer.includes('pending: true'), 'automatic popup close or pending handoff response is missing');
assert(read('AppState.html').includes("setTimeout(poll,attempts<20?1500:5000)")&&
  read('AppState.html').includes('qingPlatform.auth.completeLogin')&&read('AppState.html').includes('visibilitychange'),
  'automatic OAuth handoff polling is missing');
const styleSource=read('Styles.html');
const recruitStyle=styleSource.slice(styleSource.indexOf('.recruit-reveal-shell {'),styleSource.indexOf('/* v1.4.1：'));
assert(recruitStyle.includes('transform:scaleX(0)')&&!/rotateY|translateZ|perspective|preserve-3d|backface-visibility/.test(recruitStyle), 'recruit animation must use only flat transforms');
const recruitFrontRule=recruitStyle.match(/^\s*\.recruit-flip-front\s*\{([^}]+)\}/m)?.[1];
assert(recruitFrontRule&&!/\b(?:transform|animation|visibility|opacity)\s*:/.test(recruitFrontRule), 'settled recruit-card front must render without animation styles');
assert(modalSource.includes('{!revealed&&<span className="recruit-flip-face recruit-flip-back"')&&modalSource.includes("{phase!=='covered'&&<span"), 'recruit-card faces must match the reveal phase');
assert(styleSource.includes('@media(max-width:899px)')&&styleSource.includes('@media(max-width:359px)'), 'responsive recruit-card breakpoints are missing');
assert(read('ClientContent.html').includes('const enemyHomelandOccupation = (state, enemyName) =>'), 'regional occupation resolver is missing');
assert(read('AppWarAndMain.html').includes('recoveryProvinceId') && read('AppWarAndMain.html').includes('recoveryProgress'), 'per-city recovery stage routing is missing');
const territoryRuleMatch=read('ClientContent.html').match(/      const enemyTerritoryName =[\s\S]*?(?=      \/\/ 保護現有省份)/);
assert(territoryRuleMatch, 'could not isolate territory occupation rules');
const territoryRuleContext={globalThis:{}};
territoryRuleContext.globalThis=territoryRuleContext;
vm.runInNewContext(`const ENEMIES=[{id:'hui',name:'回部'}];const REGIONAL_CITIES=[{id:'hui',name:'濟南'}];const regionForEnemy=id=>REGIONAL_CITIES.find(city=>city.id===id);const regionNameForEnemy=enemy=>regionForEnemy(enemy?.id)?.name||'未知地區';\n${territoryRuleMatch[0]}\nglobalThis.__enemyHomelandOccupation=enemyHomelandOccupation;`,territoryRuleContext);
const foreignOccupiedState={provinces:[],lostProvinces:[{id:'former-a',name:'濟南',occupier:'乙國'}]};
assert(territoryRuleContext.__enemyHomelandOccupation(foreignOccupiedState,'回部')?.occupier==='乙國', 'regional occupier was not resolved from lost territory');
assert(territoryRuleContext.__enemyHomelandOccupation({provinces:[{id:'owned-a',name:'濟南'}],lostProvinces:[]},'回部')===null, 'owned region must not be treated as foreign occupied');

const contentSource=read('ClientContent.html');
const skillCoreSource=read('ClientCore.html');
const remadeSkillNames=['威震華夏','天下無雙','精忠報國','不戰而屈人之兵','殺神降世','破釜沉舟','文武兼備','治軍有方','七進七出','當陽震喝','多多益善','封狼居胥','長平威烈','開國之將','戚家軍','赤壁奇謀','再造大唐','鞠躬盡瘁','運籌帷幄','國士無雙','以人為鏡','明察秋毫','鐵面無私','先憂後樂','富國強兵'];
assert(remadeSkillNames.every(name=>skillCoreSource.includes(`skillName:'${name}'`)),'one or more of the 25 remade official skills is missing');
const officialRuleSource=skillCoreSource.slice(skillCoreSource.indexOf('      const SPECIAL_PERSONS ='),skillCoreSource.indexOf('      // v1.1.9：'));
const officialRuleContext={globalThis:{}};
officialRuleContext.globalThis=officialRuleContext;
vm.runInNewContext(`${officialRuleSource}\nglobalThis.__official={SPECIAL_PERSONS_ALL,hasSpecialSkillForPost};`,officialRuleContext);
const official=officialRuleContext.__official;
const officialActivePosts={
  guan_yu:['commanderId','ATTACK'],lu_bu:['commanderId','ATTACK'],yue_fei:['commanderId','DEFEND'],sun_wu:['warMinister','ATTACK'],
  bai_qi:['commanderId','ATTACK'],xiang_yu:['commanderId','DEFEND'],li_jing:['strategistId','ATTACK'],wu_qi:['warMinister','ATTACK'],
  zhao_yun:['viceId','DEFEND'],zhang_fei:['viceId','ATTACK'],han_xin:['strategistId','DEFEND'],huo_qubing:['commanderId','ATTACK'],
  wei_qing:['warMinister','ATTACK'],xu_da:['viceId','ATTACK'],qi_jiguang:['commanderId','DEFEND'],zhou_yu:['strategistId','ATTACK'],
  guo_ziyi:['viceId','DEFEND'],zhuge_liang:['primeMinister','ATTACK'],zhang_liang:['primeMinister','ATTACK'],xiao_he:['revenueMinister','ATTACK'],
  wei_zheng:['warMinister','ATTACK'],di_renjie:['primeMinister','ATTACK'],bao_zheng:['revenueMinister','ATTACK'],fan_zhongyan:['provinceGovernor','ATTACK'],
  wang_an_shi:['warMinister','ATTACK']
};
assert(official.SPECIAL_PERSONS_ALL.length===25&&official.SPECIAL_PERSONS_ALL.every(person=>{
  const [post,mode]=officialActivePosts[person.key]||[];
  return post&&official.hasSpecialSkillForPost({specialId:person.key},post,mode)&&
    !official.hasSpecialSkillForPost({specialId:person.key},'provinceMagistrate',mode);
}),'each of the 25 official skills must expose an active role and reject an inactive role');
assert(!official.hasSpecialSkillForPost({specialId:'bai_qi'},'commanderId','DEFEND')&&
  !official.hasSpecialSkillForPost({specialId:'yue_fei'},'commanderId','ATTACK')&&
  !official.hasSpecialSkillForPost({specialId:'xu_da'},'viceId','DEFEND')&&
  !official.hasSpecialSkillForPost({specialId:'guo_ziyi'},'viceId','ATTACK'),
  'mode-specific official skills must remain inactive in the opposite battle mode');
const consortSkillNames=['傾國之謀','昭君出塞','沉魚之姿','盛世霓裳','女主臨朝','鐵腕治國','代父從軍','易安才情','洛神之裔','生死相隨','掌上飛燕','賢后輔政','輔佐三朝','恭儉仁德','國色安民','江南錦繡','傾城紅顏','汴京風華','弓腰姬','胡笳才情','史筆傳世'];
assert(consortSkillNames.every(name=>contentSource.includes(`skillName:'${name}'`)),'one or more of the 21 consort skills is missing');
const consortRuleSource=contentSource.slice(contentSource.indexOf('      const SPECIAL_CONSORTS ='),contentSource.indexOf('      const consortFromCandidate'));
const consortRuleContext={globalThis:{},successionLoss:()=>20,appointedSpecialId:()=>null,generateConsortName:()=> '普通秀女',
  ENEMIES:[{id:'hui'}],FOREIGN_NATIONS:[{id:'foreign_joseon'}],foreignNationIsSubject:()=>false,TECHNOLOGIES:[{id:'tech'}]};
consortRuleContext.globalThis=consortRuleContext;
vm.runInNewContext(read('ClientSharedRules.html'),consortRuleContext);
vm.runInNewContext(`${consortRuleSource}\nglobalThis.__consort={SPECIAL_CONSORTS,specialConsortMultiplier,scaledSpecialConsortValue,scaledSpecialConsortPercent,activeSpecialConsort,acquiredSpecialConsortIds,specialConsortDrawOdds,drawConsortCandidate,specialConsortEffectNow,specialEmperorAnnualGrowth};`,consortRuleContext);
const consort=consortRuleContext.__consort,consortState=(affection,rank='貴妃')=>({consorts:[{specialConsortId:'xi_shi',alive:true,inColdPalace:false,affection,rank}]});
assert(consort.specialConsortMultiplier(consortState(59),'xi_shi')===0&&consort.specialConsortMultiplier(consortState(60),'xi_shi')===.5&&
  consort.specialConsortMultiplier(consortState(80),'xi_shi')===.75&&consort.specialConsortMultiplier(consortState(100),'xi_shi')===1&&
  consort.specialConsortMultiplier(consortState(60,'皇后'),'xi_shi')===.75&&consort.specialConsortMultiplier(consortState(100,'皇后'),'xi_shi')===1.25,
  'consort affection tiers or empress bonus are incorrect');
assert(consort.scaledSpecialConsortValue(consortState(80),'xi_shi',2)===2&&consort.scaledSpecialConsortValue(consortState(100,'皇后'),'xi_shi',4)===5,
  'consort fixed-value rounding is incorrect');
assert(consort.SPECIAL_CONSORTS.length===21&&consort.SPECIAL_CONSORTS.every(person=>{
  const activeState={consorts:[{specialConsortId:person.id,alive:true,inColdPalace:false,affection:60,rank:'貴妃'}]};
  const inactiveState={consorts:[{specialConsortId:person.id,alive:true,inColdPalace:false,affection:59,rank:'貴妃'}]};
  const coldPalaceState={consorts:[{specialConsortId:person.id,alive:true,inColdPalace:true,affection:100,rank:'皇后'}]};
  return consort.activeSpecialConsort(activeState,person.id)&&!consort.activeSpecialConsort(inactiveState,person.id)&&
    !consort.activeSpecialConsort(coldPalaceState,person.id);
}),'each of the 21 consort skills must activate at 60 affection and remain inactive below 60 or in the cold palace');
const consortEffects={
  diao_chan:['上朝體力-30%','查貪成功率+15'],wang_zhaojun:['衰退-2','外交銀兩-15%'],
  xi_shi:['上限+4','體力-4'],yang_yuhuan:['民心+3','固定宮廷費+100兩'],
  wu_zetian:['機率+50%','招募銀兩-20%'],lu_zhi:['忠誠+5','貪腐損失-30%'],
  hua_mulan:['募兵量+30%','銀兩-20%'],li_qingzhao:['文治+5','科技銀兩與體力-10%'],
  zhen_mi:['懷孕相對機率+20%','武力+5'],yu_ji:['民心損失-30%','軍隊維護費-10%'],
  zhao_feiyan:['額外好感+5','選秀體力-30%'],zhangsun:['成功率+6','體力-20%'],
  xiaozhuang:['皇儲教育+20%','忠誠損失-10'],wei_zifu:['宮廷費-15%','教育銀兩-15%'],
  da_qiao:['人口成長+20%','災害人口損失-20%'],xiao_qiao:['地方上繳+10%','建設銀兩-10%'],
  chen_yuanyuan:['文治與武力各+3'],li_shishi:['奇遇機率+3','刺客機率-50%'],
  sun_shangxiang:['武力+3','武力教育+20%'],cai_wenji:['文治培養+30%','訓練名額+5'],
  ban_zhao:['科技銀兩與體力-10%','科技奏摺進度+30%']
};
for(const person of consort.SPECIAL_CONSORTS){
  const state={consorts:[{specialConsortId:person.id,alive:true,inColdPalace:false,affection:100,rank:'貴妃'}],unlockedTechs:[]};
  const actual=consort.specialConsortEffectNow(state,person.id);
  assert(consortEffects[person.id]?.every(part=>actual.includes(part)),`${person.name} skill preview is incorrect: ${actual}`);
  assert(consort.specialConsortEffectNow({...state,consorts:state.consorts.map(c=>({...c,affection:59}))},person.id)==='目前未生效',
    `${person.name} skill must turn off below 60 affection`);
}
let consortSeed=0x26952026;
const consortRandom=()=>{consortSeed^=consortSeed<<13;consortSeed^=consortSeed>>>17;consortSeed^=consortSeed<<5;return (consortSeed>>>0)/4294967296;};
const drawCounts={legendary:0,historical:0,ordinary:0};
for(let index=0;index<100000;index++)drawCounts[consort.drawConsortCandidate({beautyPity:0},'selection',consortRandom).rarity]++;
assert(Math.abs(drawCounts.legendary/100000-.04)<.005&&Math.abs(drawCounts.historical/100000-.16)<.008&&
  Math.abs(drawCounts.ordinary/100000-.80)<.008,`100,000 base consort draws drifted: ${JSON.stringify(drawCounts)}`);
const pityCounts={legendary:0,historical:0,ordinary:0};
for(let index=0;index<100000;index++)pityCounts[consort.drawConsortCandidate({beautyPity:6},'selection',consortRandom).rarity]++;
assert(Math.abs(pityCounts.legendary/100000-.30)<.008&&pityCounts.ordinary===0,
  `100,000 pity draws drifted: ${JSON.stringify(pityCounts)}`);
const legendaryIds=consort.SPECIAL_CONSORTS.filter(person=>person.rarity==='legendary').map(person=>person.id);
const historicalIds=consort.SPECIAL_CONSORTS.filter(person=>person.rarity==='historical').map(person=>person.id);
const historicalOnly={beautyPity:0,acquiredSpecialConsortIds:legendaryIds};
assert(consort.specialConsortDrawOdds(historicalOnly).historical===20&&
  consort.drawConsortCandidate({...historicalOnly,beautyPity:6},'selection',consortRandom).rarity==='historical',
  'legendary exhaustion must transfer base and pity odds to historical consorts');
const allCollected={beautyPity:6,acquiredSpecialConsortIds:[...legendaryIds,...historicalIds]};
assert(consort.specialConsortDrawOdds(allCollected).finished&&
  consort.drawConsortCandidate(allCollected,'selection',consortRandom).nextBeautyPity===0,
  'collecting all 21 consorts must stop special draws and pity accumulation');
assert(consort.acquiredSpecialConsortIds({consorts:[],deceasedConsorts:[{specialConsortId:'zhen_mi'}],
  historicalConsorts:[{consorts:[{specialConsortId:'diao_chan'}]}]}).size===2,
  'deceased and archived consorts must remain permanently acquired');
const archivedAcquisition={acquiredSpecialConsortIds:['wu_zetian','wu_zetian'],
  deceasedConsorts:[{specialConsortId:'zhen_mi'}],historicalConsorts:[{consorts:[{specialConsortId:'diao_chan'}]}]};
const firstAcquisition=[...consort.acquiredSpecialConsortIds(archivedAcquisition)].sort();
const secondAcquisition=[...consort.acquiredSpecialConsortIds({...archivedAcquisition,acquiredSpecialConsortIds:firstAcquisition})].sort();
assert(JSON.stringify(firstAcquisition)===JSON.stringify(secondAcquisition),
  'permanent special consort acquisition migration must be idempotent');
for(const years of [10,25,50,100,200]){
  const simulated={civil:80,military:80,specialCivilFraction:0,specialMilitaryFraction:0,unlockedTechs:['tech'],
    consorts:['li_qingzhao','chen_yuanyuan','sun_shangxiang','ban_zhao'].map(specialConsortId=>
      ({specialConsortId,alive:true,inColdPalace:false,affection:100,rank:'貴妃'}))};
  for(let year=0;year<years;year++){
    const next=consort.specialEmperorAnnualGrowth(simulated,simulated.civil,simulated.military);
    assert(next.civil>=simulated.civil&&next.military>=simulated.military&&
      next.specialCivilFraction>=0&&next.specialCivilFraction<1&&next.specialMilitaryFraction>=0&&next.specialMilitaryFraction<1,
      `special consort growth overflowed after year ${year+1}`);
    Object.assign(simulated,next);
  }
  assert(simulated.civil>80&&simulated.military>80&&simulated.civil<600&&simulated.military<600,
    `${years}-year consort-only emperor growth is outside the expected balance range`);
}
assert(read('ClientRules.html').includes('beautyPity:Math.max(0,Math.min(6,Math.floor(Number(saved.beautyPity)||0)))'),
  'legacy beauty pity counter must clamp 7 to 6');
const battleRuleSource=contentSource.slice(contentSource.indexOf('      const armyBasePowerMultiplier='),contentSource.indexOf('      const estimatedDefensePower='));
const battleRuleContext={globalThis:{},scaledSpecialConsortPercent:()=>20};
battleRuleContext.globalThis=battleRuleContext;
vm.runInNewContext(`${battleRuleSource}\nglobalThis.__battle={guanYuMoralePowerBonus,hanXinTroopPowerBonus,battlePlayerSpecialPowerBonus,battleEnemyPowerReduction,battleLossMultiplier,defenseMoraleWithSkills};`,battleRuleContext);
const battle=battleRuleContext.__battle;
assert([59,60,70,80,90,100].map(stability=>battle.guanYuMoralePowerBonus({stability})).join(',')==='0,2,4,6,8,10','Guan Yu morale tiers are incorrect');
assert([99,100,150,200].map(ours=>battle.hanXinTroopPowerBonus(ours,100)).join(',')==='0,5,10,15','Han Xin troop-ratio boundaries are incorrect');
assert(battle.battleEnemyPowerReduction('ATTACK',{specialId:'bai_qi'},{specialId:'zhang_fei'},{specialId:'zhou_yu'},50,100)===40,'battle enemy-power reductions must add');
assert(battle.battleLossMultiplier('ATTACK','loss',{specialId:'zhao_yun'})===.75&&battle.battleLossMultiplier('ATTACK','win',{specialId:'xu_da'})===.85,'battle casualty reductions are incorrect');
assert(stateSource.includes("specialId==='wu_qi'?15:specialId==='wei_qing'?8:0")&&stateSource.includes("silverDiscount=specialId==='li_jing'?15:specialId==='wei_qing'?8:0")&&
  warSource.includes('recruitment.baseEnergyCost')&&read('AppRoyal.html').includes('getConstructionSilverCost(gameState,p)'),
  'recruitment or construction skill integration is missing');
assert(contentSource.includes("const armyTechnologyPowerMultiplier=state=>(state?.unlockedTechs||[]).includes('western_movement')?1.5:1")&&
  contentSource.includes('armyTechnologyPowerMultiplier(state)*nationalAttackPowerMultiplier(state)')&&
  contentSource.includes("armyTechnologyPowerMultiplier(state)*\n          ((state?.unlockedTechs||[]).includes('frontier_defense')?1.15:1)*nationalDefensePowerMultiplier(state)")&&
  read('ClientExpedition.html').includes("kind==='DEFEND'?armyDefensePowerMultiplier(state):armyBasePowerMultiplier(state)")&&
  warSource.includes("kind:'DEFEND'")&&warSource.includes('warBattlePreview(gameState,{troops'),
  'Western Movement or Frontier Defense power integration is missing');
assert(contentSource.includes('pendingAnnualAffairs: []')&&read('ClientRules.html').includes('pendingAnnualAffairs:(Array.isArray(saved.pendingAnnualAffairs)')&&
  stateSource.includes('prepareAnnualAffair(nextState,nextState.dynastyYear)')&&stateSource.includes('annualAffairToEvent(gameState,affair)'),
  'persistent annual-affair defaults, migration, preparation, or reload delivery are missing');
const courtSource=read('ClientCourt.html');
const policySource=read('ClientPolicies.html');
assert((courtSource.match(/courtEvent\('[FMPOST]\d\d'/g)||[]).length===66&&
  courtSource.includes("const COURT_DISASTERS=[")&&courtSource.includes("if(year<=2||active.length>=3||random()>=.12)"),
  'the current release must define 62 current petitions, 4 preserved legacy petitions, and the capped 12% emergency system');
assert(courtSource.includes('pendingEvent:null')&&courtSource.includes("status:'hidden'")&&
  courtSource.includes('abandonPendingCourtEvent')&&stateSource.includes("setCurrentView('COURT')"),
  'court event persistence, explicit abandonment, or court routing is missing');
assert(courtSource.includes('courtEventStillUseful')&&courtSource.includes('courtTechnologyOptions(state,effect.techGroup)')&&
  courtSource.includes('courtSelectTechnology')&&
  read('AppGovernment.html').includes('courtCategoryCounts(annual,category,gameState)'),
  'court petitions must be checked for a usable reward and allow player-selected technology targets');
assert(stateSource.includes('legacyCourtTechnologyOptions')&&stateSource.includes('requiresTechnologyTarget:true')&&
  warSource.includes('currentEvent?.technologyOptions')&&warSource.includes('opt.effect(cleanState,currentEvent?.technologyTargetId)'),
  'legacy court technology events must also require an explicit player-selected target');
assert(stateSource.includes('setCourtResolution({event:result.event')&&
  read('AppGovernment.html').includes("courtResolution.kind==='check'?(courtResolution.success?'✓ 處理成功':'✕ 處理未成功')")&&
  read('AppGovernment.html').includes('御前處理結果')&&read('AppGovernment.html').includes('本次數值變化')&&
  read('AppGovernment.html').includes('onClick={()=>setCourtResolution(null)}')&&read('AppGovernment.html').includes('返回上朝政務總覽'),
  'court decisions must remain on a structured result card until the player returns to court');
assert(courtSource.includes('agriculture:Math.min(.3')&&courtSource.includes('commerce:Math.min(.3')&&
  courtSource.includes('Number(income.total||0)*.4')&&courtSource.includes('Math.max(0,15-totalStabilityLoss)')&&
  courtSource.includes('capPopulation=population*.01'),
  'emergency income, stability, or population caps are missing');
const courtContext={console,Math,Number,String,Object,Array,Set,Map,Date,
  ENEMIES:[{id:'hui',name:'回疆'}],FOREIGN_NATIONS:[{id:'foreign_joseon',name:'朝鮮王朝'}],foreignNationIsSubject:()=>false,warEnemyDefeated:()=>false,
  enemyById:id=>id==='hui'?{id:'hui',name:'回疆'}:id==='foreign_joseon'?{id:'foreign_joseon',name:'朝鮮王朝'}:null,
  normalizeEnemyDiplomacy:raw=>({hui:{relation:raw?.hui?.relation??50},foreign_joseon:{relation:raw?.foreign_joseon?.relation??80}}),positiveDiplomacyGain:(state,base)=>Math.round(base*(state.zhaojun?1.1:1)),
  roundPopulation:value=>Math.round(Number(value||0)*10)/10,formatPopulation:value=>String(value),
  emperorPolicyBonus:()=>0,courtSpecialChanceBonus:()=>0,activeSpecialConsort:()=>false,challengeValue:(state,id)=>Number(state?.testChallenge?.[id])||0,improvePositive:value=>Math.round(value),
  appointedMinister:(state,postKey)=>(state.ministers||[]).find(minister=>String(minister.id)===String(state.centralOfficials?.[postKey])),
  diplomaticSilverCost:(_state,amount)=>amount,scaledSpecialConsortPercent:()=>0,
  normalizeCorruptionRate:value=>Number(value)||.1,MIN_CORRUPTION_RATE:0,
  hasCentralSpecial:()=>false,
  royalNewId:prefix=>`${prefix}_test`,generateName:()=> '測試官',getGenericAvatar:()=>'',
  grantInventoryItem:(state,itemId)=>({...state,inventory:{...(state.inventory||{}),[itemId]:1}})};
vm.createContext(courtContext);
const technologySource=contentSource.slice(contentSource.indexOf('      const TECHNOLOGY_CATEGORIES ='),contentSource.indexOf('      const ACHIEVEMENTS ='));
const sharedRulesSource=fs.readFileSync(generateSharedRulesFragment(),'utf8');
vm.runInContext(`${sharedRulesSource}\n${technologySource}\n${policySource}\n${courtSource}\nglobalThis.__court={COURT_CATEGORY_ORDER,COURT_EVENTS,COURT_DISASTERS,generateAnnualCourtEvents,normalizeCourtAnnual,courtOpenNext,resolveCourtEvent,courtOptionTerminalRisk,courtSelectDiplomacyTarget,courtChance,courtPositiveEventValue,generateAnnualDisaster,applyDisasterIncomePenalty,applyBorderIncomePenalty,settleDisasterYearlyLoss,settleBorderYearlyLoss,prepareAnnualBorderCrisis,resolveBorderCrisisAttempt,normalizeActiveBorderCrises,normalizeActiveDisasters,borderCrisisCost,courtDisasterCost,courtDisasterInstallmentCost,resolveDisasterAttempt,TECHNOLOGIES,TECHNOLOGY_CATEGORIES,normalizeTechnologyState};`,courtContext);
const court=courtContext.__court;
assert(court.COURT_EVENTS.length===74&&court.COURT_EVENTS.filter(event=>!event.legacyOnly).length===70&&court.COURT_DISASTERS.length===10,'court tables must contain 70 current petitions, 4 legacy petitions, and 10 emergency definitions');
assert(contentSource.includes("{silver:200,relation:8,label:'薄禮'}")&&contentSource.includes("{silver:500,relation:15,label:'厚禮'}")&&contentSource.includes("{silver:1000,relation:24,label:'國禮'}"),'diplomatic gifts must use the approved relation gains');
const d01=court.COURT_EVENTS.find(event=>event.id==='D01');
assert(d01.options[0].success.relation===8&&d01.options[0].failure.relation===3&&d01.options[1].effect.relation===7&&d01.options[2].effect.relation===3,'court diplomacy must apply the approved success, failure, paid, and free gains');
assert(stateSource.includes('pendingNewYearAlert:newYearAlertItems.length')&&warSource.includes('gameState.pendingNewYearAlert?.items?.length')&&warSource.includes('pendingNewYearAlert:null'),'new-year alerts must persist until acknowledged');
assert(court.TECHNOLOGIES.length===17&&court.TECHNOLOGY_CATEGORIES.length===5&&
  court.TECHNOLOGIES.reduce((sum,technology)=>sum+technology.totalSilver,0)===80500&&
  court.TECHNOLOGIES.reduce((sum,technology)=>sum+technology.totalEnergy,0)===2475&&
  court.TECHNOLOGIES.every(technology=>!('prerequisite' in technology)&&!('requiresTech' in technology)),
  'technology table must contain five categories, 17 prerequisite-free technologies, and the approved totals');
const migratedTechnology=court.normalizeTechnologyState({unlockedTechs:['tax_reform','unknown'],techProgress:{tax_reform:20,waterworks:135,grand_council:-5}});
assert(migratedTechnology.unlockedTechs.join(',')==='tax_reform'&&migratedTechnology.techProgress.tax_reform===100&&
  migratedTechnology.techProgress.waterworks===100&&migratedTechnology.techProgress.grand_council===0&&
  Object.keys(migratedTechnology.techProgress).length===17,'technology save migration must preserve completions, clamp progress, and add new technologies');
const courtBase={dynastyYear:3,year:3,army:100,population:3000,energy:100,treasury:10000,stability:70,civil:60,military:60,ministers:[{id:1,name:'老臣',age:60,loyalty:70,civil:40,military:35,aptitude:50}],centralOfficials:{warMinister:1},unlockedTechs:[],techProgress:{},inventory:{}};
const supportedCourtState={...courtBase,ministers:[{id:'pm',civil:84,military:40},{id:'rev',civil:75,military:35},{id:'war',civil:30,military:96}],centralOfficials:{primeMinister:'pm',revenueMinister:'rev',warMinister:'war'}};
assert(court.courtChance(supportedCourtState,{base:55,stat:'civil',category:'governance'})===63&&
  court.courtChance(supportedCourtState,{base:55,stat:'civil',category:'finance'})===62&&
  court.courtChance(supportedCourtState,{base:55,stat:'military',category:'military'})===64,
  'court checks must use the responsible central official and cap support at ten points');
assert(court.courtPositiveEventValue(100,supportedCourtState,{category:'finance',stat:'civil'},'treasury')===107&&
  court.courtPositiveEventValue(100,{...supportedCourtState,testChallenge:{income:20}},{category:'finance',stat:'civil'},'treasury')===86&&
  court.courtPositiveEventValue(100,{...supportedCourtState,testChallenge:{recruitment:30}},{category:'military',stat:'military'},'army')===76,
  'court positive rewards must combine official support with the relevant challenge penalty');
const terminalAnnual={baseline:{revenue:5000,population:3000}},terminalEvent={category:'governance'},terminalInstance={};
const spentAllRisk=court.courtOptionTerminalRisk({...courtBase,treasury:200},terminalAnnual,terminalInstance,{cost:200,effect:{treasury:-200}},terminalEvent);
assert(spentAllRisk?.certain&&spentAllRisk.warning.includes('國庫耗盡'),'court must warn when a valid payment exhausts the treasury');
assert(!court.courtOptionTerminalRisk({...courtBase,treasury:200},terminalAnnual,terminalInstance,{cost:200,effect:{treasury:0,dynamicSilver:{base:50,rate:0}}},terminalEvent),'a guaranteed silver reward must prevent a false bankruptcy warning');
const failedCourtRisk=court.courtOptionTerminalRisk({...courtBase,stability:3},terminalAnnual,terminalInstance,{stat:'civil',base:55,success:{stability:2},failure:{stability:-3}},terminalEvent);
assert(!failedCourtRisk?.certain&&failedCourtRisk.outcomes.length===1&&failedCourtRisk.outcomes[0].label==='失敗'&&failedCourtRisk.outcomes[0].chance===45&&failedCourtRisk.warning.includes('民心歸零'),'court must warn for an exact-threshold failed roll without warning for success');
assert(!court.courtOptionTerminalRisk({...courtBase,stability:4},terminalAnnual,terminalInstance,{stat:'civil',base:55,success:{stability:2},failure:{stability:-3}},terminalEvent),'safe court rolls must not show a terminal warning');
assert(stateSource.indexOf('if(risk&&!await requestGameConfirm')<stateSource.indexOf('const result=resolveCourtEvent(gameState,optionIndex)')&&read('AppGovernment.html').includes('⚠️ 亡國風險・{risk.warning}'),'court risk confirmation and visible option warning must precede settlement');
const annualCourt=court.generateAnnualCourtEvents(courtBase,3,()=>.5,5000);
assert(court.COURT_CATEGORY_ORDER.length===6&&Object.values(annualCourt.pools).flat().length===14,'the six court categories must produce the expected average 14 petitions');
assert(new Set(Object.values(annualCourt.pools).flat().map(item=>item.eventId)).size===14,'annual court allocation must not duplicate an event');
assert(!Object.values(annualCourt.pools).flat().some(item=>['F02','D02'].includes(item.eventId)),'retired tribute petitions must not be generated');
const forcedAnnual={yearKey:3,baseline:{revenue:5000,army:100,population:3000},pools:{finance:[{instanceId:'i1',eventId:'F01',status:'hidden',energyPaid:false}],military:[],livelihood:[],governance:[],talent:[],tribute:[]},pendingEvent:null};
assert(court.normalizeCourtAnnual(forcedAnnual,courtBase).pools.diplomacy.length===0,'old saves must keep the current-year petitions without retroactively generating diplomacy petitions');
const retiredAnnual={...forcedAnnual,pools:{...forcedAnnual.pools,finance:[{instanceId:'f02',eventId:'F02',status:'hidden'},{instanceId:'f02-open',eventId:'F02',status:'open',energyPaid:true}],diplomacy:[{instanceId:'d02',eventId:'D02',status:'hidden'}],tribute:[{instanceId:'s01',eventId:'S01',status:'hidden'},{instanceId:'s01-open',eventId:'S01',status:'open',energyPaid:true}]},pendingEvent:{instanceId:'s01-open',eventId:'S01',category:'tribute'}};
const migratedCourt=court.normalizeCourtAnnual(retiredAnnual,courtBase);
assert(migratedCourt.pools.finance.length===1&&migratedCourt.pools.diplomacy.length===0&&migratedCourt.pools.tribute.length===1&&migratedCourt.pendingEvent?.instanceId==='s01-open','old open petitions must remain resolvable while hidden retired petitions disappear');
assert(!court.resolveCourtEvent({...courtBase,courtAnnual:retiredAnnual},1).error,'a presented legacy tribute petition must remain resolvable');
const openedCourt=court.courtOpenNext({...courtBase,courtAnnual:forcedAnnual},'finance',10);
assert(openedCourt.state.energy===90&&openedCourt.state.courtAnnual.pendingEvent?.instanceId==='i1','presenting a petition must deduct energy once and persist the pending event');
const resolvedCourt=court.resolveCourtEvent(openedCourt.state,1,()=>0);
assert(!resolvedCourt.error&&resolvedCourt.state.courtAnnual.pendingEvent===null&&resolvedCourt.state.courtAnnual.pools.finance[0].status==='resolved','court resolution must be atomic and clear the pending event');
const diplomacyAnnual={...forcedAnnual,pools:{...forcedAnnual.pools,finance:[],diplomacy:[{instanceId:'d1',eventId:'D01',status:'hidden',targetEnemyId:null}]}};
const diplomacyOpened=court.courtOpenNext({...courtBase,enemyDiplomacy:{foreign_joseon:{relation:97}},courtAnnual:diplomacyAnnual},'diplomacy',10);
assert(court.resolveCourtEvent(diplomacyOpened.state,1).error,'diplomacy requires a selected target');
const diplomacySelected=court.courtSelectDiplomacyTarget(diplomacyOpened.state,'d1','foreign_joseon');
const diplomacyResolved=court.resolveCourtEvent(diplomacySelected,1);
assert(diplomacyResolved.state.enemyDiplomacy.foreign_joseon.relation===100&&diplomacyResolved.detail.includes('邦交+3'),'diplomacy gain must stop at the relation cap');
const unusableTechAnnual={...forcedAnnual,pools:{...forcedAnnual.pools,finance:[],talent:[{instanceId:'tech1',eventId:'T11',status:'hidden',energyPaid:false}]}};
const allTechnologyIds=court.TECHNOLOGIES.map(technology=>technology.id);
const skippedTechCourt=court.courtOpenNext({...courtBase,unlockedTechs:allTechnologyIds,courtAnnual:unusableTechAnnual},'talent',10);
assert(skippedTechCourt.error&&skippedTechCourt.state.energy===100,'a technology petition with no unfinished technology must be skipped before charging energy');
const trainingAnnual={...forcedAnnual,pools:{...forcedAnnual.pools,finance:[],talent:[{instanceId:'train1',eventId:'T06',status:'hidden',energyPaid:false,targetIds:['1']}]}};
const openedTraining=court.courtOpenNext({...courtBase,courtAnnual:trainingAnnual},'talent',10);
const resolvedTraining=court.resolveCourtEvent(openedTraining.state,1,()=>0);
assert(resolvedTraining.detail.includes('老臣文治+2')&&resolvedTraining.state.ministers[0].civil===42,'official training results must name every official and show the exact civil gain');
const disasterRolls=[0,0,0,0];
const generatedDisaster=court.generateAnnualDisaster(courtBase,3,()=>disasterRolls.shift()??0);
assert(generatedDisaster.disaster?.type==='E01'&&generatedDisaster.state.activeDisasters.length===1&&generatedDisaster.state.population<courtBase.population,'eligible emergency generation must persist one crisis and apply its initial loss');
const disasterRates=[[3,5],[3,5],[2,4],[4,6],[4,7],[2,4],[3,5],[4,6],[0,0],[3,5]];
assert(court.COURT_DISASTERS.every((def,index)=>def.checkPopulationCost===disasterRates[index][0]&&def.directPopulationCost===disasterRates[index][1]),
  'all ten disaster population fees must match the approved balance');
const oldActiveDisaster={id:'existing-flood',type:'E01',severityMultiplier:2,affectedPopulationWan:60,progress:0,totalSpent:900};
assert(court.courtDisasterCost(oldActiveDisaster,'check')===480&&court.courtDisasterCost(oldActiveDisaster,'direct')===800&&
  court.courtDisasterCost({...oldActiveDisaster,progress:.25},'direct')===725,
  'old active disasters must use the new population fee without a second severity multiplier');
assert(court.courtDisasterCost({...oldActiveDisaster,type:'E09',affectedPopulationWan:1200},'direct')===400,
  'the grain-price crisis must have a flat direct cost');
let installmentState={...courtBase,treasury:1000,activeDisasters:[oldActiveDisaster]};
let installmentTotal=0;
for(let year=3;year<=6;year++){
  installmentState={...installmentState,dynastyYear:year,energy:100};
  const installment=court.resolveDisasterAttempt(installmentState,oldActiveDisaster.id,'installment',10);
  assert(!installment.error&&installment.cost===200,'each flood installment must cost a quarter of the new full price');
  installmentTotal+=installment.cost;installmentState=installment.state;
  if(year<6)assert(court.resolveDisasterAttempt(installmentState,oldActiveDisaster.id,'installment',10).error,
    'a second installment in the same dynasty year must be rejected');
}
assert(installmentTotal===800&&installmentState.activeDisasters.length===0&&installmentState.stability===73&&
  installmentState.treasury===200,'four annual installments must resolve an old disaster for exactly the full price');
const penalizedIncome=court.applyDisasterIncomePenalty({total:1000,pop:300,prov:300},{activeDisasters:[{type:'E01',progress:0,severityMultiplier:10,affectedPopulationWan:100},{type:'E04',progress:0,severityMultiplier:10,affectedPopulationWan:100}]});
assert(penalizedIncome.disasterLoss<=400&&penalizedIncome.total>=600,'combined emergency income loss must not exceed 40%');
const borderState={...courtBase,enemyDiplomacy:{foreign_joseon:{relation:0}},activeBorderCrises:[],pendingBattleLines:[],provinces:[{id:'p1',name:'京師',development:20}]};
const generatedBorder=court.prepareAnnualBorderCrisis(borderState,3,()=>0);
assert(generatedBorder.crisis?.type==='B01'&&generatedBorder.state.activeBorderCrises.length===1&&generatedBorder.state.lastBorderRaidYear===3,'border crisis must be generated once and saved');
assert(court.normalizeActiveBorderCrises([{...generatedBorder.crisis,affectedPopulationWan:Infinity,totalSpent:Infinity},
  {...generatedBorder.crisis,id:'duplicate'}, {type:'unknown',enemyId:'hui',progress:0}]).length===1&&
  court.normalizeActiveBorderCrises([{...generatedBorder.crisis,affectedPopulationWan:Infinity}])[0].affectedPopulationWan===0,
  'invalid or duplicate saved border crises must normalize safely');
const sameYearBorder=court.settleBorderYearlyLoss(generatedBorder.state,3);
assert(sameYearBorder.populationLoss===0&&sameYearBorder.stabilityLoss===0,'new border crises must wait until the next annual settlement');
const nextYearBorder=court.settleBorderYearlyLoss(generatedBorder.state,4);
assert(nextYearBorder.populationLoss>0&&nextYearBorder.stabilityLoss>0&&court.settleBorderYearlyLoss(nextYearBorder.state,4).populationLoss===0,'border losses must settle only once per year');
const combinedIncome=court.applyBorderIncomePenalty(penalizedIncome,generatedBorder.state);
assert(combinedIncome.borderLoss===Math.round(penalizedIncome.total*.049)&&combinedIncome.total===penalizedIncome.total-combinedIncome.borderLoss,'border income loss must apply after the disaster loss');
const failedInvestigation=court.resolveBorderCrisisAttempt(generatedBorder.state,generatedBorder.crisis.id,'check',10,()=>1);
assert(failedInvestigation.state.activeBorderCrises[0].progress===.25&&failedInvestigation.state.treasury===courtBase.treasury-780,'failed investigation must deduct its cost and advance progress');
const paidGovernance=court.resolveBorderCrisisAttempt(failedInvestigation.state,generatedBorder.crisis.id,'army',10);
assert(paidGovernance.completed&&paidGovernance.cost===12&&paidGovernance.state.army===88&&paidGovernance.state.activeBorderCrises.length===0&&paidGovernance.state.stability===generatedBorder.state.stability+3,'army governance must charge the population, severity, and progress based troop cost, resolve the crisis, and restore morale');
assert(court.borderCrisisCost({...generatedBorder.crisis,affectedPopulationWan:30,severityMultiplier:1,progress:0},'army')===11&&
  court.borderCrisisCost({...generatedBorder.crisis,affectedPopulationWan:100,severityMultiplier:1.4,progress:0},'army')===26&&
  court.borderCrisisCost({...generatedBorder.crisis,affectedPopulationWan:30,severityMultiplier:1,progress:.9},'army')===5,
  'border troop costs must scale with population and hostility while retaining the five-thousand minimum');
assert(court.prepareAnnualBorderCrisis(generatedBorder.state,3,()=>0).crisis===null,
  'a border crisis cannot reroll in the same year');
const occupiedEnemyState={...borderState,lastBorderRaidYear:null,activeBorderCrises:[generatedBorder.crisis]};
assert(court.prepareAnnualBorderCrisis(occupiedEnemyState,4,()=>0).crisis===null,
  'an enemy with an active persistent crisis must be excluded from new crisis generation');
assert(!contentSource.includes('const applyBorderRaidChoice=')&&!stateSource.includes('borderGeneration.affair')&&
  read('ClientRules.html').includes("item?.kind!=='border_raid'")&&read('ClientRules.html').includes('border_crisis_migrated_'),
  'one-off raids must be retired and legacy pending raids must migrate to persistent crises');
assert(contentSource.includes('foreignNationIsSubject(state,enemy.id)&&diplomacy[enemy.id].relation>=80')&&
  contentSource.includes('drawSubjectTributeItem(affair.enemyId,relation)')&&
  contentSource.includes('lastTreasureTributeYear:affair.year')&&contentSource.includes('lastForeignTributeYear:affair.year'),
  'subject-only treasure tribute or independent cooldown markers are missing');
const campaignRuleSource=contentSource.slice(contentSource.indexOf('      const ENEMIES ='),contentSource.indexOf('      const TECHNOLOGIES ='));
assert(campaignRuleSource.includes("makeCampaignStages('america',['滇東高原','滇池沿岸','昆明府'])"), 'regional campaign stage definitions are incomplete');
const campaignRuleContext={console,Math,Number,String,Object,Array,Set,Map,
  royalNewId:()=> 'test-id',enemyActualStrength:enemy=>enemy.strength,
  activeSpecialConsort:()=>false,scaledSpecialConsortValue:()=>0,scaledSpecialConsortPercent:(state,id,base)=>state?.zhaojun&&id==='wang_zhaojun'?base:0,allForeignStatesConquered:()=>false,appointedSpecialId:(state,key)=>key==='warMinister'&&state?.sunWu?'sun_wu':null,emperorPolicyBonus:()=>0,
  challengeValue:(state,key)=>Number(state?.challengeDebuffs?.[key]||0),
  challengeRank:(state,key)=>Number(state?.challengeConfig?.[key]||0),
  challengeEnemyPowerMultiplier:()=>1,challengePlayerPowerMultiplier:()=>1};
vm.createContext(campaignRuleContext);
vm.runInContext(read('ClientSharedRules.html'),campaignRuleContext);
vm.runInContext(read('ClientForeignNations.html'),campaignRuleContext);
vm.runInContext(`${policySource}\n${campaignRuleSource}
globalThis.__campaign={ENEMIES,FOREIGN_NATIONS,REGIONAL_CITIES,CAMPAIGN_TOTAL_STAGES,normalizeCampaignState,normalizeTerritoryState,warEnemyDefeated,cityAfterLoss,recoverProvinceStage,recoveryStageCount,recoveryBattleSetup,battleOutcome,battleCasualtyRange,campaignCompletedStageCount,campaignNextStage,prepareAnnualInvasions,prepareAnnualAffair,diplomacyRelationTier,diplomacyAnnualDecay,positiveDiplomacyGain,normalizeEnemyDiplomacy,enemyInvasionCooldownUntil,enemyInvasionBreakdown,invasionPowerModifier,tributeChanceForRelation,usesCampaignRules,hasConqueredAllEnemies,normalizeBattleLines,sanitizePendingBattleLines,defensePeaceBreakdown,warResultPresentation};`,campaignRuleContext);
const campaign=campaignRuleContext.__campaign;
assert(campaign.CAMPAIGN_TOTAL_STAGES===25,'campaign must contain exactly 25 stages');
assert(campaign.REGIONAL_CITIES.length===10&&new Set(campaign.REGIONAL_CITIES.map(city=>city.name)).size===10,'ten distinct regional cities are required');
const legacyRegionalSave=campaign.normalizeTerritoryState({gameId:'run_1796000000000_founder',campaignVersion:1,
  campaignProgress:{hui:{cleared:['hui_1','hui_2'],intel:{}}},conqueredEnemies:[0],
  provinces:[{id:1,name:'直隸',development:87,officials:[17,null]},{id:'land-hui',name:'回部舊地',development:113,officials:[null,20]}],
  lostProvinces:[{id:2,name:'江南',development:61,occupier:'緬甸',officials:[null,null]}]});
assert(legacyRegionalSave.regionalWarVersion===2&&legacyRegionalSave.provinces[0].name==='京師'&&legacyRegionalSave.provinces[0].development===87&&legacyRegionalSave.provinces[0].officials[0]===17&&
  legacyRegionalSave.provinces[1].id==='land-hui'&&legacyRegionalSave.provinces[1].name==='濟南'&&legacyRegionalSave.provinces[1].development===113&&
  String(legacyRegionalSave.lostProvinces[0].id)==='2'&&legacyRegionalSave.lostProvinces[0].name==='江寧'&&legacyRegionalSave.lostProvinces[0].development===61&&
  legacyRegionalSave.foreignPacifiedIds.includes('hui')&&!legacyRegionalSave.lostProvinces[0].massacredAtYear,
  'legacy city identities, progress, development and old foreign status must migrate without retroactive massacre');
assert(!campaign.warEnemyDefeated({regionalWarVersion:2,foreignPacifiedIds:[],conqueredEnemies:[0]},campaign.ENEMIES[0]),
  'new regional conquest must not mark its matching foreign state as pacified');
assert(campaign.cityAfterLoss({id:1,name:'京師',development:120},'回部',true,9).development===40&&
  campaign.cityAfterLoss({id:2,name:'江寧',development:10},'回部',true,9).development===10&&
  campaign.cityAfterLoss({id:3,name:'濟南',development:180},'回部',false,9).development===180,
  'massacre must reset development only on a rolled loss and never increase it');
const recoveryBase={campaignVersion:1,regionalWarVersion:2,recoveryProgress:{},
  provinces:[{id:'capital',name:'京師'}],lostProvinces:[{id:'xian',name:'西安',regionId:'three_feudatories',development:93,officials:[5,6],occupier:'沙俄'},
    {id:'jiangning',name:'江寧',development:50,occupier:'沙俄'}]};
const nativeCapital={id:'lost-capital',name:'京師',development:77,occupier:'阿瑜陀耶王國'};
const nativeSetup=campaign.recoveryBattleSetup(recoveryBase,nativeCapital);
assert(nativeSetup.region===null&&nativeSetup.enemy.id==='foreign_ayutthaya'&&nativeSetup.stages.length===1&&
  nativeSetup.stages[0].silverCost===500&&nativeSetup.stages[0].energyCost===20&&
  campaign.recoveryStageCount(recoveryBase,nativeCapital)===1,
  'a native city occupied by a current foreign nation must use its actual occupier and one recapture stage');
const unknownOccupier=campaign.recoveryBattleSetup(recoveryBase,{id:'old-capital',name:'江寧',occupier:'封存舊國'});
assert(unknownOccupier.source==='compatibility'&&unknownOccupier.enemy.strength===100&&unknownOccupier.stages.length===1,
  'unmapped old occupiers must use a stable 100-power compatibility baseline rather than the last selected region');
const regionalRecovery=campaign.recoveryBattleSetup(recoveryBase,recoveryBase.lostProvinces[0]);
assert(regionalRecovery.region.id==='three_feudatories'&&regionalRecovery.enemy.id==='russia'&&regionalRecovery.stages.length===3,
  'identified regional recapture must preserve its original campaign stages and occupied-country power');
const capitalRecovered=campaign.recoverProvinceStage({...recoveryBase,lostProvinces:[nativeCapital]},nativeCapital.id);
assert(capitalRecovered.provinces.some(province=>province.id===nativeCapital.id&&province.development===77)&&
  capitalRecovered.lostProvinces.length===0,'one successful native-city recapture must restore the original territory ID and development');
const attackLossRange=campaign.battleCasualtyRange(100,85,'ATTACK',{},.65);
const guardedAttackRange=campaign.battleCasualtyRange(100,85,'ATTACK',{specialId:'xu_da'},.65);
const defenseLossRange=campaign.battleCasualtyRange(100,50,'DEFEND',{specialId:'zhao_yun'});
assert(attackLossRange.min===3&&attackLossRange.max===26&&guardedAttackRange.min===2&&guardedAttackRange.max===22&&
  defenseLossRange.min===15&&defenseLossRange.max===30&&defenseLossRange.results.some(result=>result.kind==='draw'),
  'attack and defense loss ranges must follow actual outcome rates, stage multipliers and vice-general skills');
assert(warSource.includes('recoveryProvinceId:selected?.id??null')&&
  warSource.includes("['THRONE','COURT','MEMORIAL'].includes(currentView)")&&
  warSource.includes("battleCasualtyRange(ourTroops,winRate,'ATTACK'")&&
  warSource.includes("battleCasualtyRange(info.ourTroops,info.winRate,'DEFEND'"),
  'recovery entry, decision resources, and both casualty previews must be wired into the UI');
const recoveryOne=campaign.recoverProvinceStage(recoveryBase,'xian');
const recoveryTwo=campaign.recoverProvinceStage(recoveryOne,'xian');
const recoveryThree=campaign.recoverProvinceStage(recoveryTwo,'xian');
assert(campaign.recoveryStageCount(recoveryBase,recoveryBase.lostProvinces[0])===3&&
  recoveryOne.recoveryProgress.xian===1&&recoveryTwo.recoveryProgress.xian===2&&recoveryTwo.lostProvinces.length===2&&
  recoveryThree.recovered.length===1&&recoveryThree.recovered[0].id==='xian'&&recoveryThree.provinces.find(p=>p.id==='xian').development===93&&
  recoveryThree.provinces.find(p=>p.id==='xian').officials.every(id=>id==null)&&recoveryThree.lostProvinces.length===1&&
  !('xian' in recoveryThree.recoveryProgress),
  'three-stage recapture must persist progress and restore only the chosen original city');
const challengeRecovery=campaign.recoverProvinceStage({...recoveryBase,gameMode:'challenge',challengeConfig:{enemyPower:2}},'xian');
assert(challengeRecovery.gameMode==='challenge'&&campaign.recoveryStageCount(challengeRecovery,challengeRecovery.lostProvinces[0])===3&&
  challengeRecovery.recoveryProgress.xian===1&&
  challengeRecovery.lostProvinces.some(province=>province.id==='xian'),
  'challenge mode recapture must advance its stage without losing the original city or game mode');
const freshCampaign=campaign.normalizeCampaignState({campaignVersion:1,campaignProgress:{},campaignStats:{},provinces:[],lostProvinces:[]});
assert(campaign.campaignCompletedStageCount(freshCampaign)===0&&campaign.campaignNextStage(freshCampaign,'hui').name==='山東北境','fresh campaign must begin at the first regional stage');
const legacyCampaign=campaign.normalizeCampaignState({gameWon:true,provinces:[],lostProvinces:[],conqueredEnemies:[]});
assert(!campaign.usesCampaignRules(legacyCampaign)&&campaign.campaignCompletedStageCount(legacyCampaign)===0,'legacy saves must remain on the classic rules instead of auto-upgrading');
const migratedLegacyCampaign=campaign.normalizeCampaignState({
  gameId:'run_1795930000000_old',dynastyId:'dynasty_run_1795930000000_old',campaignVersion:1,
  campaignProgress:{hui:{cleared:['hui_1'],intel:{hui_2:2}}},campaignStats:{attackWins:1},provinces:[],lostProvinces:[]
});
assert(!campaign.usesCampaignRules(migratedLegacyCampaign)&&Object.keys(migratedLegacyCampaign.campaignProgress).length===0,
  'a pre-v1.5.1 dynasty stamped as campaign mode must be restored to classic rules');
const inheritedLegacyCampaign=campaign.normalizeCampaignState({
  gameId:'run_1796000000000_heir',dynastyId:'dynasty_run_1795930000000_old',campaignVersion:1,provinces:[],lostProvinces:[]
});
assert(!campaign.usesCampaignRules(inheritedLegacyCampaign),'succession must use the dynasty creation time, not the new emperor game ID');
assert(!campaign.usesCampaignRules(campaign.normalizeCampaignState({
  gameId:'run_1796000000000_heir',emperorHistory:[{gameId:'run_1795930000000_founder'}],campaignVersion:1,provinces:[],lostProvinces:[]
})),'legacy succession without dynastyId must fall back to the founding reign');
const postCampaignLaunch=campaign.normalizeCampaignState({
  gameId:'run_1795940000000_new',dynastyId:'dynasty_run_1795940000000_new',campaignVersion:1,campaignProgress:{},provinces:[],lostProvinces:[]
});
assert(campaign.usesCampaignRules(postCampaignLaunch),'a dynasty created after v1.5.1 must retain campaign rules');
assert(read('ClientRules.html').includes('campaignVersion:campaignRulesVersionOf(saved)')&&
  read('AppState.html').includes('const draft=!replacing&&cloudDraftRef.current||(()=>{'),
  'local saves or pending cloud drafts do not use the legacy dynasty migration');
assert(contentSource.includes('【舊王朝相容】')&&contentSource.includes('依永久王朝建立時間判定'),
  'war manual does not explain legacy dynasty classification');
const annualBase=campaign.normalizeCampaignState({campaignVersion:1,campaignProgress:{},campaignStats:{},provinces:[],lostProvinces:[],enemyDiplomacy:{},royalMarriages:[],unlockedTechs:[],ministers:[],army:50});
const quietAnnual=campaign.prepareAnnualInvasions(annualBase,1,()=>1);
assert(quietAnnual.enemyDiplomacy.foreign_joseon.relation===78,'campaign annual relationship decay must be 2');
const frontState=structuredClone(annualBase);
frontState.campaignProgress.hui.cleared=['hui_1'];
const frontAnnual=campaign.prepareAnnualInvasions(frontState,3,()=>0);
assert(frontAnnual.pendingBattleLines.length===1&&frontAnnual.pendingBattleLines[0].kind==='campaign'&&frontAnnual.pendingBattleLines[0].campaignStageId==='hui_1','front counterattack must target only the latest cleared stage');
const calmFront=campaign.prepareAnnualInvasions({...frontState,stability:90},3,()=>.16);
const activeFront=campaign.prepareAnnualInvasions({...frontState,stability:90},3,()=>.14);
assert(calmFront.pendingBattleLines.length===0&&activeFront.pendingBattleLines.length===1&&activeFront.pendingBattleLines[0].kind==='campaign'&&
  activeFront.pendingBattleLines[0].attackers[0].name==='濟南'&&activeFront.lastNationalInvasionYear==null,
  'morale-90 local front must use a 15% independent roll without changing foreign truce');
const classicAnnualBase=campaign.normalizeCampaignState({campaignVersion:0,provinces:[],lostProvinces:[],conqueredEnemies:[],enemyDiplomacy:{},royalMarriages:[],unlockedTechs:[],ministers:[],army:50});
const classicQuietAnnual=campaign.prepareAnnualInvasions(classicAnnualBase,1,()=>1);
assert(classicQuietAnnual.enemyDiplomacy.foreign_joseon.relation===77,'classic annual relationship decay must be 3');
const classicAggressiveAnnual=campaign.prepareAnnualInvasions({...classicAnnualBase,provinces:[{id:'capital',name:'京師',development:20,officials:[null,null]}]},3,()=>0);
assert(classicAggressiveAnnual.pendingBattleLines.every(line=>line.kind!=='campaign'),'classic rules must never create campaign-front counterattacks');
assert(classicAggressiveAnnual.pendingBattleLines.flatMap(line=>line.attackers).length<=2,'annual invasion must cap attacking countries at two');
const openingProtected=campaign.prepareAnnualInvasions({...classicAnnualBase,provinces:[{id:'capital',name:'京師',development:20,officials:[null,null]}]},2,()=>0);
assert(openingProtected.pendingBattleLines.length===0,'dynasty years one and two must be protected from invasion');
const nationalTruce=campaign.prepareAnnualInvasions({...classicAnnualBase,lastNationalInvasionYear:3,provinces:[{id:'capital',name:'京師',development:20,officials:[null,null]}]},4,()=>0);
assert(nationalTruce.pendingBattleLines.length===0,'the full year after an invasion must be a national truce');
const deterredDiplomacy=campaign.normalizeEnemyDiplomacy(Object.fromEntries(campaign.FOREIGN_NATIONS.map(enemy=>[enemy.id,
  enemy.id==='foreign_joseon'?{relation:50,lastInvasionYear:3,invasionCooldownUntilYear:8,nextInvasionPowerReduction:.15}:{relation:50,invasionCooldownUntilYear:8}])));
assert(campaign.enemyInvasionCooldownUntil(deterredDiplomacy.foreign_joseon)===8&&deterredDiplomacy.foreign_joseon.nextInvasionPowerReduction===.15,'saved Yue Fei or Qi Jiguang deterrence did not normalize');
const deterredAnnual=campaign.prepareAnnualInvasions({...classicAnnualBase,enemyDiplomacy:deterredDiplomacy,provinces:[{id:'capital',name:'京師',development:20,officials:[null,null]}]},8,()=>0);
assert(deterredAnnual.pendingBattleLines.length===0,'Yue Fei cooldown must block invasion through its stored final year');
const weakenedDiplomacy=campaign.normalizeEnemyDiplomacy(Object.fromEntries(campaign.FOREIGN_NATIONS.map(enemy=>[enemy.id,enemy.id==='foreign_joseon'?{relation:0,lastInvasionYear:null,nextInvasionPowerReduction:.15}:{relation:50,invasionCooldownUntilYear:3}])));
const weakenedAnnual=campaign.prepareAnnualInvasions({...classicAnnualBase,enemyDiplomacy:weakenedDiplomacy,provinces:[{id:'capital',name:'京師',development:20,officials:[null,null]}]},3,()=>0);
const weakenedAttacker=weakenedAnnual.pendingBattleLines.flatMap(line=>line.attackers).find(attacker=>attacker.enemyId==='foreign_joseon');
assert(weakenedAttacker?.invasionPowerMultiplier===.85&&weakenedAnnual.enemyDiplomacy.foreign_joseon.nextInvasionPowerReduction===0,'Qi Jiguang deterrence must weaken and then clear on the next generated invasion');
assert(campaign.invasionPowerModifier(1.25)===1&&campaign.invasionPowerModifier(1.5)===.8&&campaign.invasionPowerModifier(1.76)===.6,'invasion power bands are incorrect');
const baseOddsState={...classicAnnualBase,dynastyYear:3,enemyDiplomacy:Object.fromEntries(campaign.FOREIGN_NATIONS.map(enemy=>[enemy.id,{relation:50,lastInvasionYear:null}])),provinces:[{id:'capital',name:'京師',development:20,officials:[null,null]}]};
const noInvasionProduct=campaign.FOREIGN_NATIONS.reduce((product,enemy)=>product*(1-campaign.enemyInvasionBreakdown(enemy,baseOddsState,campaign.FOREIGN_NATIONS,3,baseOddsState.provinces[0]).rawChance),1);
assert(1-noInvasionProduct>0&&1-noInvasionProduct<1,'ten nations must combine to a valid annual invasion chance before truce');
const normalInvasion=campaign.enemyInvasionBreakdown(campaign.FOREIGN_NATIONS[0],baseOddsState,campaign.FOREIGN_NATIONS,3,baseOddsState.provinces[0]);
const sunWuInvasion=campaign.enemyInvasionBreakdown(campaign.FOREIGN_NATIONS[0],{...baseOddsState,sunWu:true},campaign.FOREIGN_NATIONS,3,baseOddsState.provinces[0]);
assert(Math.abs(sunWuInvasion.chance-normalInvasion.chance*.9)<1e-12&&sunWuInvasion.sunWuMultiplier===.9,'Sun Wu must multiply the final eligible invasion chance by 0.9');
assert(campaign.diplomacyRelationTier(19)==='敵對'&&campaign.diplomacyRelationTier(80)==='親善'&&campaign.diplomacyRelationTier(100)==='至交','diplomacy relationship tiers are incorrect');
assert(campaign.positiveDiplomacyGain({zhaojun:true},6)===7&&campaign.positiveDiplomacyGain({},6)===6,
  'Wang Zhaojun must increase positive diplomacy gains by the active scaled percentage');
assert(campaign.tributeChanceForRelation(80)===.25&&campaign.tributeChanceForRelation(90)===.4&&campaign.tributeChanceForRelation(100)===.6,'tribute relationship chances are incorrect');
assert(!contentSource.includes('const applyAnnualDisasterChoice=')&&!contentSource.includes('const ANNUAL_DISASTERS='),'retired annual disaster actions should be removed');
const disasterAffair=campaign.prepareAnnualAffair({...classicAnnualBase,dynastyYear:3,provinces:[{id:'capital',name:'京師',development:20,officials:[null,null]}],pendingBattleLines:[]},3,()=>0);
assert(disasterAffair==null||disasterAffair.kind==='tribute','legacy annual-affair preparation must no longer create duplicate disasters');
const peaceProvince={id:'capital',name:'京師',officials:[null,null]};
const oldBattleLine=campaign.normalizeBattleLines([{id:'old',provinceId:'capital',provinceName:'京師',attackers:[{enemyId:'hui',strength:100}]}],[peaceProvince])[0];
assert(!oldBattleLine.peaceAttempted&&!oldBattleLine.peaceSucceeded&&oldBattleLine.peaceEnvoyId===null&&oldBattleLine.peaceSilver===300,
  'old battle-line saves must default to an unused peace attempt');
const savedPeaceLine=campaign.normalizeBattleLines([{...oldBattleLine,peaceAttempted:true,peaceSucceeded:true,peaceEnvoyId:7,peaceEnvoyName:'張使臣',peaceSilver:600,peaceChance:65,assignedTroops:30,commanderId:8}],[peaceProvince])[0];
assert(savedPeaceLine.peaceSucceeded&&savedPeaceLine.peaceEnvoyId===7&&savedPeaceLine.peaceSilver===600&&savedPeaceLine.peaceChance===65&&savedPeaceLine.assignedTroops===0&&savedPeaceLine.commanderId===null,
  'successful peace state must persist while clearing the battle deployment');
const mergedPeaceLine=campaign.normalizeBattleLines([
  {...oldBattleLine,peaceAttempted:true,peaceSucceeded:true,peaceEnvoyId:7},
  {...oldBattleLine,id:'duplicate',attackers:[{enemyId:'japan',strength:90}]}
],[peaceProvince])[0];
assert(!mergedPeaceLine.peaceAttempted&&!mergedPeaceLine.peaceSucceeded&&mergedPeaceLine.peaceEnvoyId===null&&mergedPeaceLine.attackers.length===2,
  'repairing duplicate fronts must merge attackers and reset a stale peace resolution');
const validFrontLine={id:'front',kind:'campaign',campaignEnemyId:'hui',campaignStageId:'hui_1',attackers:[{enemyId:'hui',strength:100}]};
assert(campaign.sanitizePendingBattleLines([validFrontLine],frontState).length===1,
  'latest campaign counterattack must survive battle-line sanitation');
const advancedFrontState=structuredClone(frontState);
advancedFrontState.campaignProgress.hui.cleared=['hui_1','hui_2'];
assert(campaign.sanitizePendingBattleLines([validFrontLine],advancedFrontState).length===0,
  'stale campaign counterattack must be removed instead of permanently blocking defense');
assert(campaign.sanitizePendingBattleLines([oldBattleLine],{...classicAnnualBase,provinces:[]}).length===0,
  'battle line targeting a missing province must be removed');
const envoy={civil:90,loyalty:90};
const normalPeaceState={enemyDiplomacy:{hui:{relation:50}},challengeConfig:{enemyPower:0}};
assert(campaign.defensePeaceBreakdown(normalPeaceState,oldBattleLine,envoy,300).chance===55&&
  campaign.defensePeaceBreakdown(normalPeaceState,oldBattleLine,envoy,600).chance===65&&
  campaign.defensePeaceBreakdown(normalPeaceState,oldBattleLine,envoy,1000).chance===80,
  'peace offers must use the confirmed civil, loyalty and silver bonuses');
const hardestPeace=campaign.defensePeaceBreakdown({gameMode:'challenge',enemyDiplomacy:{foreign_joseon:{relation:0},foreign_tokugawa:{relation:0},foreign_russia:{relation:0}},challengeConfig:{enemyPower:3}},
  {...oldBattleLine,attackers:[{enemyId:'foreign_joseon'},{enemyId:'foreign_tokugawa'},{enemyId:'foreign_russia'}]},{civil:0,loyalty:0},300);
assert(campaign.defensePeaceBreakdown({enemyDiplomacy:{foreign_joseon:{relation:100}}},{...oldBattleLine,attackers:[{enemyId:'foreign_joseon'}]},{civil:100,loyalty:100},1000).chance===90&&
  hardestPeace.challengePenalty===15&&hardestPeace.chance===10,
  'peace chance must clamp to 10–90 after relationship, coalition and challenge modifiers');
assert(campaign.warResultPresentation('glorious').headline==='大獲全勝'&&campaign.warResultPresentation('mixed').headline==='勝敗互見'&&
  campaign.warResultPresentation('peace').headline==='談和息兵','war-result headline mapping is incomplete');
const classicUnified={...classicAnnualBase,conqueredEnemies:campaign.ENEMIES.map((_,index)=>index),
  provinces:[{id:1,name:'京師'},{id:2,name:'江寧'},...campaign.REGIONAL_CITIES.map((city,index)=>({id:`homeland-${index}`,name:city.name,regionId:city.id,officials:[null,null]}))],pendingBattleLines:[]};
assert(campaign.hasConqueredAllEnemies(classicUnified),'classic victory must require all ten regions');
assert(!campaign.hasConqueredAllEnemies({...classicUnified,lostProvinces:[{id:'homeland-0',name:campaign.REGIONAL_CITIES[0].name,occupier:campaign.ENEMIES[1].name}],provinces:classicUnified.provinces.filter(p=>p.id!=='homeland-0')}),'classic victory must be blocked while a region is lost');

// Exercise the cloud API with separate Drive and Sheets stores and injectable write failures.
const cloudRows=[];
const cloudFiles=new Map();
const cloudSummaryCache=new Map();
let failIndexWrite=false,failFlush=false,cloudLockBusy=false,cloudUuid=0;
const cloudSheet={
  getLastRow:()=>cloudRows.length+1,
  getRange:(start,column,count,width)=>({
    getValues:()=>cloudRows.slice(start-2,start-2+count).map(row=>row.slice(column-1,column-1+width)),
    setValues:([values])=>{
      if(failIndexWrite)throw new Error('index write failed');
      cloudRows[start-2].splice(column-1,values.length,...values);
    }
  }),
  appendRow:values=>{
    if(failIndexWrite)throw new Error('index write failed');
    cloudRows.push([...values]);
  },
  deleteRow:row=>cloudRows.splice(row-2,1)
};
const cloudDriveFolder={
  getFilesByName:name=>{
    const matches=[...cloudFiles.values()].filter(file=>file.getName()===name);
    return {hasNext:()=>matches.length>0,next:()=>matches.shift()};
  },
  createFile:({name,raw,parent='folder'})=>{
    const id='file-'+(cloudFiles.size+1);
    let trashed=false;
    const file={
      getId:()=>id, getName:()=>name, getLastUpdated:()=>new Date(1000), isTrashed:()=>trashed,
      getParents:()=>{let more=true;return {hasNext:()=>more,next:()=>{more=false;return {getId:()=>parent};}};},
      setTrashed:value=>{trashed=value;}, getBlob:()=>({getDataAsString:()=>raw})
    };
    cloudFiles.set(id,file);
    return file;
  }
};
const cloudApiContext={
  console:{error(){},warn(){}},
  LockService:{getScriptLock:()=>({waitLock(){},tryLock:()=>!cloudLockBusy,releaseLock(){}})},
  SpreadsheetApp:{flush:()=>{if(failFlush)throw new Error('flush reply lost');}},
  CacheService:{getScriptCache:()=>({get:key=>cloudSummaryCache.get(key),put:(key,value)=>cloudSummaryCache.set(key,value)})},
  DriveApp:{
    getFolderById:()=>cloudDriveFolder,
    getFileById:id=>{
      const file=cloudFiles.get(id);
      if(!file)throw new Error('missing Drive file');
      return file;
    }
  },
  Utilities:{newBlob:(raw,type,name)=>({raw,name})},
  cloudSheet,hash:value=>createHash('sha256').update(value).digest('base64url'),
  newId:()=>String(++cloudUuid)
};
vm.createContext(cloudApiContext);
vm.runInContext(`${cloudServer}
qcsUser_ = token => ({id: token, name: token});
qcsSheet_ = () => cloudSheet;
qcsProperties_ = () => ({getProperty: () => 'folder'});
qcsSha256_ = hash;
qcsRandom_ = newId;
`,cloudApiContext);
const {listCloudSaves,loadCloudSave,downloadRawCloudSave,saveCloudGame,renameCloudSave,deleteCloudSave}=cloudApiContext;
assert(cloudApiContext.qcsSummary_({gameId:'run_1796000000000_heir',dynastyId:'dynasty_run_1795930000000_old',campaignVersion:1}).campaignRulesVersion===0,
  'cloud summary must restore a pre-v1.5.1 dynasty to classic rules');
assert(cloudApiContext.qcsSummary_({gameId:'run_1796000000000_heir',emperorHistory:[{gameId:'run_1795930000000_founder'}],campaignVersion:1}).campaignRulesVersion===0,
  'cloud summary without dynastyId must use the founding reign');
assert(cloudApiContext.qcsSummary_({gameId:'run_1795940000000_new',dynastyId:'dynasty_run_1795940000000_new',campaignVersion:1}).campaignRulesVersion===1,
  'cloud summary changed a post-v1.5.1 campaign dynasty');
const progressSummary=cloudApiContext.qcsSummary_({gameId:'run_1795940000000_new',dynastyId:'dynasty_run_1795940000000_new',
  campaignVersion:1,dynastyYear:14,army:88,provinces:[{id:'capital'}],
  campaignProgress:{first:{cleared:['a','b']}},expedition:{A:{countries:{viet:{completionClaimed:true}}},B:{highestCleared:27}}});
assert(progressSummary.dynastyYear===14&&progressSummary.provinceCount===1&&progressSummary.domesticCleared===2&&
  progressSummary.expeditionCountries===1&&progressSummary.endlessHighest===27,
  'cloud comparison summary must read actual gameplay progress without changing save data');
const cloudPayload=(gameId,dynastyId,year)=>({version:2,savedAt:1,gameState:{gameId,dynastyId,year,ministers:[],provinces:[]},logs:[]});
const legacyPayload=cloudPayload('run_old','dynasty_old',8);
const legacyFile=cloudDriveFolder.createFile({name:`save_${cloudApiContext.hash('player').slice(0,12)}_1.json`,raw:JSON.stringify(legacyPayload)});
cloudRows.push(['player',1,'舊檔',legacyFile.getId(),1,1,'',2,'run_old']);
const legacySlot=listCloudSaves('player').slots[0];
assert(legacySlot.year===8&&legacySlot.dynastyId==='dynasty_old','legacy summary must come from the validated Drive payload');
assert(loadCloudSave('player',1,1,legacySlot.slotIdentity).payload.gameState.gameId==='run_old','legacy raw save must remain readable');
cloudLockBusy=true;
assert(listCloudSaves('player').slots[0].year===8&&loadCloudSave('player',1,1,legacySlot.slotIdentity).ok,
  'cloud list and load should remain available while another write holds the script lock');
const lockBusyResult=saveCloudGame('player',1,'舊檔',cloudPayload('run_old','dynasty_old',9),1,'run_old',legacySlot.slotIdentity);
assert(lockBusyResult.busy&&!lockBusyResult.conflict&&cloudRows[0][4]===1,
  'a busy write must report a retryable error without changing the slot revision');
cloudLockBusy=false;
const originalCloudRead=cloudApiContext.qcsReadFile_;
cloudApiContext.qcsReadFile_=(row,includePayload)=>{
  const result=originalCloudRead(row,includePayload);
  if(includePayload&&row.slot===1)cloudRows[0][4]+=1;
  return result;
};
assert(loadCloudSave('player',1,1,legacySlot.slotIdentity).conflict,
  'a slot changed during lock-free reading must not return a stale payload');
cloudApiContext.qcsReadFile_=originalCloudRead;
cloudRows[0][4]-=1;
const cloudRunnerSource=read('ClientShell.html').split('      const emperorAvatarDataBytes=')[0];
let clientCloudCalls=0;
const clientCloudWaits=[];
const scriptRunner={
  withSuccessHandler(handler){this.success=handler;return this;},
  withFailureHandler(handler){this.failure=handler;return this;},
  saveCloudGame(){clientCloudCalls++;this.success(clientCloudCalls<3?
    {ok:false,busy:true,error:'雲端忙碌'}:{ok:true,revision:2});}
};
const clientGasContext={google:{script:{run:scriptRunner}},setTimeout:(callback,ms)=>{clientCloudWaits.push(ms);callback();}};
vm.createContext(clientGasContext);
vm.runInContext(read('ClientPlatform.html')+'\n'+cloudRunnerSource+'\nglobalThis.callCloud=qingCloudGas;',clientGasContext);
const recoveredSync=await clientGasContext.callCloud('saveCloudGame');
assert(recoveredSync.ok&&clientCloudCalls===3&&clientCloudWaits.join(',')==='800,1600',
  'cloud writes must retry only structured lock-busy responses with bounded delay');
let rankedCloudCalls=0;clientCloudWaits.length=0;
scriptRunner.beginRankedAttempt=function(){rankedCloudCalls++;this.success(rankedCloudCalls<3?
  {ok:false,busy:true,error:'戰事核對暫時繁忙'}:{ok:true,sequence:1,rolls:Array(8).fill(.5)});};
const rankedCloudReply=await clientGasContext.callCloud('beginRankedAttempt');
assert(rankedCloudReply.ok&&rankedCloudCalls===3&&clientCloudWaits.join(',')==='400,800',
  'battle verification must retry brief lock contention without waiting on a full-screen loader');
let receiptCloudCalls=0;clientCloudWaits.length=0;
scriptRunner.syncRankedAttempts=function(){receiptCloudCalls++;this.success(receiptCloudCalls<3?
  {ok:false,busy:true,error:'挑戰紀錄暫時繁忙'}:{ok:true,sequence:2});};
const receiptCloudReply=await clientGasContext.callCloud('syncRankedAttempts');
assert(receiptCloudReply.ok&&receiptCloudCalls===3&&clientCloudWaits.join(',')==='400,800'&&
  stateSource.includes('qingPlatform.rankVerification.syncAttempts(')&&stateSource.includes('rankedAcknowledgeProof(current,result.sequence)'),
  'background receipt upload must retry contention and acknowledge only stored attempts');
scriptRunner.saveCloudGame=function(){clientCloudCalls++;this.success({ok:false,conflict:true,error:'版本衝突'});};
let conflictStopped=false;
try{await clientGasContext.callCloud('saveCloudGame');}catch(error){conflictStopped=error.conflict===true;}
assert(conflictStopped&&clientCloudCalls===4,'real slot conflicts must not be retried as lock contention');
const successor=cloudPayload('run_heir','dynasty_old',1);
failIndexWrite=true;
assert(!saveCloudGame('player',1,'舊檔',successor,1,'run_old',legacySlot.slotIdentity).ok&&!legacyFile.isTrashed()&&
  loadCloudSave('player',1,1,legacySlot.slotIdentity).payload.gameState.gameId==='run_old','failed index update changed the previous save');
const fileCount=cloudFiles.size;
failIndexWrite=false;
const synced=saveCloudGame('player',1,'舊檔',successor,1,'run_old',legacySlot.slotIdentity);
assert(synced.ok&&synced.gameId==='run_heir'&&synced.slotIdentity===legacySlot.slotIdentity&&cloudFiles.size===fileCount,'succession must reuse the pending file and preserve slot identity');
assert(loadCloudSave('player',1,1,synced.slotIdentity).conflict,'a stale list revision must not load a different snapshot');
assert(saveCloudGame('player',1,'舊檔',legacyPayload,1,'run_old',synced.slotIdentity).conflict,'another tab must not overwrite a newer revision');
const restarted=cloudPayload('run_restart','dynasty_restart',1);
assert(saveCloudGame('player',1,'重開',restarted,2,'run_heir',synced.slotIdentity,'restart-a').conflict,
  'an occupied slot must reject a different dynasty without explicit replacement');
assert(saveCloudGame('player',1,'重開',restarted,2,'run_heir','wrong-identity','restart-a',true).conflict,
  'explicit replacement must reject a stale slot identity');
const restartedSave=saveCloudGame('player',1,'重開',restarted,2,'run_heir',synced.slotIdentity,'restart-a',true);
assert(restartedSave.ok&&restartedSave.revision===3&&restartedSave.slotIdentity===synced.slotIdentity&&
  loadCloudSave('player',1,3,restartedSave.slotIdentity).payload.gameState.gameId==='run_restart',
  'explicit same-slot replacement must atomically install the new dynasty and preserve slot identity');
const replayedRestart=saveCloudGame('player',1,'重開',restarted,2,'run_heir',synced.slotIdentity,'restart-a',true);
assert(replayedRestart.ok&&replayedRestart.payload.gameState.gameId==='run_restart',
  'retrying a completed replacement must return the committed snapshot');
assert(saveCloudGame('player',1,'其他',cloudPayload('run_other','dynasty_other',1),2,'run_heir',synced.slotIdentity,'restart-b',true).conflict,
  'a stale replacement revision must not overwrite the committed new game');
assert(saveCloudGame('player',2,'重複',restarted,0).conflict,'the same dynasty must not acquire a second slot');
const fresh=cloudPayload('run_fresh','dynasty_fresh',1);
failFlush=true;
assert(!saveCloudGame('player',2,'新檔',fresh,0,'','','request-a').ok,'flush reply failure must be reported');
failFlush=false;
const afterFlushSize=cloudFiles.size;
const replayed=saveCloudGame('player',2,'新檔',fresh,0,'','','request-a');
assert(replayed.ok&&replayed.payload.gameState.gameId==='run_fresh'&&cloudFiles.size===afterFlushSize&&cloudRows.length===2,'retry must retrieve the committed creation without duplicating it');
assert(saveCloudGame('player',2,'新檔',fresh,0,'','','request-b').conflict,'different creation cannot take over an occupied slot');
assert(renameCloudSave('player',2,'改名',1,replayed.slotIdentity).ok,'rename should preserve verified identity');
const renamedProgressSlot=listCloudSaves('player').slots.find(slot=>slot.slot===2);
assert(renamedProgressSlot.contentSavedAt===replayed.contentSavedAt&&renamedProgressSlot.name==='改名'&&renamedProgressSlot.revision===2,
  'renaming a slot must not change its last gameplay save time');
assert(deleteCloudSave('player',2,2,replayed.slotIdentity).ok,'healthy file can be deleted by the requested revision');
const replacement=saveCloudGame('player',2,'重建',fresh,0,'','','request-a');
assert(replacement.ok&&replacement.slotIdentity!==replayed.slotIdentity&&
  loadCloudSave('player',2,1,replayed.slotIdentity).conflict,'deleting and recreating a slot must not accept a stale identity with the same revision');
assert(listCloudSaves('different-player').slots.length===0,'one account must not see another account’s slots');
cloudFiles.get(cloudRows[1][3]).setTrashed(true);
assert(listCloudSaves('player').slots[1].status==='review'&&
  !saveCloudGame('player',2,'覆寫',fresh,0,'','','request-a').ok,'trashed file must remain protected even when its summary was cached');
cloudRows.push([...cloudRows[0]]);
assert(listCloudSaves('player').slots[0].status==='review'&&!loadCloudSave('player',1,2,synced.slotIdentity).ok,'duplicate index rows must not resolve to an arbitrary save');

const legacyName=(user,slot)=>`save_${cloudApiContext.hash(user).slice(0,12)}_${slot}.json`;
const putLegacy=(slot,gameId,payload,name=legacyName('player',slot),parent='folder')=>{
  const file=cloudDriveFolder.createFile({name,raw:JSON.stringify(payload),parent});
  cloudRows.push(['player',slot,'相容檔',file.getId(),1,1,'',1,gameId]);
  return file;
};
const brokenUser='broken-player',brokenName=`save_${cloudApiContext.hash(brokenUser).slice(0,12)}_1_broken.json`;
const brokenFile=cloudDriveFolder.createFile({name:brokenName,raw:''});
cloudRows.push([brokenUser,1,'需核對原檔',brokenFile.getId(),1,1,'',1,'run_broken']);
assert(listCloudSaves(brokenUser).slots[0].status==='review' && !loadCloudSave(brokenUser,1,1,'').ok,
  'an empty cloud file must remain blocked from loading');
const rawBroken=downloadRawCloudSave(brokenUser,1);
assert(rawBroken.ok && rawBroken.empty && rawBroken.raw==='',
  'a reviewed empty file must remain downloadable through its own account');
assert(!downloadRawCloudSave('different-player',1).ok,
  'another account must not download the reviewed raw file');
const misownedFile=cloudDriveFolder.createFile({name:`save_${cloudApiContext.hash(brokenUser).slice(0,12)}_2_wrong.json`,
  raw:JSON.stringify({cloudSaveFormat:1,userId:'different-player',slot:2,payload:cloudPayload('run_other','dynasty_other',1)})});
cloudRows.push([brokenUser,2,'歸屬不符',misownedFile.getId(),1,1,'',1,'run_other']);
assert(!downloadRawCloudSave(brokenUser,2).ok,
  'raw download must reject a file that explicitly belongs to another account');
putLegacy(3,'run_renamed',{gameState:cloudPayload('run_renamed','dynasty_renamed',4).gameState},'以前的存檔.json');
const renamed=listCloudSaves('player').slots.find(slot=>slot.slot===3);
assert(renamed.gameId==='run_renamed'&&loadCloudSave('player',3,1,renamed.slotIdentity).payload.logs.length===0,
  'verified renamed legacy save should load even without historical logs');
const inherited=cloudPayload('run_inherited','dynasty_inherited',1);
inherited.gameState.emperorHistory=[{gameId:'run_predecessor',successorId:'heir'}];
const originalRecovery=putLegacy(4,'run_predecessor',inherited);
const recovery=listCloudSaves('player').slots.find(slot=>slot.slot===4);
assert(recovery.status==='recoverable'&&!loadCloudSave('player',4,1,recovery.slotIdentity).ok&&
  loadCloudSave('player',4,1,recovery.slotIdentity,true).payload.gameState.gameId==='run_inherited'&&
  !loadCloudSave('player',4,1,'different-file',true).ok,'successor may only use the verified local recovery path');
assert(!saveCloudGame('player',4,'新檔',inherited,1,'run_predecessor',recovery.slotIdentity).ok&&
  !renameCloudSave('player',4,'改名',1,recovery.slotIdentity).ok&&!deleteCloudSave('player',4,1,recovery.slotIdentity).ok&&
  !originalRecovery.isTrashed(),'local recovery must preserve the original slot and file');
putLegacy(5,'run_foreign',cloudPayload('run_foreign','dynasty_foreign',5),legacyName('different-player',5));
assert(listCloudSaves('player').slots.find(slot=>slot.slot===5).status==='review',
  'a file with a foreign-managed filename must not bypass account checks, even with the same game ID');
cloudRows.push(['different-player',3,'別的帳號',renamed.slotIdentity,1,1,'',4,'run_renamed']);
assert(!loadCloudSave('player',3,1,renamed.slotIdentity).ok&&!loadCloudSave('different-player',3,1,renamed.slotIdentity).ok,
  'a file referenced by more than one account must be unavailable to both');
assert(listCloudSaves('player').slots.find(slot=>slot.slot===2).error.includes('垃圾桶'),
  'the recoverability screen must explain known Drive errors');

const cloudClient=read('AppState.html');
const switchSource=cloudClient.slice(cloudClient.indexOf('        const applyLoadedCloudSave ='),cloudClient.indexOf('        const loadCloudSlot ='));
const restoreSource=cloudClient.slice(cloudClient.indexOf('        const restoreCloudBinding='),cloudClient.indexOf('        useEffect(() => {',cloudClient.indexOf('        const restoreCloudBinding=')));
const coreSource=read('ClientCore.html');
const identitySource=coreSource.slice(coreSource.indexOf('      const cloudDynastyId'),coreSource.indexOf('      const {ANNUAL_TAX_POLICIES'));
const clientWrites=[];
let rejectLocalWrite=true;
const cloudClientContext={
  cloudUser:{id:'player'}, cloudToken:'player', QING_SAVE_KEY:'qing_saveData',
  localStorage:{setItem:(key,value)=>{
    if(rejectLocalWrite)throw new Error('quota exceeded');
    clientWrites.push(['local',key,JSON.parse(value)]);
  }},
  normalizeLoadedGame:payload=>({...payload,betaPortraitAssignments:{}}), cleanGameStateForSave:state=>state,
  cloudBindingFor:record=>({slot:record.slot,gameId:record.gameId,dynastyId:record.dynastyId,userId:record.userId}),
  bindCloudRecord:(record,binding)=>clientWrites.push(['bind',binding]),
  clearCloudBinding:()=>clientWrites.push(['detach']),clearCloudSyncTimer(){},
  cloudPauseRef:{current:false}, setTimeout(){}, cancelCloudNewGame(){},
  cloudBindingRef:{current:{userId:'player',slot:1,revision:1,gameId:'run_old',dirty:false}},
  cloudLatestRef:{current:{isGameStarted:true,gameState:successor.gameState}},
  cloudContextRef:{current:{}},cloudClockOffsetRef:{current:0},cloudSyncBlockedRef:{current:false},cloudDirtyRef:{current:false},
  saveCloudBinding:binding=>clientWrites.push(['binding',binding]),
  setCloudSlot:slot=>clientWrites.push(['slot',slot]),setCloudGuard:guard=>clientWrites.push(['guard',guard]),setCloudSyncPhase:phase=>clientWrites.push(['phase',phase]),
  setGameState:state=>clientWrites.push(['game',state])
};
// Production now routes every local write through the future-version guard.
cloudClientContext.writeLocalGameSave=value=>cloudClientContext.localStorage.setItem('qing_saveData',value);
for(const name of ['BetaPortraitAssignments','Logs','IsGameStarted','CurrentView','CurrentEvent','TechnologyCompletion','YearReport','ShowVictoryModal',
  'ShowHeirSelection','RecruitReveal','ExamResult','DeathEvent','RetireEvent','ShowCloudPanel','ShowSystemSettings',
  'CloudRevision','CloudName','CloudSavedAt','CloudStatus']) cloudClientContext['set'+name]=()=>{};
vm.createContext(cloudClientContext);
vm.runInContext(`${identitySource}
${restoreSource}
${switchSource}
globalThis.applyLoadedCloudSave=applyLoadedCloudSave;
globalThis.restoreCloudBinding=restoreCloudBinding;`,cloudClientContext);
const cloudLoadResponse={...synced,userId:'player',payload:successor};
try { cloudClientContext.applyLoadedCloudSave(cloudLoadResponse); } catch(error) { assert(error.message==='quota exceeded','unexpected local write error'); }
assert(clientWrites.length===0,'a failed local write must not replace current game or binding');
rejectLocalWrite=false;
try { cloudClientContext.applyLoadedCloudSave({...cloudLoadResponse,userId:'other'}); } catch(error) { assert(error.message.includes('不符'),'unexpected identity validation error'); }
assert(clientWrites.length===0,'a response for another account must not be committed locally');
cloudClientContext.applyLoadedCloudSave(cloudLoadResponse);
assert(clientWrites[0][0]==='local'&&clientWrites[0][2].cloudBinding.slot===1&&clientWrites[0][2].gameState.gameId==='run_heir'&&
  clientWrites[1][0]==='bind'&&clientWrites[2][0]==='game','load must commit the matched payload and binding before switching UI');
clientWrites.length=0;
cloudClientContext.cloudLatestRef.current.gameState={...successor.gameState,emperorHistory:[{gameId:'run_old'}]};
cloudClientContext.restoreCloudBinding({user:{id:'player'},slots:[legacySlot]},'player');
const migratedBinding=clientWrites.find(([kind])=>kind==='binding')?.[1];
assert(migratedBinding?.dynastyId==='dynasty_old'&&migratedBinding.gameId==='run_old'&&migratedBinding.dirty,
  'an unsynced legacy succession must keep its original slot and expected remote reign');

clientWrites.length=0;
const localRecoveryResponse=loadCloudSave('player',4,1,recovery.slotIdentity,true);
try { cloudClientContext.applyLoadedCloudSave(localRecoveryResponse); } catch(error) { assert(error.message.includes('不符'),'unexpected recovery mode error'); }
assert(clientWrites.length===0,'local-only response cannot be applied by the normal cloud load path');
cloudClientContext.applyLoadedCloudSave(localRecoveryResponse,true);
assert(clientWrites[0][0]==='local'&&clientWrites[0][2].cloudBinding===null&&
  clientWrites[0][2].gameState.gameId==='run_inherited'&&!clientWrites.some(([kind])=>kind==='bind')&&
  cloudClientContext.cloudContextRef.current.slot===null,'local recovery must update the browser save without binding or enabling sync');

const preferenceSource=read('ClientPreferences.html');
const audioContextMarker=preferenceSource.indexOf('      const usePlayerPreferences');
assert(audioContextMarker>0,'missing player preferences hook');
let intervalId=0;
const liveAudioIntervals=new Map();
const storageForPreferences=new Map();
const preferencesContext={
  localStorage:{getItem:key=>storageForPreferences.get(key)},
  IMPERIAL_ITEMS:[{id:'ginseng',name:'普通人參',price:200,shopSpecial:true},{id:'imperial_silk',name:'御賜錦緞',price:300},{id:'gold_hairpin',name:'金簪',price:300}],
  cloudDynastyId:state=>state.dynastyId,
  rulerIdOf:state=>state.currentEmperorId,
  royalIdOf:person=>person.royalId||person.id,
  royalConsortIdOf:(person,ruler)=>person.royalConsortId||ruler+'_'+person.id,
  setInterval:callback=>{const id=++intervalId;liveAudioIntervals.set(id,callback);return id;},
  clearInterval:id=>liveAudioIntervals.delete(id)
};
vm.createContext(preferencesContext);
vm.runInContext(`${preferenceSource.slice(0,audioContextMarker)}
Object.assign(globalThis,{normalizePreferences,readPlayerPreferences,rescuePersonKey,rescueNeedsPopup,imperialShopNoticeItems,createPalaceAudio,eventOutcomeCue,defenseOutcomeCue});
`,preferencesContext);
const {normalizePreferences,readPlayerPreferences,rescuePersonKey,rescueNeedsPopup,imperialShopNoticeItems,createPalaceAudio}=preferencesContext;
assert(preferencesContext.eventOutcomeCue(true)==='eventSuccess'&&preferencesContext.eventOutcomeCue(false)==='eventFailure'&&
  preferencesContext.eventOutcomeCue(undefined)===null&&preferencesContext.defenseOutcomeCue(['win','loss'])==='mixed'&&
  preferencesContext.defenseOutcomeCue(['draw'])==='draw','only actual outcomes should select distinct cues');
const settingsDefault=readPlayerPreferences();
assert(settingsDefault.muted&&settingsDefault.musicVolume===30&&settingsDefault.effectsVolume===45&&settingsDefault.report==='popup'&&settingsDefault.cityImageSize==='large','old browser should retain visible notices, full-sized city artwork and start muted');
assert(!settingsDefault.shopNoticeEnabled&&settingsDefault.shopNoticeItems.join(',')==='ginseng',
  'existing browser preferences must keep shop notices off and preselect only ginseng');
const shopPrefs=normalizePreferences({shopNoticeEnabled:true,shopNoticeItems:['ginseng','imperial_silk','unknown','ginseng']});
assert(shopPrefs.shopNoticeItems.join(',')==='ginseng,imperial_silk'&&
  imperialShopNoticeItems({imperialShopStock:[{itemId:'ginseng',sold:false},{itemId:'imperial_silk',sold:false},{itemId:'imperial_silk',sold:false},{itemId:'gold_hairpin',sold:false}]},shopPrefs).map(item=>`${item.id}:${item.count}`).join(',')==='ginseng:1,imperial_silk:2'&&
  imperialShopNoticeItems({imperialShopStock:[{itemId:'ginseng',sold:false}]},normalizePreferences({})).length===0,
  'shop notice selection must follow actual unsold stock, exclude unknown items, and respect the off switch');
assert(normalizePreferences({cityImageSize:'small'}).cityImageSize==='small'&&normalizePreferences({cityImageSize:'none'}).cityImageSize==='none'&&normalizePreferences({cityImageSize:'invalid'}).cityImageSize==='large','city artwork size must accept four safe display choices');
const dynasty={dynastyId:'dynasty_a',gameId:'run_old',childrenList:[{id:7,royalId:'royal_7',name:'幼名'}]};
const scopedRoyal=rescuePersonKey(dynasty,'royal','royal_7');
const settings=normalizePreferences({theme:'dark',layout:'single',textScale:130,musicVolume:105,effectsVolume:-4,muted:false,
  rescueGroups:{royal:'tasks',consort:'tasks',emperor:'tasks'},rescuePeople:{[scopedRoyal]:'popup'}});
storageForPreferences.set('qing_player_preferences_v1',JSON.stringify(settings));
assert(readPlayerPreferences().theme==='dark'&&settings.musicVolume===100&&settings.effectsVolume===0,'display, sound and stored settings must normalize');
const heir={...dynasty,gameId:'run_heir',childrenList:[{id:7,royalId:'royal_7',name:'新名'}]};
assert(rescueNeedsPopup(heir,{kind:'royal',personId:7},settings),'person exception must survive renaming and changing the reigning emperor');
assert(!rescueNeedsPopup({...heir,dynastyId:'dynasty_b'},{kind:'royal',personId:7},settings),'person exception must belong to its dynasty');
assert(!rescueNeedsPopup(heir,{kind:'consort',personId:8},settings)&&
  rescueNeedsPopup(heir,{kind:'emperor',personId:1},settings),'quiet candidates must be filtered, but emperor always announces');
class TestAudio {
  static instances=[];
  constructor(src=''){
    this.src=src;this.volume=1;this.currentTime=0;this.loop=false;this.paused=true;this.playCalls=0;this.pauseCalls=0;this.readyState=4;
    this.listeners=new Map();TestAudio.instances.push(this);
  }
  load(){this.loaded=true;}
  play(){this.paused=false;this.playCalls+=1;return Promise.resolve();}
  pause(){this.paused=true;this.pauseCalls+=1;}
  cloneNode(){return new TestAudio(this.src);}
  addEventListener(name,callback){this.listeners.set(name,callback);}
}
const flushAudioFades=()=>{
  for(let round=0;round<30&&liveAudioIntervals.size;round++){
    [...liveAudioIntervals.values()].forEach(callback=>callback());
  }
};
const flushAudioStarts=async()=>{
  for(let round=0;round<4;round++)await Promise.resolve();
  flushAudioFades();
};
const playerAudio=createPalaceAudio(TestAudio);
playerAudio.update(settingsDefault,'title',true);
assert(TestAudio.instances.length===0,'muted audio must not load any media');
const enabledSettings={...settingsDefault,muted:false};
playerAudio.update(enabledSettings,'title',true);
const preparedButton=playerAudio.prepare();
assert(preparedButton?.loaded&&preparedButton.src.includes('/sfx/button-palace-knock.wav')&&TestAudio.instances.length===1,
  'unmuted settings must prewarm only the reusable low-latency button cue before a gesture');
await playerAudio.resume();flushAudioFades();
const titleAudio=TestAudio.instances.find(audio=>audio.src.includes('/music/title-gorgeous-entrance.mp3'));
assert(titleAudio?.playCalls===1&&titleAudio.loop&&titleAudio.volume===.3,'title recording must loop at the saved music volume');
assert(TestAudio.instances.filter(audio=>audio.loaded).length===8,'enabling audio must preload the seven event recordings and button cue');
playerAudio.update({...settingsDefault,muted:false},'war',true);
flushAudioFades();
const warAudio=TestAudio.instances.find(audio=>audio.src.includes('/music/war-dragon-dance-loop.mp3'));
assert(warAudio?.playCalls===1&&warAudio.loop&&Math.abs(warAudio.volume-.159)<1e-9&&titleAudio.paused&&titleAudio.currentTime===0,
  'scene change must crossfade to the loudness-balanced war recording and retire the old track');
const beforeRecruit=TestAudio.instances.length;
playerAudio.play('recruit');
await flushAudioStarts();
const recruitAudio=TestAudio.instances.slice(beforeRecruit).find(audio=>audio.src.includes('/sfx/recruit-success.mp3'));
assert(recruitAudio?.playCalls===1&&Math.abs(recruitAudio.volume-.189)<1e-9&&Math.abs(warAudio.volume-.159*.45)<1e-9,
  `recruit should fade to its calibrated level while ducking the score to 45% (${recruitAudio?.volume}/${warAudio.volume})`);
const beforeButton=TestAudio.instances.length;
preparedButton.readyState=2;
playerAudio.play('button');
assert(preparedButton.playCalls===0&&TestAudio.instances.length===beforeButton,
  'an unready button cue must be skipped instead of playing after the interaction');
preparedButton.readyState=4;
playerAudio.play('button');
await Promise.resolve();flushAudioFades();
playerAudio.play('button');
assert(preparedButton.playCalls===1&&preparedButton.volume===.45*.55&&recruitAudio.paused&&recruitAudio.currentTime===0&&
  Math.abs(warAudio.volume-.159)<1e-9&&TestAudio.instances.length===beforeButton,
  'button cue must reuse its preloaded player, restore the score, replace the event cue, use 55% gain, and throttle rapid repeats');
const beforePriorityCue=TestAudio.instances.length;
playerAudio.play('win');
await flushAudioStarts();
const priorityCue=TestAudio.instances.slice(beforePriorityCue).find(audio=>audio.src.includes('/sfx/victory.mp3'));
assert(priorityCue?.playCalls===1&&Math.abs(priorityCue.volume-.45*.43)<1e-9&&preparedButton.paused&&preparedButton.currentTime===0&&
  Math.abs(warAudio.volume-.159*.45)<1e-9,'a calibrated event cue must replace the button cue and duck the score without overlapping');
playerAudio.update({...settingsDefault,muted:false},'war',false);
const beforeHiddenCue=TestAudio.instances.length;
playerAudio.play('win');
assert(warAudio.paused&&recruitAudio.paused&&TestAudio.instances.length===beforeHiddenCue,
  'background tab must pause the score and suppress event cues');
playerAudio.update({...settingsDefault,muted:false,music:false,effects:true},'court',true);
const beforeReport=TestAudio.instances.length;
playerAudio.play('report');
await flushAudioStarts();
const reportAudio=TestAudio.instances.slice(beforeReport).find(audio=>audio.src.includes('/sfx/annual-report.mp3'));
assert(reportAudio?.playCalls===1&&Math.abs(reportAudio.volume-.45*.49)<1e-9&&!TestAudio.instances.some(audio=>audio.src.includes('/music/court-contemplation.mp3')),
  'event recordings must work with background music disabled');
assert(preferenceSource.includes("document.addEventListener('pointerdown',buttonPointerDown,true)")&&
  preferenceSource.includes("document.addEventListener('click',buttonClicked,true)")&&preferenceSource.includes('event.detail!==0')&&
  preferenceSource.includes("event.target?.closest?.('button')")&&preferenceSource.includes('button.disabled'),
  'pointer-down and keyboard activation must route enabled buttons once through the low-latency cue');
playerAudio.dispose();
assert(liveAudioIntervals.size===0&&TestAudio.instances.every(audio=>audio.paused),'disposing audio must stop tracks, cues, and fades');

const deathSource=cloudClient.slice(cloudClient.indexOf('        const resolvePendingDeaths ='),cloudClient.indexOf('        const handleAdventure ='));
const deaths=[{id:'death_1',kind:'emperor',personId:'emperor_a',name:'皇帝'},
  {id:'death_2',kind:'retired',personId:22,name:'退休官員'}];
const decisionContext={
  showFullRescue:false,deathDecisionRef:{current:false},rescueCandidates:deaths,rescueBatch:'death_1|death_2',
  isGameStarted:false,currentEvent:null,currentView:'THRONE',
  deathRescueSelection:['death_2'],gameState:{pendingDeathCandidates:deaths,inventory:{revival_pill:2}},decisionCount:0,
  requestGameConfirm:async()=>{decisionContext.decisionCount+=1;return true;},showMessage(){},
  setGameState:update=>{decisionContext.gameState=update(decisionContext.gameState);},setDeathRescueSelection(){},
  rulerIdOf:()=> 'emperor_a',appendStateLog:state=>state,normalizeRoyalState:state=>state,useEffect:()=>{}
};
vm.createContext(decisionContext);
vm.runInContext(`${deathSource}
globalThis.resolvePendingDeaths=resolvePendingDeaths;`,decisionContext);
await decisionContext.resolvePendingDeaths();
assert(decisionContext.decisionCount===0&&decisionContext.gameState.pendingDeathCandidates.length===2,
  'a filtered list must not adjudicate any unreviewed candidates');
decisionContext.showFullRescue=true;
await decisionContext.resolvePendingDeaths();
assert(decisionContext.decisionCount===1&&decisionContext.gameState.pendingDeathCandidates.length===0&&
  decisionContext.gameState.inventory.revival_pill===1&&decisionContext.gameState.declinedRevivalForEmperor==='emperor_a',
  'the complete list requires one decision and must consume exactly one pill for a selected candidate');
assert(cloudClient.includes('annualSummary:{report:annualReport,schoolNames:sixYearOldNames}')&&
  cloudClient.includes("sixYearOldNames.length&&preferences.school==='popup'")&&cloudClient.includes("preferences.report==='popup'"),
  'annual data must remain available independently of notification preferences');

const clasp = JSON.parse(read('.clasp.json'));
assert(clasp.scriptId === '1XgG3H6UsAsOkhYWEMnkf8svciGRGrXqcwQYzJtrEhABvrrfCfo0K9C0t', 'unexpected production GAS script ID');
assert(!fs.existsSync(path.join(root, 'BetaServer.js')), 'BetaServer.js must not be shipped to production');
for (const required of ['程式碼.js', 'CodeSave.js', 'Index.html']) {
  assert(fs.existsSync(path.join(root, required)), `missing production source: ${required}`);
}

const handoffValues=new Map();
const handoffProperties={
  getProperty:key=>handoffValues.has(key)?handoffValues.get(key):null,
  setProperty:(key,value)=>handoffValues.set(key,value),
  deleteProperty:key=>handoffValues.delete(key)
};
const cloudSaveContext={console:{error(){},warn(){},log(){}},PropertiesService:{getScriptProperties:()=>handoffProperties}};
cloudSaveContext.globalThis=cloudSaveContext;
vm.runInNewContext(`${read('CodeSave.js')}\nglobalThis.__consumeCloudLoginHandoff=consumeCloudLoginHandoff;`,cloudSaveContext);
const handoffState='a'.repeat(64),handoffKey=`QING_OAUTH_HANDOFF_${handoffState}`;
assert(cloudSaveContext.__consumeCloudLoginHandoff(handoffState).pending===true,'unfinished OAuth handoff must remain pending');
handoffValues.set(handoffKey,JSON.stringify({sessionToken:'session-token',createdAt:Date.now()}));
assert(cloudSaveContext.__consumeCloudLoginHandoff(handoffState).sessionToken==='session-token','completed OAuth handoff was not consumed');
handoffValues.set(handoffKey,JSON.stringify({error:'玩家取消授權',createdAt:Date.now()}));
const failedHandoff=cloudSaveContext.__consumeCloudLoginHandoff(handoffState);
assert(failedHandoff.ok===false&&failedHandoff.error.includes('玩家取消授權'),'OAuth callback failure was not returned to the game');

const includePattern = /<\?!=\s*include\(['"]([^'"]+)['"]\);\s*\?>/g;
const compiled = read('Index.html').replace(includePattern, (_, name) => read(`${name}.html`));
assert(!compiled.includes('<?!='), 'unresolved Apps Script template include');
const babelSource = compiled.match(/<script type="text\/babel">([\s\S]*?)<\/script>/)?.[1];
assert(babelSource, 'could not find the Babel application script');
transformSync(babelSource, { presets: [[presetReact, { runtime: 'classic' }]], babelrc: false, configFile: false });
BabelStandalone.transform(babelSource, { presets: ['react'], sourceType: 'script' });

const expectedCounts = { civil: 24, military: 20, consort: 30, special: 21, special_military: 17, special_civil: 8, royal_prince: 32, royal_princess: 32, emperor: 4 };
assert(JSON.stringify(manifest.counts) === JSON.stringify(expectedCounts), 'character category counts changed unexpectedly');
const entries = Object.entries(manifest.portraits || {});
assert(entries.length === 184, `expected 184 character IDs, found ${entries.length}`);
const dimensions = { thumbs: [128, 128, 64 * 1024], headshots: [256, 256, 96 * 1024], portraits: [768, 1152, 384 * 1024] };

const webpSize = buffer => {
  assert(buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP', 'invalid WebP header');
  const chunk = buffer.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return [1 + buffer.readUIntLE(24, 3), 1 + buffer.readUIntLE(27, 3)];
  if (chunk === 'VP8L') {
    const bits = buffer.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  if (chunk === 'VP8 ') return [buffer.readUInt16LE(26) & 0x3fff, buffer.readUInt16LE(28) & 0x3fff];
  throw new Error(`unsupported WebP chunk ${chunk}`);
};

const expectedFiles = new Set();
for (const [id, entry] of entries) {
  for (const [field, directory] of [['thumb', 'thumbs'], ['headshot', 'headshots'], ['full', 'portraits']]) {
    const relative = entry[field];
    assert(relative === `${directory}/${id}.webp`, `unexpected ${field} path for ${id}`);
    expectedFiles.add(relative);
    const fullPath = path.join(root, 'assets/characters', relative);
    assert(fs.existsSync(fullPath), `missing image ${relative}`);
    const buffer = fs.readFileSync(fullPath);
    const [width, height] = webpSize(buffer);
    const [expectedWidth, expectedHeight, maxBytes] = dimensions[directory];
    const portraitHeight=directory==='portraits'&&id.startsWith('special_')&&!id.startsWith('special_talent_')&&
      !['diao_chan','wang_zhaojun','xi_shi','yang_yuhuan','zhen_mi','yu_ji','zhao_feiyan','zhangsun','xiaozhuang','wei_zifu'].includes(id.slice(8))?1024:expectedHeight;
    assert(width === expectedWidth && height === portraitHeight, `${relative} is ${width}x${height}, expected ${expectedWidth}x${portraitHeight}`);
    assert(buffer.length <= maxBytes, `${relative} exceeds ${maxBytes} bytes`);
  }
}
const actualFiles = [];
for (const directory of Object.keys(dimensions)) {
  for (const file of fs.readdirSync(path.join(root, 'assets/characters', directory))) {
    if (file.endsWith('.webp')) actualFiles.push(`${directory}/${file}`);
  }
}
assert(actualFiles.length === 552, `expected 552 WebP files, found ${actualFiles.length}`);
assert(actualFiles.every(file => expectedFiles.has(file)), 'unlisted WebP file found');
const emperorEntries=Object.entries(manifest.emperorAvatars||{});
assert(emperorEntries.length===4,'expected four emperor avatar entries');
for(const [id,relative] of emperorEntries){
  assert(relative===`emperors/${id}.webp`,`unexpected emperor avatar path for ${id}`);
  const buffer=fs.readFileSync(path.join(root,'assets/characters',relative));
  const [width,height]=webpSize(buffer);
  assert(width===256&&height===256,`${relative} must be 256x256`);
  assert(buffer.length<=96*1024,`${relative} exceeds 96KB`);
}
const cityManifest=JSON.parse(read('assets/cities/manifest.json'));
assert(/^v\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(cityManifest.version)&&cityManifest.status==='PRODUCTION',
  'city image manifest must have a valid production asset version');
assert(cityManifest.tiers.length===4&&cityManifest.tiers.map(tier=>tier.minDevelopment).join(',')==='0,50,100,150','city image thresholds mismatch');
for(const tier of cityManifest.tiers){
  assert(tier.file===`tier-${tier.level}.webp`,`unexpected city image name ${tier.file}`);
  const file=fs.readFileSync(path.join(root,'assets/cities',tier.file));
  const [width,height]=webpSize(file);
  assert(width===880&&height===660,`${tier.file} dimensions mismatch`);
  assert(file.length<160*1024,`${tier.file} exceeds 160KB`);
}
const citySource=read('ClientCityImages.html');
const cityContext={};vm.createContext(cityContext);
vm.runInContext(`${citySource.slice(0,citySource.indexOf('      const CityDevelopmentImage='))}\nglobalThis.__cityTier=cityDevelopmentTier;`,cityContext);
for(const [development,level] of [[0,1],[49,1],[50,2],[99,2],[100,3],[149,3],[150,4],[300,4]])
  assert(cityContext.__cityTier(development).level===level,`development ${development} should use city image tier ${level}`);
assert(read('.github/workflows/deploy-character-pages.yml').includes('assets/cities/*.webp'),'Pages must publish city images');
assert(read('.github/workflows/deploy-character-pages.yml').includes('assets/items/imperial-items-v2.png _site/assets/items/'),
  'Pages must publish imperial item icons');
assert(Object.keys(cityManifest.cities||{}).length===12,'twelve distinct cities must have artwork');
for(const [city,files] of Object.entries(cityManifest.cities)){
  assert(files.length===4,`${city} must have four image tiers`);
  for(const [index,file] of files.entries()){
    assert(file===`${city}-${index+1}.webp`,`unexpected city image name ${file}`);
    const buffer=fs.readFileSync(path.join(root,'assets/cities',file));
    const [width,height]=webpSize(buffer);
    assert(width===880&&height===660,`${file} dimensions mismatch`);
    assert(buffer.length<160*1024,`${file} exceeds 160KB`);
  }
}

const audioFiles=Object.values(audioManifest.files||{});
assert(audioFiles.length===11,'expected three music tracks, seven event cues, and one button cue');
const listedAudioPaths=new Set(),actualAudioPaths=[];
let totalAudioBytes=0;
for(const entry of audioFiles){
  assert(/^((music|sfx)\/[a-z0-9-]+\.(mp3|wav))$/.test(entry.path),`unexpected audio path ${entry.path}`);
  assert(!listedAudioPaths.has(entry.path),`duplicate audio path ${entry.path}`);
  listedAudioPaths.add(entry.path);
  const fullPath=path.join(root,'assets/audio',entry.path);
  assert(fs.existsSync(fullPath),`missing audio ${entry.path}`);
  const buffer=fs.readFileSync(fullPath),hash=createHash('sha256').update(buffer).digest('hex');
  assert(buffer.length===entry.bytes,`${entry.path} byte size changed`);
  assert(hash===entry.sha256,`${entry.path} hash changed`);
  const isMp3=buffer.toString('ascii',0,3)==='ID3'||(buffer[0]===0xff&&(buffer[1]&0xe0)===0xe0);
  const isWav=buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WAVE';
  assert(isMp3||isWav,`${entry.path} is not supported production audio`);
  const validDuration=entry.path==='sfx/button-palace-knock.wav'
    ?entry.durationSeconds>=.15&&entry.durationSeconds<=.5
    :entry.durationSeconds>=4&&entry.durationSeconds<=105;
  assert(validDuration,`${entry.path} duration metadata is out of bounds`);
  totalAudioBytes+=buffer.length;
}
for(const directory of ['music','sfx']){
  for(const file of fs.readdirSync(path.join(root,'assets/audio',directory))){
    if(/\.(mp3|wav)$/.test(file))actualAudioPaths.push(`${directory}/${file}`);
  }
}
assert(actualAudioPaths.length===11&&actualAudioPaths.every(file=>listedAudioPaths.has(file)),'unlisted production audio file found');
assert(totalAudioBytes===audioManifest.totalBytes&&totalAudioBytes<6*1024*1024,'production audio total must match the manifest and stay below 6MB');
const audioLicenses=read('assets/audio/LICENSES.md');
assert(audioLicenses.includes('Hong Kong Music Miniatures')&&audioLicenses.includes('BiteMe Games')&&audioLicenses.includes('CC0')&&
  audioLicenses.includes('v1.5.4 響度與循環修整'),'audio source, license, or v1.5.4 edit record is incomplete');

const state = read('AppState.html');
const affordabilityMatch=coreSource.match(/      const canAffordSilver = \(state,cost\) => \{[\s\S]*?      \};/);
assert(affordabilityMatch,'could not isolate zero-cost affordability guard');
const affordabilityContext={globalThis:{},Math,Number};affordabilityContext.globalThis=affordabilityContext;
vm.runInNewContext(`${affordabilityMatch[0]}\nglobalThis.__canAffordSilver=canAffordSilver;`,affordabilityContext);
assert(affordabilityContext.__canAffordSilver({treasury:-500},0)&&!affordabilityContext.__canAffordSilver({treasury:0},1)&&
  affordabilityContext.__canAffordSilver({treasury:100},100),'zero-cost options must work even with a negative treasury');
assert(state.includes("if (Number(gameState.treasury)<=0) { endGame('破產'")&&
  state.indexOf("if (Number(gameState.treasury)<=0) { endGame('破產'")<state.indexOf('if ((gameState.pendingDeathCandidates||[]).length'),
  'bankruptcy at zero must take priority over blocking annual events');
assert(state.includes('pendingRetirements:[],pendingRetirementPlan:{targetDynastyYear')&&
  state.includes("if(currentView!=='DEFEND')setCurrentView('DEFEND')"),
  'legacy retirement migration or mandatory defense routing is missing');
assert(read('AppWarAndMain.html').includes('sanitizePendingBattleLines(prev.pendingBattleLines,prev)')&&
  read('AppWarAndMain.html').includes('邊疆告急為年度強制階段')&&
  read('AppWarAndMain.html').includes('資源或事件資料異常，暫緩處理'),
  'defense recovery UI or palace fallback is missing');
assert(read('ClientRules.html').includes('silver<0&&!canAffordSilver(next,-silver)')&&
  state.includes('!canAffordSilver(gameState,cost.silver)'),
  'free palace, illness, or consort-crisis choices can still be blocked by negative treasury');
assert(state.includes('betaPortraitAssignments:latest.betaPortraitAssignments||{}'), 'cloud sync omits portrait assignments');
assert(state.includes('setBetaPortraitAssignments(normalized.betaPortraitAssignments||{})'), 'cloud load omits portrait assignments');
assert(!state.includes('圖片測試版已停用排行榜連線'), 'beta leaderboard guard remains');
assert(!read('AppWarAndMain.html').includes('圖片效能實驗室'), 'image performance lab remains in player UI');
assert(state.includes('...emperorLeaderboardAvatarPayload(saved)'), 'dynasty leaderboard submission omits emperor avatar');
assert(state.includes('dynastyRankRequestRef=useRef(0)')&&state.includes('requestId!==dynastyRankRequestRef.current')&&
  state.includes('dynastyRankSubmittedRef.current=signature')&&state.includes('dynastyRankSubmittedRef.current=\'\''),
  'dynasty leaderboard refresh must ignore stale responses and retry failed submissions');
assert(/\.leaderboard\.getDynasty\(mode,metric,search,gameState\.dynastyId\|\|'',(?:cursor)?\)/.test(state)&&
  !read('AppModals.html').includes('現行區域版')&&!read('AppModals.html').includes('查看舊版紀錄'),
  'dynasty scores must use one ranking interface without version controls');
assert(!state.includes("qing_leaderboard_migrated_v1")&&!read('程式碼.js').includes('function importExistingLeaderboardScores('),
  'retired leaderboard import must not run or expose an unused server endpoint');
assert(read('ClientRules.html').includes("item.kind==='tribute'")&&
  read('ClientCourt.html').includes("filter(item=>item.kind!=='disaster')")&&
  !read('ClientContent.html').includes('const annualDisasterCost='),
  'retired pending-disaster conversion must not recreate old events during save loading');
assert(read('ClientShell.html').includes("['notices','通知']")&&
  read('ClientShell.html').includes("['saves','存檔與遊戲']")&&
  read('AppWarAndMain.html').includes('gameState.pendingShopNotice?.items?.length>0')&&
  state.includes('imperialShopNoticeItems(nextState,preferences)'),
  'settings tabs or new-year shop notice are not connected to the game');
const shopNoticeCoreSource=coreSource.slice(coreSource.indexOf('      const INVENTORY_SCHEMA_VERSION'),coreSource.indexOf('      const inventoryUsedSlots'));
const shopNoticeCoreContext={};
vm.createContext(shopNoticeCoreContext);
vm.runInContext(`${shopNoticeCoreSource}\nglobalThis.normalizePendingShopNotice=normalizePendingShopNotice;`,shopNoticeCoreContext);
const safeShopNotice=shopNoticeCoreContext.normalizePendingShopNotice({year:12,items:[{id:'ginseng',name:'偽造名稱',count:2},{id:'unknown',count:1}]});
assert(safeShopNotice?.year===12&&safeShopNotice.items.length===1&&safeShopNotice.items[0].name==='普通人參'&&
  shopNoticeCoreContext.normalizePendingShopNotice({year:12,items:[{id:'unknown',count:1}]})===null,
  'loaded shop notices must discard invalid items and use canonical item names');
assert(state.includes('submitScore(next,true)'), 'avatar changes must immediately update the leaderboard');
assert(read('AppModals.html').includes('record.dynastyId===gameState.dynastyId') && read('AppModals.html').includes('assets={gameState.emperorAvatarAssets}'), 'current dynasty leaderboard entry must use the local avatar');
const leaderboardServer=read('程式碼.js');
assert(leaderboardServer.includes("'avatarKind', 'avatarValue'"), 'leaderboard avatar columns are missing');
assert(leaderboardServer.includes('function getLeaderboardAvatar(gameId)'), 'on-demand leaderboard avatar endpoint is missing');
assert(leaderboardServer.includes("const QING_CHALLENGE_SHEET_NAME = '挑戰模式排行榜'")&&leaderboardServer.includes('function submitChallengeLeaderboardScore_'), 'independent challenge leaderboard is missing');
assert(leaderboardServer.includes('challengeLeaderboardKeys_')&&leaderboardServer.includes('removeStandardLeaderboardRecord_')&&
  leaderboardServer.includes("gameMode:gameMode==='challenge'?'challenge':'standard"),
  'leaderboard mode isolation, contaminated-row cleanup, or public mode labels are missing');
assert(leaderboardServer.includes("'campaignRulesVersion', 'campaignCompletedStages'")&&leaderboardServer.includes('record.campaignRulesVersion===rulesVersion'), 'legacy and campaign leaderboard records are not separated');
assert(leaderboardServer.includes("'specialConsortRulesVersion', 'regionalWarVersion'")&&
  leaderboardServer.includes('return `${Number(record&&record.campaignRulesVersion)===0?0:1}:${String(record&&record.gameId||\'\')}`;')&&
  read('CodeDynastyLeaderboard.js').includes('const DYNASTY_RANK_SHEET=\'王朝排行榜\''),
  'legacy regional records must remain available while dynasty rankings ignore versions');
assert(read('ClientDynastyLeaderboard.html').includes('challengeConfig:state?.gameMode')&&
  read('ClientDynastyLeaderboard.html').includes('campaignCompletedStageCount(state)'), 'dynasty challenge progress payload is missing');
assert(read('ClientDynastyLeaderboard.html').includes('unificationDynastyYear')&&
  read('ClientDynastyLeaderboard.html').includes('firstUnification'), 'dynasty first-unification record is missing');
const leaderboardContext={console,Date,Math,JSON,Object,Array,String,Number,Boolean,RegExp,Error,Set,Map};
vm.createContext(leaderboardContext);
vm.runInContext(leaderboardServer,leaderboardContext);
const campaignScore={gameId:'run_campaign_test',name:'測試',years:10,gameWon:true,winYears:5,
  unificationOwnerGameId:'run_campaign_test',campaignRulesVersion:1,campaignCompletedStages:25,
  campaignAttackWins:25,campaignAttackLosses:2,campaignDraws:1,campaignDefenseWins:3,
  campaignFrontLosses:1,campaignCasualties:99,dynastyWinYears:18};
const normalizedCampaignScore=leaderboardContext.normalizeScore_(campaignScore);
const standardRoundTrip=leaderboardContext.rowToObject_(leaderboardContext.scoreToRow_(normalizedCampaignScore));
assert(standardRoundTrip.campaignCompletedStages===25&&standardRoundTrip.dynastyWinYears===18,'standard campaign leaderboard row round-trip failed');
const regionalScore=leaderboardContext.normalizeScore_({...campaignScore,regionalWarVersion:2});
const regionalRoundTrip=leaderboardContext.rowToObject_(leaderboardContext.scoreToRow_(regionalScore));
assert(regionalRoundTrip.regionalWarVersion===2&&standardRoundTrip.regionalWarVersion===0&&
  leaderboardContext.leaderboardRecordKey_(regionalRoundTrip)!==leaderboardContext.leaderboardRecordKey_(standardRoundTrip),
  'old foreign-conquest and new regional-war scores must have distinct leaderboard keys');
const challengeCampaignScore=leaderboardContext.normalizeChallengeScore_({...campaignScore,challengeConfig:{income:1}});
const challengeRoundTrip=leaderboardContext.challengeRowToObject_(leaderboardContext.challengeScoreToRow_(challengeCampaignScore));
assert(challengeRoundTrip.challengePoints===1&&challengeRoundTrip.campaignAttackWins===25&&challengeRoundTrip.dynastyWinYears===18,'challenge campaign leaderboard row round-trip failed');
const regionalChallenge=leaderboardContext.normalizeChallengeScore_({...campaignScore,regionalWarVersion:2,challengeConfig:{income:1}});
assert(leaderboardContext.challengeRowToObject_(leaderboardContext.challengeScoreToRow_(regionalChallenge)).regionalWarVersion===2,
  'regional war version must survive the challenge leaderboard sheet round trip');
const legacyStampedScore=leaderboardContext.normalizeScore_({...campaignScore,
  gameId:'run_1795930000000_old',dynastyId:'dynasty_run_1795930000000_old',campaignRulesVersion:1
});
assert(legacyStampedScore.campaignRulesVersion===0&&legacyStampedScore.campaignCompletedStages===0&&legacyStampedScore.campaignAttackWins===0,
  'pre-v1.5.1 leaderboard score must be restored to classic rules and drop campaign-only statistics');
const inheritedLegacyScore=leaderboardContext.normalizeScore_({...campaignScore,
  gameId:'run_1796000000000_heir',dynastyId:'dynasty_run_1795930000000_old',campaignRulesVersion:1
});
assert(inheritedLegacyScore.campaignRulesVersion===0,'leaderboard succession must follow the dynasty creation time');
const postLaunchScore=leaderboardContext.normalizeScore_({...campaignScore,
  gameId:'run_1795940000000_new',dynastyId:'dynasty_run_1795940000000_new',campaignRulesVersion:1
});
assert(postLaunchScore.campaignRulesVersion===1&&postLaunchScore.campaignCompletedStages===25,
  'post-v1.5.1 campaign leaderboard score changed rules');
const collapsedLegacy=leaderboardContext.collapseLeaderboardRecords_([
  {...legacyStampedScore,years:10,maxTreasury:1000,maxMinisterScore:50,maxMinisterName:'新官'},
  {...legacyStampedScore,years:8,maxTreasury:2000,maxMinisterScore:100,maxMinisterName:'舊榜名臣',campaignRulesVersion:1,campaignCompletedStages:4}
]);
assert(collapsedLegacy.length===1&&collapsedLegacy[0].years===10&&collapsedLegacy[0].maxTreasury===2000&&
  collapsedLegacy[0].maxMinisterScore===100&&collapsedLegacy[0].maxMinisterName==='舊榜名臣'&&
  collapsedLegacy[0].campaignRulesVersion===0&&collapsedLegacy[0].campaignCompletedStages===0,
  'duplicate legacy leaderboard rows must collapse into one classic record');
const leaderboardRows=[
  leaderboardContext.scoreToRow_({...legacyStampedScore,years:8,maxTreasury:1000}),
  leaderboardContext.scoreToRow_({...legacyStampedScore,years:9,maxTreasury:1500,campaignRulesVersion:1,campaignCompletedStages:3})
];
const leaderboardSheet={
  getLastRow:()=>leaderboardRows.length+1,
  getRange:(start,column,count,width)=>({
    getValues:()=>leaderboardRows.slice(start-2,start-2+count).map(row=>row.slice(column-1,column-1+width)),
    setValues:([row])=>{leaderboardRows[start-2]=[...row];}
  }),
  appendRow:row=>leaderboardRows.push([...row]),
  deleteRow:row=>leaderboardRows.splice(row-2,1)
};
leaderboardContext.getLeaderboardSheet_=()=>leaderboardSheet;
leaderboardContext.LockService={getScriptLock:()=>({waitLock(){},releaseLock(){}})};
leaderboardContext.SpreadsheetApp={flush(){}};
const repairedSubmission=leaderboardContext.submitLeaderboardScore({...campaignScore,
  gameId:'run_1795930000000_old',dynastyId:'dynasty_run_1795930000000_old',years:11,maxTreasury:2500,campaignRulesVersion:1
});
const repairedRow=leaderboardContext.rowToObject_(leaderboardRows[0]);
assert(repairedSubmission.ok&&leaderboardRows.length===1&&repairedRow.campaignRulesVersion===0&&
  repairedRow.years===11&&repairedRow.maxTreasury===2500&&repairedRow.campaignCompletedStages===0,
  'submitting a legacy score must physically merge and remove duplicate leaderboard rows');
const mixedId='run_1797000000000_mixed',standardId='run_1797000000000_standard';
const mixedStandard=leaderboardContext.normalizeScore_({...campaignScore,gameId:mixedId,dynastyId:`dynasty_${mixedId}`,maxTreasury:9000});
const legitimateStandard=leaderboardContext.normalizeScore_({...campaignScore,gameId:standardId,dynastyId:`dynasty_${standardId}`,maxTreasury:8000});
leaderboardRows.push(leaderboardContext.scoreToRow_(mixedStandard),leaderboardContext.scoreToRow_(legitimateStandard));
const mixedChallenge=leaderboardContext.normalizeChallengeScore_({...campaignScore,gameId:mixedId,dynastyId:`dynasty_${mixedId}`,gameMode:'challenge',challengeConfig:{income:1},maxTreasury:9000});
const challengeRows=[leaderboardContext.challengeScoreToRow_(mixedChallenge)];
const challengeSheet={
  getLastRow:()=>challengeRows.length+1,
  getRange:(start,column,count,width)=>({
    getValues:()=>challengeRows.slice(start-2,start-2+count).map(row=>row.slice(column-1,column-1+width)),
    setValues:([row])=>{challengeRows[start-2]=[...row];}
  }),
  appendRow:row=>challengeRows.push([...row]),
  deleteRow:row=>challengeRows.splice(row-2,1)
};
leaderboardContext.getChallengeLeaderboardSheet_=()=>challengeSheet;
const isolatedStandard=leaderboardContext.getLeaderboard('', 'standard', 1);
const isolatedChallenge=leaderboardContext.getLeaderboard('', 'challenge', 1);
assert(isolatedStandard.ok&&!isolatedStandard.data.some(record=>record.gameId===mixedId)&&
  isolatedStandard.data.some(record=>record.gameId===standardId)&&isolatedStandard.data.every(record=>record.gameMode==='standard'),
  'standard leaderboard must hide records that also exist in the challenge sheet');
assert(isolatedChallenge.ok&&isolatedChallenge.data.some(record=>record.gameId===mixedId)&&
  isolatedChallenge.data.every(record=>record.gameMode==='challenge'),
  'challenge leaderboard must return only mode-labeled challenge records');
const currentRegionalId='run_1797000000000_regional';
leaderboardRows.push(leaderboardContext.scoreToRow_(leaderboardContext.normalizeScore_({...campaignScore,
  gameId:currentRegionalId,dynastyId:`dynasty_${currentRegionalId}`,regionalWarVersion:2,maxTreasury:8100})));
const sharedRegionalLeaderboard=leaderboardContext.getLeaderboard('', 'standard', 1, 1);
assert(sharedRegionalLeaderboard.ok&&sharedRegionalLeaderboard.data.some(record=>record.gameId===standardId)&&
  sharedRegionalLeaderboard.data.some(record=>record.gameId===currentRegionalId),
  'current and older regional records must appear in the same standard ranking');
leaderboardRows.push(leaderboardContext.scoreToRow_(leaderboardContext.normalizeScore_({...campaignScore,
  gameId:standardId,dynastyId:`dynasty_${standardId}`,regionalWarVersion:2,maxTreasury:8200})));
const combinedRegional=leaderboardContext.getLeaderboard('', 'standard', 1, 1).data.filter(record=>record.gameId===standardId);
assert(combinedRegional.length===1&&combinedRegional[0].maxTreasury===8200&&
  leaderboardRows.filter(row=>leaderboardContext.rowToObject_(row).gameId===standardId).length===2,
  'one run must occupy one ranking entry while both regional source rows remain intact');
const regionalChallengeId='run_1797000000000_regional_challenge';
for(const regionalWarVersion of [0,2])challengeRows.push(leaderboardContext.challengeScoreToRow_(
  leaderboardContext.normalizeChallengeScore_({...campaignScore,gameId:regionalChallengeId,
    dynastyId:`dynasty_${regionalChallengeId}`,gameMode:'challenge',challengeConfig:{income:1},regionalWarVersion})));
assert(leaderboardContext.getLeaderboard('', 'challenge', 1).data.filter(record=>record.gameId===regionalChallengeId).length===1&&
  challengeRows.filter(row=>leaderboardContext.challengeRowToObject_(row).gameId===regionalChallengeId).length===2,
  'challenge ranking must show one entry across regional versions without deleting source rows');
const consortV2Id='run_1797000000000_consort_v2';
const consortV2Score=leaderboardContext.normalizeScore_({...campaignScore,gameId:consortV2Id,
  dynastyId:`dynasty_${consortV2Id}`,specialConsortRulesVersion:1,maxTreasury:12000});
assert(leaderboardContext.rowToObject_(leaderboardContext.scoreToRow_(consortV2Score)).specialConsortRulesVersion===1,
  'new consort leaderboard version must survive the standard sheet round trip');
leaderboardRows.push(leaderboardContext.scoreToRow_(consortV2Score));
assert(leaderboardContext.getLeaderboard('', 'standard', 1, 0).data.some(record=>record.gameId===consortV2Id)&&
  leaderboardContext.getLeaderboard('', 'standard', 1, 1).data.some(record=>record.gameId===consortV2Id),
  'old and new consort rules must share standard rankings');
leaderboardRows.push(leaderboardContext.scoreToRow_(leaderboardContext.normalizeScore_({...consortV2Score,
  specialConsortRulesVersion:0,years:8,maxTreasury:13000})));
const mergedConsort=leaderboardContext.getLeaderboard('', 'standard', 1, 1).data.filter(record=>record.gameId===consortV2Id);
assert(mergedConsort.length===1&&mergedConsort[0].maxTreasury===13000&&leaderboardRows.filter(row=>leaderboardContext.rowToObject_(row).gameId===consortV2Id).length===2,
  'cross-version standard rows must merge only in the ranking view while preserving raw rows');
const consortV2Challenge=leaderboardContext.normalizeChallengeScore_({...campaignScore,gameId:`${consortV2Id}_challenge`,
  dynastyId:`dynasty_${consortV2Id}_challenge`,gameMode:'challenge',challengeConfig:{income:1},specialConsortRulesVersion:1});
assert(leaderboardContext.challengeRowToObject_(leaderboardContext.challengeScoreToRow_(consortV2Challenge)).specialConsortRulesVersion===1,
  'new consort leaderboard version must survive the challenge sheet round trip');
challengeRows.push(leaderboardContext.challengeScoreToRow_(consortV2Challenge));
assert(leaderboardContext.getLeaderboard('', 'challenge', 1, 0).data.some(record=>record.gameId===consortV2Challenge.gameId)&&
  leaderboardContext.getLeaderboard('', 'challenge', 1, 1).data.some(record=>record.gameId===consortV2Challenge.gameId),
  'old and new consort rules must share challenge rankings');
challengeRows.push(leaderboardContext.challengeScoreToRow_(leaderboardContext.normalizeChallengeScore_({...consortV2Challenge,
  specialConsortRulesVersion:0,years:8,maxTreasury:14000})));
assert(leaderboardContext.getLeaderboard('', 'challenge', 1, 1).data.filter(record=>record.gameId===consortV2Challenge.gameId).length===1&&
  challengeRows.filter(row=>leaderboardContext.challengeRowToObject_(row).gameId===consortV2Challenge.gameId).length===2,
  'cross-version challenge rows must merge only in the ranking view');
assert(!read('AppModals.html').includes('舊版妃子規則</button>')&&leaderboardServer.includes('leaderboardViewKey_'),
  'consort version switch must be removed while keeping a read-only merged ranking key');
const challengeResubmission=leaderboardContext.submitChallengeLeaderboardScore_({...campaignScore,gameId:mixedId,dynastyId:`dynasty_${mixedId}`,gameMode:'challenge',challengeConfig:{income:1},maxTreasury:9500});
assert(challengeResubmission.ok&&challengeResubmission.removedStandardRecords===1&&
  !leaderboardRows.some(row=>leaderboardContext.rowToObject_(row).gameId===mixedId),
  'challenge resubmission must physically remove the same record from the standard sheet');

assert(read('shared/dynasty-rules.mjs').includes("{id:'recruitment',name:'募兵困難'")&&
  read('shared/dynasty-rules.mjs').includes('calculateChallengePoints'), 'shared challenge rules are missing');
assert(read('ClientShell.html').includes('fullCanvas.width=256')&&read('ClientShell.html').includes('boardCanvas.width=96'), 'avatar upload resize rules are missing');

const challengeRuleMatch=read('ClientCore.html').match(/      const \{ANNUAL_TAX_POLICIES[\s\S]*?(?=      const INVENTORY_SCHEMA_VERSION)/);
assert(challengeRuleMatch,'could not isolate challenge rules');
const challengeContext={globalThis:{},normalizeCorruptionRate:(rate,state)=>Math.max(Number(rate)||.1,(state?.challengeConfig?.corruptionFloor?(.05+state.challengeConfig.corruptionFloor*.05):.05))};
challengeContext.globalThis=challengeContext;
vm.runInNewContext(read('ClientSharedRules.html'),challengeContext);
vm.runInNewContext(`${challengeRuleMatch[0]}\nglobalThis.__challenge={emptyChallengeConfig,normalizeChallengeConfig,calculateChallengePoints,challengeTierOf,normalizeChallengeState,applyChallengeEnergyCost};`,challengeContext);
const challenge=challengeContext.__challenge;
const maximumConfig=Object.fromEntries(['recruitment','income','playerPower','enemyPower','energyCost','corruptionFloor','stabilityDrain'].map(id=>[id,3]));
assert(challenge.calculateChallengePoints(maximumConfig)===27,'maximum challenge score must be 27');
assert(challenge.challengeTierOf(1).label==='艱難'&&challenge.challengeTierOf(5).label==='嚴苛'&&challenge.challengeTierOf(10).label==='地獄'&&challenge.challengeTierOf(17).label==='絕境','challenge tier thresholds are incorrect');
const maximumState=challenge.normalizeChallengeState({gameMode:'challenge',challengeConfig:maximumConfig,corruptionRate:.05});
assert(maximumState.challengePoints===27&&maximumState.corruptionRate===.2,'challenge state normalization failed');
assert(challenge.applyChallengeEnergyCost(9,maximumState)===12,'challenge energy surcharge must round up');
const legacyState=challenge.normalizeChallengeState({treasury:1000,corruptionRate:.05});
assert(legacyState.gameMode==='standard'&&legacyState.challengePoints===0,'legacy saves must remain standard mode');

const challengeServerContext={globalThis:{},console:{error(){},warn(){},log(){}},Date};
challengeServerContext.globalThis=challengeServerContext;
vm.runInNewContext(`${leaderboardServer}\nglobalThis.__normalizeChallengeScore=normalizeChallengeScore_;`,challengeServerContext);
const serverChallenge=challengeServerContext.__normalizeChallengeScore({gameId:'run_challenge_test',name:'測試',years:1,gameMode:'challenge',challengePoints:27,challengeConfig:{playerPower:2}});
assert(serverChallenge.challengePoints===4&&serverChallenge.challengeTier==='艱難','server must recompute challenge points from allowed conditions');

const portraitSource = read('ImageBeta.html').split('      const BetaPortrait =')[0] + `
globalThis.__portraits={BETA_IMAGE_META,betaAllocatePortraits,betaPortraitKey,betaRoyalPortraitId,betaPortraitIdForPerson,betaPortraitIdForCandidate,normalizeEmperorAvatarState,emperorLeaderboardAvatarPayload};`;
const portraitContext = {
  globalThis: {},
  getConsortAge: person => Number(person.age) || 20,
  isRoyalChildMinister: person => !!person?.isRoyalChild,
  royalIdOf: person => person?.royalId || person?.id
};
portraitContext.globalThis = portraitContext;
vm.runInNewContext(portraitSource, portraitContext);
const portraits = portraitContext.__portraits;
const royalChild = { id: 'child-1', royalId: 'royal-1', name: '未賜名', gender: 'male', age: 15 };
const sampleState = {
  gameId: 'run-production-check',
  ministers: [{ id: 'minister-1', name: '測試官', age: 32, civil: 80, military: 40 }],
  consorts: [{ id: 'consort-1', name: '測試妃', age: 22, rank: '答應' }],
  retiredMinisters: [], deceasedConsorts: [], historicalConsorts: [],
  childrenList: [royalChild], royalFamily: []
};
const firstAssignments = portraits.betaAllocatePortraits(sampleState, {});
assert(Object.keys(portraits.BETA_IMAGE_META).length===184,'expanded portrait metadata count is incorrect');
assert(portraits.BETA_IMAGE_META.civil_young_008&&portraits.BETA_IMAGE_META.military_senior_004&&portraits.BETA_IMAGE_META.consort_senior_005&&portraits.BETA_IMAGE_META.royal_princess_016_adult,'expanded portrait IDs are missing');
const specialTalentIds=['guan_yu','lu_bu','yue_fei','sun_wu','bai_qi','xiang_yu','li_jing','wu_qi','zhao_yun','zhang_fei','han_xin','huo_qubing','wei_qing','xu_da','qi_jiguang','zhou_yu','guo_ziyi','zhuge_liang','zhang_liang','xiao_he','wei_zheng','di_renjie','bao_zheng','fan_zhongyan','wang_an_shi'];
assert(specialTalentIds.every(id=>portraits.BETA_IMAGE_META[`special_talent_${id}`]),'dedicated special-talent portrait IDs are missing');
assert(specialTalentIds.every(id=>read('ClientCore.html').includes(`key:'${id}'`)),'portrait list and special-person roster are out of sync');
const preservedAssignments=portraits.betaAllocatePortraits(sampleState,{'minister:minister-1':'civil_young_001','consort:consort-1':'consort_young_001'});
assert(preservedAssignments['minister:minister-1']==='civil_young_001'&&preservedAssignments['consort:consort-1']==='consort_young_001','existing portrait assignments changed after pool expansion');
const specialMinister={id:'special-guan',name:'關羽',age:38,civil:75,military:110,specialId:'guan_yu'};
const specialAssignments=portraits.betaAllocatePortraits({...sampleState,ministers:[specialMinister]}, {'minister:special-guan':'military_middle_001'});
assert(specialAssignments['minister:special-guan']==='special_talent_guan_yu','old generic assignment did not migrate to the dedicated special-talent portrait');
assert(portraits.betaPortraitIdForPerson(sampleState,{'minister:special-guan':'military_middle_001'},'minister',specialMinister)==='special_talent_guan_yu','special-talent detail view did not immediately override an old generic assignment');
const archivedSpecialAssignments=portraits.betaAllocatePortraits({...sampleState,ministers:[],retiredMinisters:[specialMinister]}, {'minister:special-guan':'military_middle_001'});
assert(archivedSpecialAssignments['minister:special-guan']==='special_talent_guan_yu','archived special talent did not retain the dedicated portrait');
const specialConsort={id:'consort-special',name:'長孫',age:24,rank:'皇后',specialConsortId:'zhangsun'};
const specialConsortState={...sampleState,consorts:[specialConsort]};
const staleConsortPortrait={'consort:consort-special':'consort_young_001'};
assert(portraits.betaAllocatePortraits(specialConsortState,staleConsortPortrait)['consort:consort-special']==='special_zhangsun'&&
  portraits.betaPortraitIdForPerson(specialConsortState,staleConsortPortrait,'consort',specialConsort)==='special_zhangsun',
  'special consorts must use their dedicated list and detail portraits even with an old generic assignment');
const specialCandidate={id:'candidate-zhuge',name:'諸葛亮',age:35,civil:115,military:72,specialId:'zhuge_liang'};
assert(portraits.betaPortraitIdForCandidate(sampleState,{},'minister',specialCandidate)==='special_talent_zhuge_liang','special recruit candidate did not receive its dedicated portrait');
const expandedPoolState={...sampleState,gameId:'expanded-pool-check',childrenList:[],
  ministers:[...[...Array(8)].map((_,index)=>({id:`civil-${index}`,name:`文官${index}`,age:25,civil:80,military:20})),
    ...[...Array(8)].map((_,index)=>({id:`military-${index}`,name:`武將${index}`,age:25,civil:20,military:80}))],
  consorts:[...Array(13)].map((_,index)=>({id:`consort-${index}`,name:`妃嬪${index}`,age:22,rank:'答應'}))};
const expandedPoolAssignments=Object.values(portraits.betaAllocatePortraits(expandedPoolState,{}));
assert(expandedPoolAssignments.some(id=>/^civil_young_00[5-8]$/.test(id)),'new civil portraits are not reachable by allocation');
assert(expandedPoolAssignments.some(id=>/^military_young_00[5-8]$/.test(id)),'new military portraits are not reachable by allocation');
assert(expandedPoolAssignments.some(id=>/^consort_young_0(09|1[0-3])$/.test(id)),'new consort portraits are not reachable by allocation');
const renamedAssignments = portraits.betaAllocatePortraits({ ...sampleState, childrenList: [{ ...royalChild, name: '永安' }] }, firstAssignments);
assert(firstAssignments['royal:royal-1'] === renamedAssignments['royal:royal-1'], 'royal portrait changed after renaming');
const childPortrait = portraits.betaRoyalPortraitId(sampleState, firstAssignments, royalChild);
const adultPortrait = portraits.betaRoyalPortraitId(sampleState, firstAssignments, { ...royalChild, age: 16 });
assert(childPortrait.endsWith('_child') && adultPortrait.endsWith('_adult'), 'royal age-stage switch failed');
assert(childPortrait.replace('_child', '') === adultPortrait.replace('_adult', ''), 'royal child/adult pair does not share one identity');
const royalMinister = { id: 'minister-royal', royalId: 'royal-1', isRoyalChild: true, name: '皇子 永安', gender: 'male', age: 20 };
const officialPortrait = portraits.betaPortraitIdForPerson({ ...sampleState, ministers: [royalMinister] }, firstAssignments, 'minister', royalMinister);
assert(officialPortrait === adultPortrait, 'adult royal official did not retain the paired adult portrait');
const customAsset={full:'data:image/webp;base64,AAAA',leaderboard:'data:image/webp;base64,AAAA'};
const customState=portraits.normalizeEmperorAvatarState({gameId:'run-avatar',currentEmperorId:'emperor-avatar',emperorHistory:[],
  emperorAvatar:{kind:'custom',assetId:'custom_1234abcd'},emperorAvatarAssets:{custom_1234abcd:customAsset,custom_deadbeef:customAsset}});
assert(customState.emperorAvatar.kind==='custom'&&Object.keys(customState.emperorAvatarAssets).length===1,'custom emperor avatar deduplication/pruning failed');
assert(portraits.emperorLeaderboardAvatarPayload(customState).avatarValue===customAsset.leaderboard,'leaderboard thumbnail selection failed');

console.log(`Production verification passed: ${gameVersion} responsive ads, reliable throne scrolling, dark theme, court officials, persistent border crises, expedition, historical rankings, cloud save integrity, Pages content, character and audio assets.`);
