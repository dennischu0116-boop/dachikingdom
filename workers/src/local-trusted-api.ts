// 僅供本機／CI 的隔離 trusted protocol adapter；production index 不 import 此模組。
import { ApiError } from './http';
import type { Actor } from './types';
import { beginTrustedAttempt, createTrustedDynasty, resumeExpiredTrustedAttempt, resumeTrustedAttempt,
  submitTrustedEventBatch } from './trusted-events';

export interface LocalTrustedContext { db:D1Database; actor:Actor; environment:'test'|'production' }

async function body(request:Request):Promise<any>{
  const text=await request.text();
  if(new TextEncoder().encode(text).byteLength>65_536)throw new ApiError(413,'REQUEST_TOO_LARGE','本機測試請求超過 64 KiB');
  try{return text?JSON.parse(text):{};}catch{throw new ApiError(400,'INVALID_JSON','本機測試請求不是有效 JSON');}
}
const json=(status:number,value:unknown)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});

export async function handleLocalTrustedApi(request:Request,context:LocalTrustedContext):Promise<Response>{
  try{
    if(context.environment!=='test')throw new ApiError(404,'ROUTE_NOT_FOUND','本機可信 API 未啟用');
    if(request.headers.get('x-qing-local-fixture')!=='phase06b3c')
      throw new ApiError(403,'LOCAL_FIXTURE_REQUIRED','缺少隔離測試識別');
    const url=new URL(request.url),path=url.pathname.replace(/\/+$/,'');
    if(request.method==='POST'&&path==='/__local/trusted/dynasties')
      return json(201,{ok:true,data:await createTrustedDynasty(context.db,context.actor,await body(request))});
    if(request.method==='POST'&&path==='/__local/trusted/attempts')
      return json(201,{ok:true,data:await beginTrustedAttempt(context.db,context.actor,await body(request))});
    if(request.method==='POST'&&path==='/__local/trusted/events')
      return json(200,{ok:true,data:await submitTrustedEventBatch(context.db,context.actor,await body(request))});
    if(request.method==='POST'&&path==='/__local/trusted/resume-epoch')
      return json(200,{ok:true,data:await resumeExpiredTrustedAttempt(context.db,context.actor,await body(request))});
    const match=path.match(/^\/__local\/trusted\/attempts\/([A-Za-z0-9_.:-]{8,128})$/);
    if(request.method==='GET'&&match)return json(200,{ok:true,data:await resumeTrustedAttempt(context.db,context.actor,
      match[1],url.searchParams.get('checkpointId')||undefined)});
    throw new ApiError(404,'ROUTE_NOT_FOUND','找不到本機可信 API 路徑');
  }catch(error){
    const issue=error instanceof ApiError?error:new ApiError(500,'LOCAL_INTERNAL_ERROR','本機可信 API 失敗');
    return json(issue.status,{ok:false,error:{code:issue.code,message:issue.message}});
  }
}
