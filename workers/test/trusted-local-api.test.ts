import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {handleLocalTrustedApi} from '../src/local-trusted-api';
import {DYNASTY_RANKING_RULES_VERSION} from '../src/ranking-contract';
import type {Actor} from '../src/types';
import {applyAllMigrations} from './helpers';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("ok")}}',
  compatibilityDate:'2026-08-06',d1Databases:{DB:'phase06b3c-local-api'}});
const db=await mf.getD1Database('DB'),now=1_900_000_000_000;
await applyAllMigrations(db,root);
await db.batch([
  db.prepare('INSERT INTO leaderboard_rules VALUES (?,?,?,?,NULL)').bind(DYNASTY_RANKING_RULES_VERSION,'standard','{}',now),
  db.prepare('INSERT INTO leaderboard_rules VALUES (?,?,?,?,NULL)').bind(DYNASTY_RANKING_RULES_VERSION,'challenge','{}',now),
  db.prepare('INSERT INTO players VALUES (?,?,?,?)').bind('local-player',now,now,'active'),
  db.prepare('INSERT INTO player_identities VALUES (?,?,?,?,?,?,?,?)').bind('local-identity','local-player','firebase',
    'demo-dachikingdom-spa','local-user','本機玩家',now,now)
]);
const actor:Actor={platform:'firebase',subject:'local-user',identityNamespace:'demo-dachikingdom-spa',
  actorKey:'firebase:demo-dachikingdom-spa:local-user',tokenType:'firebase',authProvider:'google.com',rankedEligible:true};
const context={db,actor,environment:'test' as const};
const call=async(method:string,route:string,payload?:unknown,headers:Record<string,string>={})=>{
  const request=new Request(`http://local.test${route}`,{method,headers:{'x-qing-local-fixture':'phase06b3c',
    ...(payload?{'content-type':'application/json'}:{}),...headers},body:payload?JSON.stringify(payload):undefined});
  const response=await handleLocalTrustedApi(request,context); return {response,json:await response.json() as any};
};
try{
  const blocked=await handleLocalTrustedApi(new Request('http://local.test/__local/trusted/dynasties',{method:'POST'}),context);
  assert.equal(blocked.status,403);
  const production=await handleLocalTrustedApi(new Request('http://local.test/__local/trusted/dynasties',{method:'POST',
    headers:{'x-qing-local-fixture':'phase06b3c'}}),{...context,environment:'production'});
  assert.equal(production.status,404);
  const dynasty=(await call('POST','/__local/trusted/dynasties',{clientBindingKey:'phase06b3c-slot',mode:'standard',
    dynastyName:'乾元',emperorName:'測試帝'})).json.data;
  const attempt=(await call('POST','/__local/trusted/attempts',{dynastyId:dynasty.id,idempotencyKey:'local-begin-0001'})).json.data;
  assert.equal(attempt.resumeEpoch,1);
  const policyEvent={eventId:'local-policy-event-0001',sequence:1,rulesVersion:DYNASTY_RANKING_RULES_VERSION,
    type:'NATIONAL_POLICY_SET',input:{category:'morale',choice:'war_relief'},idempotencyKey:'local-policy-operation-0001'};
  const policy=(await call('POST','/__local/trusted/events',{attemptId:attempt.id,idempotencyKey:'local-policy-batch-0001',
    expectedStateDigest:attempt.stateDigest,events:[policyEvent],createCheckpoint:true})).json.data;
  assert.equal(policy.attempt.sequence,1); assert.ok(policy.checkpointId);
  const current=(await call('GET',`/__local/trusted/attempts/${attempt.id}?checkpointId=${policy.checkpointId}`)).json.data;
  assert.equal(current.state.core.nationalPolicies.active.morale,'war_relief');
  const ministerId=current.state.core.ministers[0].id;
  const study=(await call('POST','/__local/trusted/events',{attemptId:attempt.id,idempotencyKey:'local-study-batch-0001',
    expectedStateDigest:current.stateDigest,events:[{eventId:'local-study-event-0001',sequence:2,
      rulesVersion:DYNASTY_RANKING_RULES_VERSION,type:'MINISTER_MANUAL_STUDY',input:{ministerId},
      idempotencyKey:'local-study-operation-0001'}],createCheckpoint:true})).json.data;
  assert.equal(study.attempt.sequence,2); assert.equal(study.rng.length,1);
  const unsupported=await call('POST','/__local/trusted/events',{attemptId:attempt.id,idempotencyKey:'local-war-batch-0001',
    expectedStateDigest:study.attempt.stateDigest,events:[{eventId:'local-war-event-0001',sequence:3,
      rulesVersion:DYNASTY_RANKING_RULES_VERSION,type:'WAR_RESOLUTION',input:{claimedVictory:true},
      idempotencyKey:'local-war-operation-0001'}]});
  assert.equal(unsupported.response.status,400); assert.equal(unsupported.json.error.code,'UNSUPPORTED_TRUSTED_EVENT');
  await db.prepare("UPDATE trusted_ranked_attempts SET status='expired',hard_expires_at=?,active_until=? WHERE id=?")
    .bind(0,0,attempt.id).run();
  const epoch=(await call('POST','/__local/trusted/resume-epoch',{attemptId:attempt.id,idempotencyKey:'local-resume-0001',
    checkpointId:study.checkpointId,expectedSequence:2,expectedStateDigest:study.attempt.stateDigest})).json.data;
  assert.equal(epoch.id,attempt.id); assert.equal(epoch.resumeEpoch,2); assert.equal(epoch.sequence,2);
  assert.equal(epoch.rngCommitment,attempt.rngCommitment);
  assert.equal((await db.prepare("SELECT COUNT(*) AS count FROM leaderboard_entries WHERE verification_status='verified'")
    .first<any>()).count,0);
  console.log('Isolated local trusted API passed: shared policy, server RNG training, checkpoint recovery, resume epoch, fail-closed war and zero verified writes.');
}finally{await mf.dispose();}
