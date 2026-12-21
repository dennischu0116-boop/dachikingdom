import assert from 'node:assert/strict';
import { installGlobalApiBridge } from '../src/global-api/client';

const calls: { url:string; init:RequestInit }[] = [];
let mode: 'ok'|'429'|'503' = 'ok';
const rows = [{ rank:1, metric:'TREASURY', scoreValue:9000, tieValue:0, achievedAt:100,
  verificationStatus:'historical', rulesVersion:'dynasty-v1', source:'gas_dynasty',
  dynastyId:'dynasty_fixture', dynastyName:'測試王朝', emperorName:'測試帝', eraName:'測試', mode:'standard' }];

const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}) => {
  const url = String(input); calls.push({ url, init });
  if (mode !== 'ok') return Response.json({ ok:false, error:{ code:`HTTP_${mode}`, message:mode==='429'?'請求過多':'服務中斷' } }, { status:Number(mode) });
  const path = new URL(url).pathname;
  if (path === '/api/v1/leaderboards') return Response.json({ ok:true, data:rows, meta:{ nextCursor:'cursor-2' } });
  if (path === '/api/v1/dynasties/dynasty_fixture') return Response.json({ ok:true, data:{ id:'dynasty_fixture',name:'測試王朝',
    emperorName:'測試帝',eraName:'測試',mode:'standard',rulesVersion:'dynasty-v1',verificationStatus:'historical',source:'gas_dynasty',
    publicDetail:{ dynastyYears:12,treasury:{value:9000} } }, meta:{} });
  if (path === '/api/v1/dynasties/dynasty_fixture/history') return Response.json({ ok:true, data:rows, meta:{} });
  if (path === '/api/v1/dynasties/dynasty_fixture/avatar') return Response.json({ ok:true,
    data:{mimeType:'image/webp',avatarData:'ZmFrZQ=='},meta:{} });
  if (path === '/api/v1/announcements' && init.method !== 'POST') return Response.json({ ok:true,
    data:[{id:'notice',title:'公告',body:'純文字',startsAt:10,endsAt:20}],meta:{} });
  if (path === '/api/v1/admin/announcements/capability') return Response.json({ok:true,data:{allowed:true},meta:{}});
  if (path === '/api/v1/admin/announcements' && (!init.method || init.method === 'GET')) return Response.json({ok:true,data:[],meta:{}});
  if (path.startsWith('/api/v1/admin/announcements')) return Response.json({ok:true,data:{id:'announcement_fixture'},meta:{}}, {status:init.method==='POST'?201:200});
  throw new Error(`Unhandled fixture URL: ${url}`);
};

installGlobalApiBridge({ baseUrl:'https://api.example.test', fetcher:fetcher as typeof fetch,
  getIdToken:async()=>'fixture-id-token' });
const api = globalThis.qingGlobalApi;
assert.equal(api.configured, true);

const leaderboard:any = await api.invoke('getDynastyLeaderboard','standard','TREASURY','測試','dynasty_fixture','');
assert.equal(leaderboard.data[0].record.treasury.value,9000);
assert.equal(leaderboard.data[0].record.verificationStatus,'historical');
assert.equal(leaderboard.nextCursor,'cursor-2');
assert.match(calls[0].url,/mode=standard/); assert.match(calls[0].url,/rulesVersion=dynasty-v1/);

const detail:any = await api.invoke('getDynastyLeaderboardDetails','dynasty_fixture');
assert.equal(detail.record.dynastyYears,12); assert.equal(detail.history[0].source,'gas_dynasty');
const avatar:any = await api.invoke('getDynastyLeaderboardAvatar','dynasty_fixture');
assert.equal(avatar.value,'data:image/webp;base64,ZmFrZQ==');
const announcements:any = await api.invoke('getAnnouncements');
assert.equal(announcements.announcements[0].startAt,10);

assert.equal((await api.invoke('canManageAnnouncements','ignored') as any).allowed,true);
await api.invoke('listAnnouncementAdmin','ignored');
await api.invoke('saveAnnouncement','ignored',{title:'新增',body:'內容',status:'draft'});
const adminCall = calls.find(call => call.init.method === 'POST')!;
assert.equal(new Headers(adminCall.init.headers).get('authorization'),'Bearer fixture-id-token');
assert.match(new Headers(adminCall.init.headers).get('idempotency-key') || '',/^[0-9a-f-]{36}$/);

installGlobalApiBridge({baseUrl:'https://api.example.test',fetcher:fetcher as typeof fetch,
  getAuthToken:async()=>'fresh-crazygames-token',authScheme:'CrazyGames'});
await globalThis.qingGlobalApi.invoke('canManageAnnouncements');
assert.equal(new Headers(calls.at(-1)!.init.headers).get('authorization'),'CrazyGames fresh-crazygames-token');

const retryKeys:string[]=[]; let loseCreateResponse=true;
const responseLossFetcher=(async(input:RequestInfo|URL,init:RequestInit={})=>{
  retryKeys.push(new Headers(init.headers).get('idempotency-key') || '');
  if(loseCreateResponse){loseCreateResponse=false;throw new Error('response lost after commit');}
  return Response.json({ok:true,data:{id:'announcement_replayed'},meta:{}},{status:201});
}) as typeof fetch;
installGlobalApiBridge({baseUrl:'https://api.example.test',fetcher:responseLossFetcher,getIdToken:async()=>'fixture-id-token'});
const retryDraft={title:'斷線重送',body:'只可建立一次',status:'draft'};
await assert.rejects(globalThis.qingGlobalApi.invoke('saveAnnouncement','ignored',retryDraft));
assert.equal((await globalThis.qingGlobalApi.invoke('saveAnnouncement','ignored',retryDraft) as any).announcement.id,'announcement_replayed');
assert.equal(retryKeys.length,2);assert.equal(retryKeys[0],retryKeys[1],'manual retry must reuse the pending create idempotency key');

installGlobalApiBridge({ baseUrl:'https://api.example.test', fetcher:fetcher as typeof fetch,
  getIdToken:async()=>'fixture-id-token' });

api.clearCache(); mode='429'; const before429=calls.length;
await assert.rejects(api.invoke('getDynastyLeaderboard','standard','TREASURY','','',''), (error:any)=>error.status===429);
assert.equal(calls.length,before429+1,'429 must not trigger an automatic retry storm');
api.clearCache(); mode='503'; const before503=calls.length;
await assert.rejects(api.invoke('getAnnouncements'), (error:any)=>error.status===503);
assert.equal(calls.length,before503+1,'503 must not trigger an automatic retry storm');

let timeoutCalls=0;
const timeoutFetcher = ((_input:RequestInfo|URL,init:RequestInit={}) => new Promise<Response>((_resolve,reject)=>{
  timeoutCalls+=1; init.signal?.addEventListener('abort',()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'})));
})) as typeof fetch;
installGlobalApiBridge({ baseUrl:'https://api.example.test', fetcher:timeoutFetcher, timeoutMs:5 });
await assert.rejects(globalThis.qingGlobalApi.invoke('getAnnouncements'), (error:any)=>error.code==='GLOBAL_API_TIMEOUT');
assert.equal(timeoutCalls,1,'timeout must not trigger an automatic retry storm');

installGlobalApiBridge({ baseUrl:'http://untrusted.example', development:false, fetcher:fetcher as typeof fetch });
assert.equal(globalThis.qingGlobalApi.configured,false,'production bridge must reject non-HTTPS API origins');

console.log('Global API client passed: pagination, historical labels, details/avatar/history, admin auth, cache and no-retry degradation.');
