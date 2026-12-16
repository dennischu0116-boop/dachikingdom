/** 1.7.5：王朝挑戰序號。每個王朝一列，與五個存檔槽位分離。 */
const QING_ATTEMPT_SHEET='王朝挑戰紀錄';
const QING_ATTEMPT_HEADERS=['dynastyId','secretHash','sequence','pendingKey','pendingInput','pendingRolls','updatedAt'];

function qingAttemptSheet_(){
  const book=SpreadsheetApp.openById(QING_SPREADSHEET_ID);
  let sheet=book.getSheetByName(QING_ATTEMPT_SHEET);
  if(!sheet){sheet=book.insertSheet(QING_ATTEMPT_SHEET);sheet.appendRow(QING_ATTEMPT_HEADERS);sheet.setFrozenRows(1);}
  const headers=sheet.getRange(1,1,1,QING_ATTEMPT_HEADERS.length).getValues()[0].map(String);
  if(headers.some((value,index)=>value!==QING_ATTEMPT_HEADERS[index]))throw new Error('挑戰紀錄欄位不符，已停止寫入。');
  return sheet;
}
function qingAttemptRow_(sheet,dynastyId){
  const last=sheet.getLastRow();if(last<2)return null;
  const cache=CacheService.getScriptCache(),cacheKey='qing_attempt_row_'+dynastyId;
  const cachedRow=Number(cache.get(cacheKey));
  if(Number.isInteger(cachedRow)&&cachedRow>=2&&cachedRow<=last){
    const value=sheet.getRange(cachedRow,1,1,QING_ATTEMPT_HEADERS.length).getValues()[0];
    if(String(value[0])===dynastyId)return {row:cachedRow,secretHash:String(value[1]),sequence:Number(value[2])||0,
      pendingKey:String(value[3]||''),pendingInput:String(value[4]||''),pendingRolls:String(value[5]||'')};
  }
  const ids=sheet.getRange(2,1,last-1,1).getValues();
  const index=ids.findIndex(row=>String(row[0])===dynastyId);
  if(index<0)return null;
  const row=index+2,value=sheet.getRange(row,1,1,QING_ATTEMPT_HEADERS.length).getValues()[0];
  cache.put(cacheKey,String(row),21600);
  return {row,secretHash:String(value[1]),sequence:Number(value[2])||0,
    pendingKey:String(value[3]||''),pendingInput:String(value[4]||''),
    pendingRolls:String(value[5]||'')};
}
function qingAttemptHash_(value){
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    String(value),Utilities.Charset.UTF_8)).replace(/=+$/g,'');
}
function qingAttemptValidId_(value){
  return /^dynasty_[A-Za-z0-9_-]{3,112}$/.test(String(value||''));
}
function qingAttemptWord_(value){
  let hash=2166136261,text=String(value);
  for(let index=0;index<text.length;index++)hash=Math.imul(hash^text.charCodeAt(index),16777619);
  return hash>>>0;
}
/** 戰後批次補交；同一王朝仍只佔既有工作表的一列。 */
function syncRankedAttempts(dynastyId,secret,seed,receipts){
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(500))return {ok:false,busy:true,error:'挑戰紀錄暫時繁忙。'};
  try{
    dynastyId=String(dynastyId||'');secret=String(secret||'');seed=String(seed||'');
    if(!qingAttemptValidId_(dynastyId)||!(/^[a-f0-9]{64,128}$/).test(secret)||
      !(/^[a-f0-9]{64}$/).test(seed)||!Array.isArray(receipts)||!receipts.length||receipts.length>32)
      throw new Error('挑戰紀錄格式不正確。');
    const verified=receipts.map((item,index)=>{
      const sequence=Number(item?.sequence),attempt=Number(item?.attempt),rollCount=Number(item?.rollCount);
      const key=String(item?.key||'');
      if(!Number.isInteger(sequence)||sequence<1||sequence>10000000||
        !Number.isInteger(attempt)||attempt<0||attempt>10000000||
        !Number.isInteger(rollCount)||rollCount<1||rollCount>64||!key||key.length>180||
        !(/^[a-f0-9]{1,8}$/).test(String(item.deploymentHash||''))||
        (index&&sequence!==Number(receipts[index-1].sequence)+1))throw new Error('挑戰序號不連續。');
      const rolls=Array.from({length:rollCount},(_,draw)=>
        qingAttemptWord_(`${seed}|${key}|${attempt}|${draw}`)/4294967296);
      const digest=qingAttemptWord_(`${seed}|${key}|${attempt}|${rolls.join(',')}|${item.deploymentHash}`).toString(16);
      if(String(item.digest)!==digest)throw new Error('挑戰抽選資料不符。');
      return {sequence,digest};
    });
    const sheet=qingAttemptSheet_(),stored=qingAttemptRow_(sheet,dynastyId);
    const secretHash=qingAttemptHash_(secret),seedHash=qingAttemptHash_(seed);
    if(stored&&stored.secretHash!==secretHash)return {ok:false,historical:true,error:'此王朝的挑戰識別與既有紀錄不符。'};
    if(stored?.pendingKey==='v2'&&stored.pendingInput!==seedHash)
      return {ok:false,historical:true,error:'這份進度使用不同的戰鬥種子。'};
    const baseline=stored?(stored.pendingKey==='v2'?stored.sequence:stored.sequence+(stored.pendingKey?1:0)):0;
    const overlap=verified.find(item=>item.sequence===baseline);
    if(verified[0].sequence<=baseline&&
      (stored?.pendingKey!=='v2'||!overlap||overlap.digest!==stored.pendingRolls))
      return {ok:false,historical:true,error:'這份進度早於已記錄的挑戰。'};
    const firstNew=verified.find(item=>item.sequence>baseline);
    if(firstNew&&firstNew.sequence!==baseline+1)
      return {ok:false,historical:true,error:'挑戰紀錄出現缺口。'};
    if(!firstNew)return {ok:true,sequence:baseline,reused:true};
    const last=verified[verified.length-1];
    const values=[dynastyId,secretHash,last.sequence,'v2',seedHash,last.digest,Date.now()];
    if(stored)sheet.getRange(stored.row,1,1,values.length).setValues([values]);
    else {sheet.appendRow(values);CacheService.getScriptCache().put('qing_attempt_row_'+dynastyId,String(sheet.getLastRow()),21600);}
    SpreadsheetApp.flush();
    return {ok:true,sequence:last.sequence};
  }catch(error){console.error('syncRankedAttempts: '+error);return {ok:false,error:String(error.message||error)};}
  finally{lock.releaseLock();}
}
function beginRankedAttempt(dynastyId,secret,sequence,key,input,rollCount){
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(500))return {ok:false,busy:true,error:'戰事核對暫時繁忙，請稍候重試。'};
  try{
    dynastyId=String(dynastyId||'');secret=String(secret||'');key=String(key||'');input=String(input||'');
    const seq=Number(sequence),count=Number(rollCount);
    if(!qingAttemptValidId_(dynastyId)||!(/^[a-f0-9]{64,128}$/).test(secret)||
      !Number.isInteger(seq)||seq<0||seq>10000000||!key||key.length>180||input.length>4000||
      !Number.isInteger(count)||count<1||count>64)throw new Error('挑戰識別資料無效。');
    const sheet=qingAttemptSheet_(),stored=qingAttemptRow_(sheet,dynastyId),secretHash=qingAttemptHash_(secret),inputHash=qingAttemptHash_(input);
    if(stored?.pendingKey==='v2')return {ok:false,historical:true,error:'此王朝已使用新版戰鬥紀錄，請更新遊戲頁面。'};
    if(stored&&stored.secretHash!==secretHash)return {ok:false,historical:true,error:'此王朝的挑戰紀錄已存在；較早或不符的備份可繼續遊玩，但新成績不能直接上榜。'};
    if(stored&&stored.pendingKey&&seq===stored.sequence&&stored.pendingKey===key&&stored.pendingInput===inputHash){
      return {ok:true,sequence:seq+1,rolls:JSON.parse(stored.pendingRolls),reused:true};
    }
    if(stored&&seq===stored.sequence&&stored.pendingKey)return {ok:false,historical:true,error:'這份進度已開始另一個挑戰，不能從同一紀錄點改變部署重新抽取。'};
    if(stored&&seq!==stored.sequence+1&&!(seq===stored.sequence&&!stored.pendingKey))
      return {ok:false,historical:true,error:'這份備份早於已記錄的挑戰，不能重新取得排行榜挑戰次數。'};
    if(!stored&&seq!==0)return {ok:false,historical:true,error:'缺少此王朝的原始挑戰紀錄，無法核實排行榜資格。'};
    const nextSequence=stored&&stored.pendingKey?stored.sequence+1:seq;
    const rolls=Array.from({length:count},()=>Math.random());
    const values=[dynastyId,secretHash,nextSequence,key,inputHash,JSON.stringify(rolls),Date.now()];
    if(stored)sheet.getRange(stored.row,1,1,values.length).setValues([values]);
    else {sheet.appendRow(values);CacheService.getScriptCache().put('qing_attempt_row_'+dynastyId,String(sheet.getLastRow()),21600);}
    SpreadsheetApp.flush();
    return {ok:true,sequence:nextSequence+1,rolls,reused:false};
  }catch(error){console.error('beginRankedAttempt: '+error);return {ok:false,error:String(error.message||error)};}
  finally{lock.releaseLock();}
}
function qingAttemptCheckRank_(dynastyId,proof){
  const sheet=qingAttemptSheet_(),stored=qingAttemptRow_(sheet,String(dynastyId||''));
  if(!stored)return !proof||proof.version===2&&Number(proof.sequence)===0&&proof.eligible!==false;
  if(!proof||proof.eligible===false||qingAttemptHash_(proof.secret||'')!==stored.secretHash)return false;
  if(stored.pendingKey==='v2'&&proof.version!==2)return false;
  if(proof.version===2){
    if(Array.isArray(proof.pending)&&proof.pending.length)return false;
    if(stored.pendingKey==='v2')return qingAttemptHash_(proof.seed||'')===stored.pendingInput&&
      Number(proof.sequence)===stored.sequence;
  }
  return Number(proof.sequence)===stored.sequence+(stored.pendingKey?1:0);
}
