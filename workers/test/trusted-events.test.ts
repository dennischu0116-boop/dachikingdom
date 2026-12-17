import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { ApiError } from '../src/http';
import { DYNASTY_RANKING_RULES_VERSION } from '../src/ranking-contract';
import { beginTrustedAttempt, completeTrustedAttempt, createTrustedDynasty, renewTrustedAttempt,
  resumeTrustedAttempt, submitTrustedEventBatch, type TrustedEventInput } from '../src/trusted-events';
import type { Actor } from '../src/types';
import { applyAllMigrations } from './helpers';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const mf = new Miniflare({ modules: true, script: 'export default { fetch(){ return new Response("ok") } }',
  compatibilityDate: '2026-08-06', d1Databases: { DB: 'phase06b2-trusted-events' } });
const db = await mf.getD1Database('DB');
await applyAllMigrations(db, root);

const now = 1_800_000_000_000;
await db.batch([
  db.prepare('INSERT INTO leaderboard_rules VALUES (?,?,?,?,NULL)').bind(DYNASTY_RANKING_RULES_VERSION, 'standard', '{}', now),
  db.prepare('INSERT INTO leaderboard_rules VALUES (?,?,?,?,NULL)').bind(DYNASTY_RANKING_RULES_VERSION, 'challenge', '{}', now),
  db.prepare('INSERT INTO players VALUES (?,?,?,?)').bind('trusted-player', now, now, 'active'),
  db.prepare('INSERT INTO players VALUES (?,?,?,?)').bind('other-player', now, now, 'active'),
  db.prepare('INSERT INTO player_identities VALUES (?,?,?,?,?,?,?,?)')
    .bind('trusted-identity', 'trusted-player', 'firebase', 'demo-dachikingdom-spa', 'same-uid', '可信玩家', now, now),
  db.prepare('INSERT INTO player_identities VALUES (?,?,?,?,?,?,?,?)')
    .bind('other-project-identity', 'other-player', 'firebase', 'daqingkingdom-spa-test', 'same-uid', '另一專案', now, now)
]);

const actor: Actor = { platform: 'firebase', subject: 'same-uid', identityNamespace: 'demo-dachikingdom-spa',
  actorKey: 'firebase:demo-dachikingdom-spa:same-uid', tokenType: 'firebase', authProvider: 'google.com', rankedEligible: true };
const otherProjectActor: Actor = { ...actor, identityNamespace: 'daqingkingdom-spa-test',
  actorKey: 'firebase:daqingkingdom-spa-test:same-uid' };
const anonymousActor: Actor = { ...actor, subject: 'anonymous', actorKey: 'firebase:demo-dachikingdom-spa:anonymous',
  authProvider: 'anonymous', rankedEligible: false };
const fixtureActor: Actor = { platform: 'crazygames', subject: 'fixture-user', identityNamespace: 'fixture:test',
  actorKey: 'crazygames:fixture:test:fixture-user', tokenType: 'crazygames-fixture', authProvider: 'fixture', rankedEligible: false };

let randomCounter = 0;
const deterministicRandom = (length: number) => {
  randomCounter += 1;
  return new Uint8Array(length).fill(randomCounter % 251 || 1);
};
const rejectedWith = (code: string) => (error: unknown) => error instanceof ApiError && error.code === code;
const event = (sequence: number, type: string, input: unknown, suffix = String(sequence)): TrustedEventInput => ({
  eventId: `event-${suffix.padStart(3, '0')}`, sequence, rulesVersion: DYNASTY_RANKING_RULES_VERSION,
  type, input, idempotencyKey: `operation-${suffix.padStart(3, '0')}`
});

try {
  await assert.rejects(() => createTrustedDynasty(db, anonymousActor,
    { clientBindingKey: 'anonymous-dynasty', mode: 'standard' }, now, deterministicRandom), rejectedWith('TRUSTED_RANKING_IDENTITY_REQUIRED'));
  await assert.rejects(() => createTrustedDynasty(db, fixtureActor,
    { clientBindingKey: 'fixture-dynasty', mode: 'standard' }, now, deterministicRandom), rejectedWith('TRUSTED_RANKING_IDENTITY_REQUIRED'));

  const dynasty = await createTrustedDynasty(db, actor,
    { clientBindingKey: 'local-slot-0001', mode: 'standard' }, now, deterministicRandom);
  assert.equal(dynasty.created, true);
  const dynastyReplay = await createTrustedDynasty(db, actor,
    { clientBindingKey: 'local-slot-0001', mode: 'standard' }, now, deterministicRandom);
  assert.equal(dynastyReplay.id, dynasty.id); assert.equal(dynastyReplay.created, false);
  const initialState = await db.prepare('SELECT initial_state_json AS state FROM trusted_dynasties WHERE id=?')
    .bind(dynasty.id).first<any>();
  assert.deepEqual(JSON.parse(initialState.state).resources, { treasury: 0, grain: 0, army: 0 });
  await assert.rejects(() => beginTrustedAttempt(db, otherProjectActor,
    { dynastyId: dynasty.id, idempotencyKey: 'begin-wrong-project' }, now, deterministicRandom), rejectedWith('TRUSTED_DYNASTY_OWNER_REQUIRED'));

  const [beginOne, beginTwo] = await Promise.all([
    beginTrustedAttempt(db, actor, { dynastyId: dynasty.id, idempotencyKey: 'begin-attempt-0001' }, now, deterministicRandom),
    beginTrustedAttempt(db, actor, { dynastyId: dynasty.id, idempotencyKey: 'begin-attempt-0001' }, now, deterministicRandom)
  ]);
  assert.equal(beginOne.id, beginTwo.id); assert.ok(beginOne.replayed !== beginTwo.replayed);
  const attempt = beginOne;
  assert.equal(attempt.sequence, 0); assert.equal(attempt.rulesVersion, DYNASTY_RANKING_RULES_VERSION);
  await assert.rejects(() => beginTrustedAttempt(db, actor,
    { dynastyId: dynasty.id, idempotencyKey: 'begin-other-device' }, now + 1, deterministicRandom), rejectedWith('TRUSTED_ATTEMPT_ALREADY_ACTIVE'));

  await assert.rejects(() => submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-negative-resource', expectedStateDigest: attempt.stateDigest,
    events: [event(1, 'DEMO_PAY_MAINTENANCE', { cycle: 1 }, 'negative')]
  }, now + 2, deterministicRandom), rejectedWith('ILLEGAL_RESOURCE_TRANSITION'));
  assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM trusted_events WHERE attempt_id=?').bind(attempt.id).first<any>()).count, 0);

  const firstEvents = [
    event(1, 'DEMO_COLLECT_REVENUE', { cycle: 1 }, 'revenue'),
    event(2, 'DEMO_CLAIM_MILESTONE', { rewardCode: 'foundation' }, 'reward'),
    event(3, 'DEMO_RNG_AUDIT', { operation: 'sample' }, 'rng')
  ];
  const firstBatch = await submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-first-valid', expectedStateDigest: attempt.stateDigest,
    events: firstEvents, createCheckpoint: true
  }, now + 3, deterministicRandom);
  assert.equal(firstBatch.attempt.sequence, 3); assert.ok(firstBatch.checkpointId);
  assert.equal(firstBatch.rng.length, 3);
  const firstReplay = await submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-first-valid', expectedStateDigest: attempt.stateDigest,
    events: firstEvents, createCheckpoint: true
  }, now + 4, deterministicRandom);
  assert.equal(firstReplay.replayed, true);
  assert.equal(firstReplay.rng[2].reference, firstBatch.rng[2].reference);
  await assert.rejects(() => submitTrustedEventBatch(db, otherProjectActor, {
    attemptId: attempt.id, idempotencyKey: 'batch-first-valid', expectedStateDigest: attempt.stateDigest,
    events: firstEvents, createCheckpoint: true
  }, now + 4, deterministicRandom), rejectedWith('TRUSTED_DYNASTY_OWNER_REQUIRED'));
  await assert.rejects(() => submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-first-valid', expectedStateDigest: attempt.stateDigest,
    events: [event(1, 'DEMO_RNG_AUDIT', { operation: 'sample' }, 'changed')]
  }, now + 5, deterministicRandom), rejectedWith('IDEMPOTENCY_KEY_REUSED'));

  await assert.rejects(() => submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-sequence-jump', expectedStateDigest: firstBatch.attempt.stateDigest,
    events: [event(5, 'DEMO_COLLECT_REVENUE', { cycle: 2 }, 'jump')]
  }, now + 6, deterministicRandom), rejectedWith('TRUSTED_SEQUENCE_CONFLICT'));
  await assert.rejects(() => submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-sequence-backward', expectedStateDigest: firstBatch.attempt.stateDigest,
    events: [event(3, 'DEMO_COLLECT_REVENUE', { cycle: 2 }, 'backward')]
  }, now + 6, deterministicRandom), rejectedWith('TRUSTED_SEQUENCE_CONFLICT'));
  await assert.rejects(() => submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-client-delta', expectedStateDigest: firstBatch.attempt.stateDigest,
    events: [event(4, 'DEMO_COLLECT_REVENUE', { cycle: 2, delta: 999999 }, 'delta')]
  }, now + 7, deterministicRandom), rejectedWith('INVALID_EVENT_INPUT'));
  await assert.rejects(() => submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-unsupported', expectedStateDigest: firstBatch.attempt.stateDigest,
    events: [event(4, 'YEAR_END', {}, 'unsupported')]
  }, now + 8, deterministicRandom), rejectedWith('UNSUPPORTED_TRUSTED_EVENT'));
  await assert.rejects(() => submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-forged-digest', expectedStateDigest: '0'.repeat(64),
    events: [event(4, 'DEMO_COLLECT_REVENUE', { cycle: 2 }, 'forged')]
  }, now + 9, deterministicRandom), rejectedWith('TRUSTED_STATE_CONFLICT'));
  const forgedAfter = event(4, 'DEMO_COLLECT_REVENUE', { cycle: 2 }, 'forged-after');
  forgedAfter.expectedAfterDigest = 'f'.repeat(64);
  await assert.rejects(() => submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-forged-after', expectedStateDigest: firstBatch.attempt.stateDigest,
    events: [forgedAfter]
  }, now + 10, deterministicRandom), rejectedWith('CLIENT_STATE_DIGEST_REJECTED'));
  await assert.rejects(() => submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-duplicate-reward', expectedStateDigest: firstBatch.attempt.stateDigest,
    events: [event(4, 'DEMO_CLAIM_MILESTONE', { rewardCode: 'foundation' }, 'reward-twice')]
  }, now + 11, deterministicRandom), rejectedWith('REWARD_ALREADY_CLAIMED'));
  await assert.rejects(() => submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-duplicate-operation', expectedStateDigest: firstBatch.attempt.stateDigest,
    events: [event(4, 'DEMO_COLLECT_REVENUE', { cycle: 1 }, 'revenue-twice')]
  }, now + 12, deterministicRandom), rejectedWith('DUPLICATE_OPERATION'));

  const latestBefore = await resumeTrustedAttempt(db, actor, attempt.id, undefined, now + 13);
  const initialCheckpoint = await db.prepare('SELECT id FROM trusted_checkpoints WHERE attempt_id=? AND sequence=0')
    .bind(attempt.id).first<any>();
  await assert.rejects(() => resumeTrustedAttempt(db, actor, attempt.id, initialCheckpoint.id, now + 13),
    rejectedWith('TRUSTED_CHECKPOINT_ROLLBACK_BLOCKED'));
  assert.equal(latestBefore.sequence, 3);

  const partialInvalidEvents = [
    event(4, 'DEMO_COLLECT_REVENUE', { cycle: 2 }, 'partial-good'),
    event(5, 'YEAR_END', {}, 'partial-bad')
  ];
  await assert.rejects(() => submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-partial-invalid', expectedStateDigest: firstBatch.attempt.stateDigest,
    events: partialInvalidEvents
  }, now + 14, deterministicRandom), rejectedWith('UNSUPPORTED_TRUSTED_EVENT'));
  assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM trusted_events WHERE attempt_id=?').bind(attempt.id).first<any>()).count, 3);

  const parallelInput = { attemptId: attempt.id, idempotencyKey: 'batch-parallel-request',
    expectedStateDigest: firstBatch.attempt.stateDigest,
    events: [event(4, 'DEMO_PAY_MAINTENANCE', { cycle: 2 }, 'parallel')], createCheckpoint: true };
  const settled = await Promise.allSettled([
    submitTrustedEventBatch(db, actor, parallelInput, now + 15, deterministicRandom),
    submitTrustedEventBatch(db, actor, parallelInput, now + 15, deterministicRandom)
  ]);
  assert.equal(settled.filter(item => item.status === 'fulfilled').length, 1);
  assert.equal(settled.filter(item => item.status === 'rejected').length, 1);
  const parallelSuccess = settled.find(item => item.status === 'fulfilled') as PromiseFulfilledResult<any>;
  const parallelRetry = await submitTrustedEventBatch(db, actor, parallelInput, now + 16, deterministicRandom);
  assert.equal(parallelRetry.replayed, true); assert.equal(parallelRetry.attempt.stateDigest, parallelSuccess.value.attempt.stateDigest);

  const renewed = await renewTrustedAttempt(db, actor, attempt.id, 4, now + 17);
  assert.ok(renewed.activeUntil > now + 17);
  await assert.rejects(() => renewTrustedAttempt(db, actor, attempt.id, 3, now + 18), rejectedWith('TRUSTED_SEQUENCE_CONFLICT'));
  const resumed = await resumeTrustedAttempt(db, actor, attempt.id, parallelSuccess.value.checkpointId, now + 19);
  assert.equal(resumed.sequence, 4); assert.equal(resumed.state.resources.treasury, 120);
  const completed = await completeTrustedAttempt(db, actor, attempt.id, 4, resumed.stateDigest, now + 20);
  assert.equal(completed.status, 'completed');
  await assert.rejects(() => submitTrustedEventBatch(db, actor, {
    attemptId: attempt.id, idempotencyKey: 'batch-after-complete', expectedStateDigest: resumed.stateDigest,
    events: [event(5, 'DEMO_RNG_AUDIT', { operation: 'sample' }, 'after-complete')]
  }, now + 21, deterministicRandom), rejectedWith('TRUSTED_ATTEMPT_NOT_ACTIVE'));

  const challengeDynasty = await createTrustedDynasty(db, actor, { clientBindingKey: 'challenge-slot-01', mode: 'challenge',
    challengeConfig: { scenario: 'default', difficulty: 1 } }, now, deterministicRandom);
  assert.ok(challengeDynasty.id.startsWith('td_'));
  await assert.rejects(() => createTrustedDynasty(db, actor, { clientBindingKey: 'challenge-slot-02', mode: 'challenge',
    challengeConfig: { scenario: 'client-custom', difficulty: 1 } }, now, deterministicRandom), rejectedWith('UNSUPPORTED_CHALLENGE_CONFIG'));

  const interruptedAttempt = await beginTrustedAttempt(db, actor,
    { dynastyId: challengeDynasty.id, idempotencyKey: 'begin-interruption-test' }, now + 30, deterministicRandom);
  await db.prepare(`CREATE TRIGGER reject_trusted_event_fixture BEFORE INSERT ON trusted_events
    BEGIN SELECT RAISE(ABORT, 'fixture database interruption'); END`).run();
  await assert.rejects(() => submitTrustedEventBatch(db, actor, {
    attemptId: interruptedAttempt.id, idempotencyKey: 'batch-database-interruption',
    expectedStateDigest: interruptedAttempt.stateDigest,
    events: [event(1, 'DEMO_COLLECT_REVENUE', { cycle: 1 }, 'interruption')]
  }, now + 31, deterministicRandom), rejectedWith('DATABASE_UNAVAILABLE'));
  await db.prepare('DROP TRIGGER reject_trusted_event_fixture').run();
  const interruptedState = await resumeTrustedAttempt(db, actor, interruptedAttempt.id, undefined, now + 32);
  assert.equal(interruptedState.sequence, 0);
  assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM trusted_event_batches WHERE attempt_id=?')
    .bind(interruptedAttempt.id).first<any>()).count, 0);

  assert.equal((await db.prepare("SELECT COUNT(*) AS count FROM leaderboard_entries WHERE verification_status='verified'").first<any>()).count, 0);
  console.log('Trusted event protocol passed: ownership, isolation, canonical reducer, RNG replay, sequence, checkpoints, concurrency, and fail-closed events.');
} finally {
  await mf.dispose();
}
