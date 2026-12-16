import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=fs.readFileSync(path.join(root,'CodeBattleLedger.js'),'utf8');
const rows=new Map();
const rowCache=new Map();let lockBusy=false,rowScans=0;
const sheet={
  getLastRow:()=>rows.size,
  getRange:(row,col,height,width)=>{if(row===2&&col===1&&width===1)rowScans++;return ({
    getValues:()=>Array.from({length:height},(_,index)=>{
      const value=rows.get(row+index)||[];return value.slice(col-1,col-1+width);
    }),
    setValues:values=>values.forEach((value,index)=>{
      const old=rows.get(row+index)||[];old.splice(col-1,value.length,...value);rows.set(row+index,old);
    })
  });},
  appendRow:value=>rows.set(rows.size+1,[...value]),
  setFrozenRows:()=>{}
};
const book={getSheetByName:()=>sheet};
const context={console,Date,Math,JSON,Object,Array,String,Number,RegExp,Error,
  QING_SPREADSHEET_ID:'test',
  SpreadsheetApp:{openById:()=>book,flush:()=>{}},
  LockService:{getScriptLock:()=>({tryLock:()=>!lockBusy,releaseLock:()=>{}})},
  CacheService:{getScriptCache:()=>({get:key=>rowCache.get(key)||null,put:(key,value)=>rowCache.set(key,value)})},
  Utilities:{Charset:{UTF_8:'UTF-8'},DigestAlgorithm:{SHA_256:'SHA_256'},
    computeDigest:(_algorithm,text)=>Array.from(createHash('sha256').update(text).digest()),
    base64EncodeWebSafe:bytes=>Buffer.from(bytes).toString('base64url')}
};
rows.set(1,['dynastyId','secretHash','sequence','pendingKey','pendingInput','pendingRolls','updatedAt']);
vm.createContext(context);
vm.runInContext(source+'\nglobalThis.api={begin:beginRankedAttempt,sync:syncRankedAttempts,check:qingAttemptCheckRank_,word:qingAttemptWord_};',context);
const {begin,sync,check,word}=context.api,secret='a'.repeat(64),id='dynasty_run_test';
const first=begin(id,secret,0,'A:1','{"troops":20}',8);
if(!first.ok||first.sequence!==1||!check(id,{secret,sequence:1,eligible:true}))throw new Error('first attempt not recorded');
lockBusy=true;
const busy=begin(id,secret,0,'A:1','{"troops":20}',8);
if(!busy.busy||busy.ok||rows.size!==2)throw new Error('a busy lock must respond promptly without changing the challenge record');
lockBusy=false;
rowCache.clear();
const replay=begin(id,secret,0,'A:1','{"troops":20}',8);
if(!replay.ok||!replay.reused||JSON.stringify(replay.rolls)!==JSON.stringify(first.rolls))throw new Error('old backup rerolled an attempt');
if(rowScans!==1||!check(id,{secret,sequence:1,eligible:true})||rowScans!==1)
  throw new Error('verified challenge row cache must avoid repeated full-column scans');
if(begin(id,secret,0,'A:1','{"troops":30}',8).ok)throw new Error('deployment changed after outcome');
const second=begin(id,secret,1,'A:1','{"troops":30}',8);
if(!second.ok||second.sequence!==2||!check(id,{secret,sequence:2,eligible:true}))throw new Error('valid retry failed');
if(begin(id,secret,0,'A:1','{"troops":20}',8).ok)throw new Error('older backup bypassed sequence');
if(check(id,{secret,sequence:1,eligible:true})||check(id,null)||check(id,{secret:'b'.repeat(64),sequence:2}))throw new Error('rolled back score remained eligible');
if(begin(id,'b'.repeat(64),2,'A:2','{}',8).ok)throw new Error('deleted save reset credentials');
const legacySeed='f'.repeat(64),legacyKey='domestic:region:stage';
const legacyRolls=Array.from({length:8},(_,index)=>word(`${legacySeed}|${legacyKey}|0|${index}`)/4294967296);
const migratedDeploymentHash=word('{"troops":80}').toString(16);
const migratedReceipt={sequence:3,key:legacyKey,attempt:0,rollCount:8,deploymentHash:migratedDeploymentHash,
  digest:word(`${legacySeed}|${legacyKey}|0|${legacyRolls.join(',')}|${migratedDeploymentHash}`).toString(16)};
if(!sync(id,secret,legacySeed,[migratedReceipt]).ok||
  !check(id,{version:2,secret,seed:legacySeed,sequence:3,pending:[],eligible:true})||
  check(id,{secret,sequence:4,eligible:true})||begin(id,secret,3,'A:2','{}',8).ok)
  throw new Error('old challenge row did not migrate safely to background receipts');
const instantId='dynasty_instant_test',seed='c'.repeat(64),instantSecret='d'.repeat(64);
const receipt=(sequence,key,attempt=0,rollCount=8,deployment='{"troops":80}')=>{
  const rolls=Array.from({length:rollCount},(_,index)=>word(`${seed}|${key}|${attempt}|${index}`)/4294967296);
  const deploymentHash=word(deployment).toString(16);
  return {sequence,key,attempt,rollCount,deploymentHash,
    digest:word(`${seed}|${key}|${attempt}|${rolls.join(',')}|${deploymentHash}`).toString(16)};
};
const firstReceipt=receipt(1,'recovery:city:stage');
if(!sync(instantId,instantSecret,seed,[firstReceipt]).ok||
  !check(instantId,{version:2,secret:instantSecret,seed,sequence:1,pending:[],eligible:true}))
  throw new Error('background receipt did not verify the new rank sequence');
if(!sync(instantId,instantSecret,seed,[firstReceipt]).reused)throw new Error('retry duplicated the same receipt');
const changedDeployment=receipt(1,'recovery:city:stage',0,8,'{"troops":99}');
if(sync(instantId,instantSecret,seed,[changedDeployment]).ok)throw new Error('branch changed an acknowledged draw');
const secondReceipt=receipt(2,'recovery:city:stage',1);
if(!sync(instantId,instantSecret,seed,[firstReceipt,secondReceipt]).ok||
  check(instantId,{version:2,secret:instantSecret,seed,sequence:1,pending:[],eligible:true})||
  !check(instantId,{version:2,secret:instantSecret,seed,sequence:2,pending:[],eligible:true}))
  throw new Error('background batch did not preserve monotone rank proof');
if(sync(instantId,instantSecret,'e'.repeat(64),[receipt(3,'A:1')]).ok)
  throw new Error('changing the seed must not preserve rank eligibility');
console.log('Battle ledger verified: legacy replay and instant receipt idempotence, rollback and rank proof.');
