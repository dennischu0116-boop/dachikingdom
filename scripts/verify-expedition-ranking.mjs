import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const assert=(ok,message)=>{if(!ok)throw new Error(message);};
class Sheet {
    constructor(name){this.name=name;this.rows=[];this.columns=20;}
    getMaxColumns(){return this.columns;}
    insertColumnsAfter(index,count){this.columns+=count;}
    getLastRow(){return this.rows.length;}
    getRange(row,col,height,width){return {
        getValues:()=>Array.from({length:height},(_,i)=>Array.from({length:width},(_,j)=>this.rows[row-1+i]?.[col-1+j]??'')),
        setValues:values=>{values.forEach((items,i)=>{if(!this.rows[row-1+i])this.rows[row-1+i]=[];items.forEach((value,j)=>{this.rows[row-1+i][col-1+j]=value;});});return this;}
    };}
    appendRow(values){this.rows.push(values.slice());}
    setFrozenRows(){}
}
const sheets=new Map();
const book={getSheetByName:name=>sheets.get(name)||null,insertSheet:name=>{const sheet=new Sheet(name);sheets.set(name,sheet);return sheet;}};
const context={console:{error:()=>{}},SpreadsheetApp:{openById:()=>book,flush:()=>{}},LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})}};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root,'程式碼.js'),'utf8')+`\nglobalThis.rankTest={submitExpeditionLeaderboardScore,getExpeditionLeaderboard,challengePoints_};`,context);
const api=context.rankTest;
const base={gameId:'run_1790000000000_standard',dynastyId:'dynasty_1',name:'康熙',eraName:'康熙',gameMode:'standard',
    rulesVersion:1,highestCleared:12,wins:12,merit:1500,unlocked:true,gameWon:true};
assert(!api.submitExpeditionLeaderboardScore({...base,gameId:'run_test_1'}).ok,'test saves must be excluded');
assert(!api.submitExpeditionLeaderboardScore({...base,unlocked:false}).ok,'locked saves must be excluded');
assert(!api.submitExpeditionLeaderboardScore({...base,wins:11}).ok,'impossible stage count must be excluded');
assert(api.submitExpeditionLeaderboardScore(base).ok,'valid standard score must save');
assert(api.submitExpeditionLeaderboardScore({...base,highestCleared:10,wins:10,merit:1000}).ok,'repeated older submission should merge');
let listing=api.getExpeditionLeaderboard('standard',1,base.gameId);
assert(listing.ok&&listing.data.length===1&&Number(listing.data[0].highestCleared)===12&&listing.mine.rank===1,'old retry must not lower record');
const challengeConfig={playerPower:1};
const challenge={...base,gameId:'run_1790000000001_challenge',gameMode:'challenge',highestCleared:5,wins:5,merit:400,
    challengeConfig,challengePoints:api.challengePoints_(challengeConfig)};
assert(!api.submitExpeditionLeaderboardScore({...challenge,challengePoints:99}).ok,'challenge score must match configured difficulty');
assert(api.submitExpeditionLeaderboardScore(challenge).ok,'valid challenge score must save');
assert(api.getExpeditionLeaderboard('standard',1,'').data.length===1,'challenge score must not enter standard ranking');
assert(api.getExpeditionLeaderboard('challenge',1,challenge.gameId,'艱難').data.length===1,'challenge tier must have its own ranking');
assert(api.getExpeditionLeaderboard('challenge',1,challenge.gameId,'嚴苛').data.length===0,'other difficulty tier must remain separate');
const redesigned={...base,gameId:'run_1790000000002_redesign',rulesVersion:2,highestCleared:3,wins:3,
    merit:300,totalMerit:5000};
assert(api.submitExpeditionLeaderboardScore(redesigned).ok,'new rules score must save beside old records');
assert(api.getExpeditionLeaderboard('standard',2,redesigned.gameId).data.length===1&&
    api.getExpeditionLeaderboard('standard',1,base.gameId).data.length===1,'old and new rules must remain isolated');
assert(api.getExpeditionLeaderboard('standard',2,redesigned.gameId,'一般','merit').data[0].totalMerit===5000,
    'new rules must offer a separate total-war-merit ranking');
assert(!api.submitExpeditionLeaderboardScore({...redesigned,totalMerit:200}).ok,
    'total merit cannot be lower than B merit');
assert(!api.getExpeditionLeaderboard('standard',3,'').ok,'unknown rules version must be rejected');
assert(sheets.size===1&&sheets.has('無盡遠征排行榜'),'expedition ranking must not modify existing sheets');
const client=fs.readFileSync(path.join(root,'AppExpedition.html'),'utf8');
assert(!fs.readFileSync(path.join(root,'AppState.html'),'utf8').includes('.submitExpeditionLeaderboardScore(payload)')&&
    client.includes("setDynastyRankMetric('ENDLESS')")&&client.includes("setDynastyRankMetric('MERIT')"),
    'new scores must use the dynasty leaderboard while legacy expedition data stays intact');
assert(fs.readFileSync(path.join(root,'AppState.html'),'utf8').includes("cloudSyncPhase!=='synced'||cloudDirtyRef.current||cloudWritingRef.current"),
    'bound cloud saves must finish the current revision before the new ranking is submitted');
console.log('Expedition leaderboard validation, merge, difficulty partition, and sheet isolation verified.');
