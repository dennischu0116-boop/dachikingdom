import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { DYNASTY_RANKING_RULES_VERSION } from '../src/ranking-contract';
import { stableJson } from '../src/trusted-events';
import { applyAllMigrations } from './helpers';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const mf = new Miniflare({ modules: true, script: 'export default { fetch(){ return new Response("ok") } }',
  compatibilityDate: '2026-08-06', d1Databases: { DB: 'phase06b2-cost' } });
const db = await mf.getD1Database('DB');
await applyAllMigrations(db, root);
const now = 1_800_000_000_000;
const state = stableJson({ schemaVersion: 1, rulesVersion: DYNASTY_RANKING_RULES_VERSION, mode: 'standard',
  challengeConfigDigest: 'c'.repeat(64), resources: { treasury: 100, grain: 50, army: 0 },
  availableRewards: [], claimedRewards: ['foundation'], operationCursors: { revenueCycle: 1, maintenanceCycle: 0 },
  rngOperations: 0, lastSequence: 8 });
await db.batch([
  db.prepare('INSERT INTO leaderboard_rules VALUES (?,?,?,?,NULL)').bind(DYNASTY_RANKING_RULES_VERSION, 'standard', '{}', now),
  db.prepare('INSERT INTO players VALUES (?,?,?,?)').bind('cost-player', now, now, 'active'),
  db.prepare('INSERT INTO player_identities VALUES (?,?,?,?,?,?,?,?)')
    .bind('cost-identity', 'cost-player', 'firebase', 'cost-fixture', 'fixture-subject', '成本測試', now, now)
]);

const started = performance.now();
for (let attemptNumber = 0; attemptNumber < 100; attemptNumber += 1) {
  const suffix = String(attemptNumber).padStart(5, '0');
  const dynastyId = `cost-dynasty-${suffix}`;
  const attemptId = `cost-attempt-${suffix}`;
  const statements: D1PreparedStatement[] = [
    db.prepare(`INSERT INTO trusted_dynasties
      (id,owner_identity_id,client_binding_key,mode,rules_version,challenge_config_json,initial_state_json,initial_state_digest,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).bind(dynastyId, 'cost-identity', `cost-binding-${suffix}`, 'standard',
        DYNASTY_RANKING_RULES_VERSION, '{}', state, 'a'.repeat(64), 'active', now, now),
    db.prepare(`INSERT INTO trusted_ranked_attempts
      (id,dynasty_id,owner_identity_id,mode,rules_version,status,sequence,checkpoint_sequence,canonical_state_json,state_digest,
      rng_secret,rng_commitment,active_until,hard_expires_at,created_at,updated_at)
      VALUES (?,?,?,?,?,'active',8,8,?,?,?,?,?,?,?,?)`).bind(attemptId, dynastyId, 'cost-identity', 'standard',
        DYNASTY_RANKING_RULES_VERSION, state, 'b'.repeat(64), 's'.repeat(64), 'r'.repeat(64),
        now + 1000, now + 2000, now, now),
    db.prepare(`INSERT INTO trusted_checkpoints
      (id,attempt_id,dynasty_id,rules_version,sequence,state_json,state_digest,previous_checkpoint_id,created_at)
      VALUES (?,?,?,?,8,?,?,NULL,?)`).bind(`cost-checkpoint-${suffix}`, attemptId, dynastyId,
        DYNASTY_RANKING_RULES_VERSION, state, 'b'.repeat(64), now),
    db.prepare(`INSERT INTO trusted_event_batches
      (attempt_id,idempotency_key,request_hash,start_sequence,end_sequence,event_count,response_json,created_at)
      VALUES (?,?,?,1,8,8,?,?)`).bind(attemptId, `cost-batch-${suffix}`, 'h'.repeat(64),
        JSON.stringify({ sequence: 8, stateDigest: 'b'.repeat(64) }), now)
  ];
  for (let sequence = 1; sequence <= 8; sequence += 1) {
    statements.push(db.prepare(`INSERT INTO trusted_events
      (attempt_id,event_id,sequence,rules_version,event_type,idempotency_key,input_json,input_hash,rng_reference,rng_sample,
      before_digest,after_digest,created_at,prunable_after) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)`)
      .bind(attemptId, `cost-event-${suffix}-${sequence}`, sequence, DYNASTY_RANKING_RULES_VERSION,
        'DEMO_COLLECT_REVENUE', `cost-operation-${suffix}-${sequence}`, JSON.stringify({ cycle: sequence }),
        'i'.repeat(64), 'g'.repeat(64), sequence, 'a'.repeat(64), 'b'.repeat(64), now));
  }
  await db.batch(statements);
}
const seedMs = performance.now() - started;

const payload = await db.prepare(`SELECT
  (SELECT SUM(length(id)+length(client_binding_key)+length(challenge_config_json)+length(initial_state_json)+length(initial_state_digest)+80) FROM trusted_dynasties) AS dynastyBytes,
  (SELECT SUM(length(id)+length(dynasty_id)+length(canonical_state_json)+length(state_digest)+length(rng_secret)+length(rng_commitment)+120) FROM trusted_ranked_attempts) AS attemptBytes,
  (SELECT SUM(length(id)+length(attempt_id)+length(state_json)+length(state_digest)+80) FROM trusted_checkpoints) AS checkpointBytes,
  (SELECT SUM(length(attempt_id)+length(idempotency_key)+length(request_hash)+length(response_json)+80) FROM trusted_event_batches) AS batchBytes,
  (SELECT SUM(length(attempt_id)+length(event_id)+length(event_type)+length(idempotency_key)+length(input_json)+length(input_hash)+length(rng_reference)+length(before_digest)+length(after_digest)+120) FROM trusted_events) AS eventBytes`).first<any>();
const measuredPayloadBytes = ['dynastyBytes', 'attemptBytes', 'checkpointBytes', 'batchBytes', 'eventBytes']
  .reduce((sum, key) => sum + Number(payload[key] || 0), 0);
assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM trusted_ranked_attempts').first<any>()).count, 100);
assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM trusted_events').first<any>()).count, 800);

const sampleEvent = (sequence: number) => ({ eventId: `sample-event-${String(sequence).padStart(4, '0')}`, sequence,
  rulesVersion: DYNASTY_RANKING_RULES_VERSION, type: 'DEMO_COLLECT_REVENUE', input: { cycle: sequence },
  idempotencyKey: `sample-operation-${String(sequence).padStart(4, '0')}` });
const batches = [1, 8, 32].map(eventCount => {
  const requestBytes = Buffer.byteLength(stableJson({ attemptId: 'ta_fixture', idempotencyKey: `batch-${eventCount}`,
    expectedStateDigest: 'd'.repeat(64), events: Array.from({ length: eventCount }, (_, index) => sampleEvent(index + 1)),
    createCheckpoint: eventCount === 32 }));
  return {
    eventCount, measuredRequestBytes: requestBytes,
    theoreticalRowsWrittenWithoutCheckpoint: eventCount + 3,
    theoreticalRowsWrittenWithCheckpoint: eventCount + 4,
    note: 'events + batch receipt + attempt CAS update + bounded audit; checkpoint adds one row'
  };
});
const perAttemptPayload = measuredPayloadBytes / 100;
const scales = [100, 1_000, 10_000].map(dynasties => ({
  dynasties,
  projectedPayloadBytes: Math.round(perAttemptPayload * dynasties),
  projectedEventsAtEightPerAttempt: dynasties * 8,
  projectionBasis: 'linear projection from the measured 100-attempt local fixture; SQLite pages and indexes are excluded'
}));

await fs.writeFile(path.join(root, 'workers/trusted-events-cost-results.json'), `${JSON.stringify({
  generatedAt: new Date().toISOString(), environment: `${process.platform}/${process.arch} Node ${process.version}`,
  localMeasurement: { attempts: 100, eventsPerAttempt: 8, checkpointsPerAttempt: 1,
    payloadBytes: measuredPayloadBytes, seedMs: Number(seedMs.toFixed(2)),
    caveat: 'Miniflare local D1 payload-column measurement; production network, SQLite page/index overhead and Cloudflare billing telemetry are not measured.' },
  batchMeasurements: batches,
  scaleEstimates: scales,
  retentionExamples: [
    { eventsPerAttempt: 3_200, checkpointEveryEvents: 32, checkpoints: 100, note: 'theoretical long-running example, not a production retention commitment' },
    { eventsPerAttempt: 3_200, checkpointEveryEvents: 128, checkpoints: 25, note: 'theoretical; larger replay window after the retained checkpoint' }
  ]
}, null, 2)}\n`);

await mf.dispose();
console.log('Trusted event cost fixture passed: 100 measured attempts plus 1,000/10,000 linear projections and bounded batch costs.');
