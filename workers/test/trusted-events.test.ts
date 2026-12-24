import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { ApiError } from '../src/http';
import { DYNASTY_RANKING_RULES_VERSION } from '../src/ranking-contract';
import { beginTrustedAttempt, completeTrustedAttempt, createTrustedDynasty, deriveTrustedRngReference,
  renewTrustedAttempt, resumeExpiredTrustedAttempt, resumeTrustedAttempt, submitTrustedEventBatch,
  type TrustedEventInput } from '../src/trusted-events';
import type { Actor } from '../src/types';
import { applyAllMigrations } from './helpers';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("ok")}}',
  compatibilityDate:'2026-08-06',d1Databases:{DB:'phase06b3a-trusted-events'}});
const db=await mf.getD1Database('DB');
await applyAllMigrations(db,root);
const now=1_800_000_000_000;
await db.batch([
  db.prepare('INSERT INTO leaderboard_rules VALUES (?,?,?,?,NULL)').bind(DYNASTY_RANKING_RULES_VERSION,'standard','{}',now),
  db.prepare('INSERT INTO leaderboard_rules VALUES (?,?,?,?,NULL)').bind(DYNASTY_RANKING_RULES_VERSION,'challenge','{}',now),
  db.prepare('INSERT INTO players VALUES (?,?,?,?)').bind('trusted-player',now,now,'active'),
  db.prepare('INSERT INTO players VALUES (?,?,?,?)').bind('other-player',now,now,'active'),
  db.prepare('INSERT INTO player_identities VALUES (?,?,?,?,?,?,?,?)')
    .bind('trusted-identity','trusted-player','firebase','demo-dachikingdom-spa','same-uid','可信玩家',now,now),
  db.prepare('INSERT INTO player_identities VALUES (?,?,?,?,?,?,?,?)')
    .bind('other-identity','other-player','firebase','daqingkingdom-spa-test','same-uid','隔離玩家',now,now)
]);
const actor:Actor={platform:'firebase',subject:'same-uid',identityNamespace:'demo-dachikingdom-spa',
  actorKey:'firebase:demo-dachikingdom-spa:same-uid',tokenType:'firebase',authProvider:'google.com',rankedEligible:true};
const otherActor:Actor={...actor,identityNamespace:'daqingkingdom-spa-test',actorKey:'firebase:daqingkingdom-spa-test:same-uid'};
const anonymous:Actor={...actor,subject:'anon',actorKey:'firebase:demo-dachikingdom-spa:anon',authProvider:'anonymous',rankedEligible:false};
const fixture:Actor={platform:'crazygames',subject:'fixture',identityNamespace:'fixture:test',actorKey:'crazygames:fixture:test:fixture',
  tokenType:'crazygames-fixture',authProvider:'fixture',rankedEligible:false};
let counter=0;
const random=(length:number)=>new Uint8Array(length).fill(++counter%251||1);
const rejects=(code:string)=>(error:unknown)=>error instanceof ApiError&&error.code===code;
const annualEvent=(sequence=1,suffix='annual'):TrustedEventInput=>({eventId:`event-${suffix}-0001`,sequence,
  rulesVersion:DYNASTY_RANKING_RULES_VERSION,type:'ANNUAL_CORE_SETTLEMENT',input:{expectedDynastyYear:2},
  idempotencyKey:`operation-${suffix}-0001`});
const dynastyInput={clientBindingKey:'local-slot-0001',mode:'standard' as const,dynastyName:'天命',emperorName:'玄燁'};

try{
  await assert.rejects(()=>createTrustedDynasty(db,anonymous,dynastyInput,now,random),rejects('TRUSTED_RANKING_IDENTITY_REQUIRED'));
  await assert.rejects(()=>createTrustedDynasty(db,fixture,{...dynastyInput,clientBindingKey:'fixture-slot'},now,random),rejects('TRUSTED_RANKING_IDENTITY_REQUIRED'));
  await assert.rejects(()=>createTrustedDynasty(db,actor,{...dynastyInput,dynastyName:'\u0000'},now,random),rejects('TRUSTED_NAMES_REQUIRED'));

  const dynasty=await createTrustedDynasty(db,actor,dynastyInput,now,random);
  const replay=await createTrustedDynasty(db,actor,dynastyInput,now,random);
  assert.equal(replay.id,dynasty.id); assert.equal(replay.created,false);
  const stored=await db.prepare('SELECT initial_state_json AS state FROM trusted_dynasties WHERE id=?').bind(dynasty.id).first<any>();
  const initial=JSON.parse(stored.state);
  assert.equal(initial.schemaVersion,3); assert.equal(initial.core.treasury,3000); assert.equal(initial.core.population,3000);
  assert.equal(initial.core.army,50); assert.equal(initial.core.ministers.length,11); assert.equal(initial.verification.fullyVerified,false);
  await assert.rejects(()=>beginTrustedAttempt(db,otherActor,{dynastyId:dynasty.id,idempotencyKey:'wrong-owner-begin'},now,random),
    rejects('TRUSTED_DYNASTY_OWNER_REQUIRED'));

  const [one,two]=await Promise.all([
    beginTrustedAttempt(db,actor,{dynastyId:dynasty.id,idempotencyKey:'begin-attempt-0001'},now,random),
    beginTrustedAttempt(db,actor,{dynastyId:dynasty.id,idempotencyKey:'begin-attempt-0001'},now,random)
  ]);
  assert.equal(one.id,two.id); assert.ok(one.replayed!==two.replayed);
  const attempt=one;
  await assert.rejects(()=>beginTrustedAttempt(db,actor,{dynastyId:dynasty.id,idempotencyKey:'second-device-begin'},now+1,random),
    rejects('TRUSTED_ATTEMPT_ALREADY_ACTIVE'));

  await assert.rejects(()=>submitTrustedEventBatch(db,actor,{attemptId:attempt.id,idempotencyKey:'unsupported-batch',
    expectedStateDigest:attempt.stateDigest,events:[{...annualEvent(),type:'YEAR_END'}]},now+2,random),rejects('UNSUPPORTED_TRUSTED_EVENT'));
  await assert.rejects(()=>submitTrustedEventBatch(db,actor,{attemptId:attempt.id,idempotencyKey:'forged-before',
    expectedStateDigest:'0'.repeat(64),events:[annualEvent()]},now+3,random),rejects('TRUSTED_STATE_CONFLICT'));

  const annual=annualEvent();
  const committed=await submitTrustedEventBatch(db,actor,{attemptId:attempt.id,idempotencyKey:'annual-batch-0001',
    expectedStateDigest:attempt.stateDigest,events:[annual],createCheckpoint:true},now+4,random);
  assert.equal(committed.attempt.sequence,1); assert.equal(committed.rng.length,0); assert.ok(committed.checkpointId);
  const resumed=await resumeTrustedAttempt(db,actor,attempt.id,committed.checkpointId,now+5);
  assert.equal(resumed.state.core.dynastyYear,2); assert.equal(resumed.state.core.treasury,3205);
  assert.equal(resumed.state.core.population,3060); assert.equal(resumed.state.annualCoreSettlements,1);
  assert.equal(resumed.state.verification.fullyVerified,false);

  const sameRng=await deriveTrustedRngReference('01'.repeat(32),attempt.id,2,'ANNUAL_CORE_SETTLEMENT');
  assert.equal(sameRng,await deriveTrustedRngReference('01'.repeat(32),attempt.id,2,'ANNUAL_CORE_SETTLEMENT'));
  await assert.rejects(()=>submitTrustedEventBatch(db,actor,{attemptId:attempt.id,idempotencyKey:'annual-batch-0002',
    expectedStateDigest:resumed.stateDigest,events:[annualEvent(2,'renamed-operation')]},now+6,random),
    rejects('ANNUAL_DEPENDENCIES_UNVERIFIED'));
  assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM trusted_events WHERE attempt_id=?').bind(attempt.id).first<any>()).count,1);

  const initialCheckpoint=await db.prepare('SELECT id FROM trusted_checkpoints WHERE attempt_id=? AND sequence=0').bind(attempt.id).first<any>();
  await assert.rejects(()=>resumeTrustedAttempt(db,actor,attempt.id,initialCheckpoint.id,now+7),rejects('TRUSTED_CHECKPOINT_ROLLBACK_BLOCKED'));
  await db.prepare("UPDATE trusted_checkpoints SET rules_version='foreign-version' WHERE id=?").bind(committed.checkpointId).run();
  await assert.rejects(()=>resumeTrustedAttempt(db,actor,attempt.id,committed.checkpointId,now+8),rejects('TRUSTED_CHECKPOINT_VERSION_CONFLICT'));
  await db.prepare('UPDATE trusted_checkpoints SET rules_version=? WHERE id=?').bind(DYNASTY_RANKING_RULES_VERSION,committed.checkpointId).run();

  await db.prepare('UPDATE trusted_ranked_attempts SET lease_token=?,lease_expires_at=? WHERE id=?')
    .bind('lease_stale_holder',now+60_000,attempt.id).run();
  await assert.rejects(()=>renewTrustedAttempt(db,actor,attempt.id,1,now+9),rejects('TRUSTED_ATTEMPT_BUSY'));
  await db.prepare('UPDATE trusted_ranked_attempts SET lease_expires_at=? WHERE id=?').bind(now+8,attempt.id).run();
  assert.ok((await renewTrustedAttempt(db,actor,attempt.id,1,now+9)).activeUntil>now+9);

  await assert.rejects(()=>db.batch([
    db.prepare(`INSERT INTO trusted_commit_guards(attempt_id,lease_token,version,created_at)
      SELECT id,lease_token,version,? FROM trusted_ranked_attempts WHERE id=? AND version=-1`).bind(now,attempt.id),
    db.prepare('INSERT INTO trusted_commit_assertions VALUES (?,?,?)').bind(attempt.id,'stale',-1),
    db.prepare(`INSERT INTO trusted_protocol_audit(id,attempt_id,dynasty_id,actor_key,action,reason_code,metadata_json,created_at)
      VALUES (?,?,?,?,?,?,?,?)`).bind('must-not-commit',attempt.id,dynasty.id,actor.actorKey,'fixture','BAD','{}',now)
  ]));
  assert.equal(await db.prepare("SELECT id FROM trusted_protocol_audit WHERE id='must-not-commit'").first(),null);

  const resumeInput={attemptId:attempt.id,idempotencyKey:'hard-expiry-resume-0001',checkpointId:committed.checkpointId as string,
    expectedSequence:1,expectedStateDigest:resumed.stateDigest};
  await assert.rejects(()=>resumeExpiredTrustedAttempt(db,actor,resumeInput,now+9,random),
    rejects('TRUSTED_ATTEMPT_NOT_HARD_EXPIRED'));
  await db.prepare(`UPDATE trusted_ranked_attempts SET hard_expires_at=?,active_until=?,status='expired',
    lease_token=NULL,lease_expires_at=0 WHERE id=?`).bind(now+9,now+9,attempt.id).run();
  await assert.rejects(()=>resumeExpiredTrustedAttempt(db,otherActor,resumeInput,now+10,random),
    rejects('TRUSTED_DYNASTY_OWNER_REQUIRED'));
  await assert.rejects(()=>resumeExpiredTrustedAttempt(db,actor,{...resumeInput,checkpointId:initialCheckpoint.id,
    idempotencyKey:'hard-expiry-rollback-01'},now+10,random),rejects('TRUSTED_CHECKPOINT_ROLLBACK_BLOCKED'));
  const [epochOne,epochTwo]=await Promise.all([
    resumeExpiredTrustedAttempt(db,actor,resumeInput,now+10,random),
    resumeExpiredTrustedAttempt(db,actor,resumeInput,now+10,random)
  ]);
  assert.equal(epochOne.id,attempt.id); assert.equal(epochOne.resumeEpoch,2);
  assert.equal(epochOne.sequence,1); assert.equal(epochOne.stateDigest,resumed.stateDigest);
  assert.equal(epochOne.rngCommitment,attempt.rngCommitment); assert.equal(epochOne.checkpointId,committed.checkpointId);
  assert.ok(epochOne.replayed!==epochTwo.replayed);
  assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM trusted_attempt_epochs WHERE attempt_id=?')
    .bind(attempt.id).first<any>()).count,2);
  assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM trusted_resume_requests WHERE attempt_id=?')
    .bind(attempt.id).first<any>()).count,1);
  await assert.rejects(()=>resumeExpiredTrustedAttempt(db,actor,{...resumeInput,expectedSequence:0},now+10,random),
    rejects('IDEMPOTENCY_KEY_REUSED'));

  const completed=await completeTrustedAttempt(db,actor,attempt.id,1,resumed.stateDigest,now+11);
  assert.equal(completed.status,'completed');
  await assert.rejects(()=>beginTrustedAttempt(db,actor,{dynastyId:dynasty.id,idempotencyKey:'rebuild-after-complete'},now+12,random),
    rejects('TRUSTED_ATTEMPT_HISTORY_LOCKED'));

  const challengeConfig={recruitment:1,income:2,playerPower:0,enemyPower:0,energyCost:0,corruptionFloor:1,stabilityDrain:1};
  const challenge=await createTrustedDynasty(db,actor,{clientBindingKey:'challenge-slot-01',mode:'challenge',challengeConfig,
    dynastyName:'永安',emperorName:'測試帝'},now,random);
  assert.ok(challenge.id.startsWith('td_'));
  await assert.rejects(()=>createTrustedDynasty(db,actor,{clientBindingKey:'bad-challenge',mode:'challenge',
    challengeConfig:{scenario:'demo'},dynastyName:'永安',emperorName:'測試帝'},now,random),rejects('INVALID_CHALLENGE_CONFIG'));

  const interrupted=await beginTrustedAttempt(db,actor,{dynastyId:challenge.id,idempotencyKey:'interrupted-begin'},now+20,random);
  await db.prepare(`CREATE TRIGGER reject_trusted_event_fixture BEFORE INSERT ON trusted_events
    BEGIN SELECT RAISE(ABORT,'fixture database interruption'); END`).run();
  await assert.rejects(()=>submitTrustedEventBatch(db,actor,{attemptId:interrupted.id,idempotencyKey:'interrupted-batch',
    expectedStateDigest:interrupted.stateDigest,events:[annualEvent()]},now+21,random),rejects('DATABASE_UNAVAILABLE'));
  await db.prepare('DROP TRIGGER reject_trusted_event_fixture').run();
  assert.equal((await resumeTrustedAttempt(db,actor,interrupted.id,undefined,now+22)).sequence,0);
  assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM trusted_event_batches WHERE attempt_id=?').bind(interrupted.id).first<any>()).count,0);

  const peopleDynasty=await createTrustedDynasty(db,actor,{...dynastyInput,clientBindingKey:'people-slot-0001'},now+30,random);
  const peopleAttempt=await beginTrustedAttempt(db,actor,{dynastyId:peopleDynasty.id,idempotencyKey:'people-begin-0001'},now+31,random);
  const peopleEvent:TrustedEventInput={eventId:'people-annual-event-0001',sequence:1,
    rulesVersion:DYNASTY_RANKING_RULES_VERSION,type:'ANNUAL_PERSON_SETTLEMENT',input:{expectedDynastyYear:2},
    idempotencyKey:'people-annual-operation-0001'};
  const peopleBatch={attemptId:peopleAttempt.id,idempotencyKey:'people-annual-batch-0001',
    expectedStateDigest:peopleAttempt.stateDigest,events:[peopleEvent],createCheckpoint:true};
  const peopleCommitted=await submitTrustedEventBatch(db,actor,peopleBatch,now+32,random);
  assert.equal(peopleCommitted.rng.length,1);
  const peopleReplay=await submitTrustedEventBatch(db,actor,peopleBatch,now+33,random);
  assert.equal(peopleReplay.replayed,true);
  assert.deepEqual(peopleReplay.rng,peopleCommitted.rng);
  const peopleState=await resumeTrustedAttempt(db,actor,peopleAttempt.id,peopleCommitted.checkpointId,now+34);
  assert.equal(peopleState.state.annualPersonSettlements,1);
  assert.equal(peopleState.state.personAnnualPreparedFor,2);
  assert.equal(peopleState.state.core.ministers[0].age,49);
  await assert.rejects(()=>submitTrustedEventBatch(db,actor,{attemptId:peopleAttempt.id,idempotencyKey:'people-forged-child',
    expectedStateDigest:peopleState.stateDigest,events:[{eventId:'people-forged-child-0001',sequence:2,
      rulesVersion:DYNASTY_RANKING_RULES_VERSION,type:'CHILD_EDUCATION',input:{childId:'forged-child'},
      idempotencyKey:'people-forged-child-operation'}]},now+35,random),rejects('INVALID_ROYAL_CHILD'));
  assert.equal((await resumeTrustedAttempt(db,actor,peopleAttempt.id,undefined,now+36)).sequence,1);
  assert.equal((await db.prepare("SELECT COUNT(*) AS count FROM leaderboard_entries WHERE verification_status='verified'").first<any>()).count,0);
  console.log('Trusted annual core protocol passed: canonical initial state, ownership, fail-closed reducer, RNG binding, CAS rollback, leases, checkpoints and attempt lifetime lock.');
}finally{await mf.dispose();}
