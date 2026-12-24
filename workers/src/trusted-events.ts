import { ApiError } from './http';
import { mapDatabaseError } from './db';
import { DYNASTY_RANKING_RULES_VERSION } from './ranking-contract';
import type { Actor } from './types';
import { DYNASTY_RULES_ENGINE_VERSION, calculateChallengePoints, calculateInitialAnnualCore,
  challengeValueFor, createInitialDynastyCore, emptyChallengeConfig, normalizeChallengeConfig as normalizeGameChallengeConfig,
  normalizeCustomName } from '../../shared/dynasty-rules.mjs';
import { PERSON_RULES_ENGINE_VERSION, ageConsortForNewYear, ageRoyalChild, annualConsortSkillSnapshot,
  calculateAppointmentEnergyCost, calculateMaxEnergy, calculateRoyalTrainingGrowth, calculateRoyalTrainingQuote,
  calculateSuccessionHealth, calculateSuccessionLoyaltyLossForState, createRoyalBabyCore, isMinisterRetiring, manualAcademyCost,
  rollChildEducation, rollMinisterStudyGain, settleMinisterYear,
  specialEmperorAnnualGrowth, updatePersonHistoryPeaks, validHeirs } from '../../shared/person-rules.mjs';
import { POLICY_RULES_ENGINE_VERSION, isNationalPolicyChoice, setNationalPolicy } from '../../shared/policy-rules.mjs';
import { TRUSTED_UNSUPPORTED_DEPENDENCIES } from './trusted-coverage';

export const TRUSTED_EVENT_SCHEMA_VERSION = 3 as const;
export const MAX_TRUSTED_BATCH_EVENTS = 32;
export const MAX_TRUSTED_BATCH_BYTES = 49_152;
export const ATTEMPT_RENEWAL_MS = 6 * 60 * 60 * 1000;
export const ATTEMPT_MAX_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const LEASE_MS = 30_000;
const ID_PATTERN = /^[A-Za-z0-9_.:-]{8,128}$/;

export type TrustedMode = 'standard' | 'challenge';
export type TrustedAttemptStatus = 'active' | 'completed' | 'rejected' | 'expired';
export type TrustedEventType = 'ANNUAL_PERSON_SETTLEMENT'|'ANNUAL_CORE_SETTLEMENT'|'MINISTER_APPOINTMENT'|
  'CHILD_EDUCATION'|'ROYAL_BIRTH'|'IMPERIAL_SUCCESSION'|'NATIONAL_POLICY_SET'|'MINISTER_MANUAL_STUDY';

export interface TrustedCanonicalStateV3 {
  schemaVersion: 3;
  rulesVersion: string;
  rulesEngineVersion: string;
  personRulesVersion: string;
  policyRulesVersion: string;
  mode: TrustedMode;
  challengeConfig: Record<string, number>;
  challengePoints: number;
  core: Record<string, any>;
  annualCoreSettlements: number;
  annualPersonSettlements: number;
  personAnnualPreparedFor: number|null;
  verification: { fullyVerified: false; unsupportedDependencies: string[] };
  lastSequence: number;
}

export interface TrustedEventInput {
  eventId: string;
  sequence: number;
  rulesVersion: string;
  type: TrustedEventType | string;
  input: unknown;
  idempotencyKey: string;
  expectedBeforeDigest?: string;
  expectedAfterDigest?: string;
}

export interface TrustedAttemptView {
  id: string;
  dynastyId: string;
  mode: TrustedMode;
  rulesVersion: string;
  status: TrustedAttemptStatus;
  sequence: number;
  stateDigest: string;
  rngCommitment: string;
  activeUntil: number;
  hardExpiresAt: number;
  resumeEpoch: number;
}

type RandomSource = (length: number) => Uint8Array;
type AttemptRow = {
  id: string; dynastyId: string; ownerIdentityId: string; mode: TrustedMode; rulesVersion: string;
  status: TrustedAttemptStatus; sequence: number; checkpointSequence: number; canonicalStateJson: string;
  stateDigest: string; rngSecret: string; rngCommitment: string; leaseToken: string | null;
  leaseExpiresAt: number; activeUntil: number; hardExpiresAt: number; version: number; resumeEpoch: number;
};

function secureRandom(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
}

function utf8(value: string): Uint8Array { return new TextEncoder().encode(value); }

export function stableJson(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new ApiError(400, 'INVALID_EVENT_INPUT', '事件輸入包含無效數值');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`;
  }
  throw new ApiError(400, 'INVALID_EVENT_INPUT', '事件輸入型別無效');
}

export async function sha256Hex(value: string): Promise<string> {
  const encoded = utf8(value);
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoded.buffer as ArrayBuffer)));
}

async function hmacHex(secretHex: string, value: string): Promise<string> {
  const secret = new Uint8Array(secretHex.match(/../g)?.map(part => Number.parseInt(part, 16)) || []);
  const key = await crypto.subtle.importKey('raw', secret.buffer as ArrayBuffer, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const encoded = utf8(value);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoded.buffer as ArrayBuffer)));
}

export async function deriveTrustedRngReference(secretHex:string,attemptId:string,sequence:number,eventType:string):Promise<string>{
  return hmacHex(secretHex,`qing:event-rng:v2\0${attemptId}\0${sequence}\0${eventType}`);
}

export async function deriveTrustedRngOperation(secretHex:string,attemptId:string,sequence:number,eventType:string,
  operation:string):Promise<string>{
  return hmacHex(secretHex,`qing:person-rng:v1\0${attemptId}\0${sequence}\0${eventType}\0${operation}`);
}

function assertId(value: string, code: string): void {
  if (!ID_PATTERN.test(value)) throw new ApiError(400, code, '識別碼格式無效');
}

function assertTrustedActor(actor: Actor): void {
  if (!actor.rankedEligible || actor.tokenType === 'crazygames-fixture' || actor.authProvider === 'anonymous') {
    throw new ApiError(403, 'TRUSTED_RANKING_IDENTITY_REQUIRED', '此身分不具可信排行參與資格');
  }
}

async function identityId(db: D1Database, actor: Actor): Promise<string> {
  const identity = await db.prepare(`SELECT id FROM player_identities
    WHERE platform=? AND identity_namespace=? AND platform_subject=?`)
    .bind(actor.platform, actor.identityNamespace, actor.subject).first<{ id: string }>();
  if (!identity) throw new ApiError(403, 'TRUSTED_IDENTITY_NOT_REGISTERED', '可信身分尚未註冊');
  return identity.id;
}

function normalizeChallengeConfig(mode: TrustedMode, value: unknown): Record<string, number> {
  const config = normalizeGameChallengeConfig(value);
  const points = calculateChallengePoints(config);
  if (mode === 'standard') {
    if (points !== 0) throw new ApiError(400, 'CHALLENGE_CONFIG_NOT_ALLOWED', '一般模式不可指定挑戰設定');
    return emptyChallengeConfig();
  }
  if (!value || typeof value !== 'object' || Array.isArray(value) || points <= 0) {
    throw new ApiError(400, 'INVALID_CHALLENGE_CONFIG', '挑戰模式必須指定有效的正式挑戰設定');
  }
  const allowed = new Set(Object.keys(config));
  if (Object.keys(value as Record<string,unknown>).some(key => !allowed.has(key))) {
    throw new ApiError(400, 'UNSUPPORTED_CHALLENGE_CONFIG', '挑戰設定包含未支援欄位');
  }
  return config;
}

function parseState(value: string): TrustedCanonicalStateV3 {
  const state = JSON.parse(value) as TrustedCanonicalStateV3;
  if (state.schemaVersion !== TRUSTED_EVENT_SCHEMA_VERSION) throw new ApiError(409, 'UNSUPPORTED_STATE_SCHEMA', '可信狀態版本不支援');
  if (state.rulesEngineVersion !== DYNASTY_RULES_ENGINE_VERSION) throw new ApiError(409, 'TRUSTED_RULES_ENGINE_CONFLICT', '可信規則引擎版本不一致');
  if (state.personRulesVersion !== PERSON_RULES_ENGINE_VERSION) throw new ApiError(409, 'TRUSTED_PERSON_RULES_CONFLICT', '可信人物規則版本不一致');
  if (state.policyRulesVersion !== POLICY_RULES_ENGINE_VERSION) throw new ApiError(409, 'TRUSTED_POLICY_RULES_CONFLICT', '可信國策規則版本不一致');
  return state;
}

async function stateDigest(state: TrustedCanonicalStateV3): Promise<string> {
  return sha256Hex(`qing:canonical-state:v3\0${stableJson(state)}`);
}

function attemptView(row: AttemptRow): TrustedAttemptView {
  return { id: row.id, dynastyId: row.dynastyId, mode: row.mode, rulesVersion: row.rulesVersion,
    status: row.status, sequence: Number(row.sequence), stateDigest: row.stateDigest,
    rngCommitment: row.rngCommitment, activeUntil: Number(row.activeUntil), hardExpiresAt: Number(row.hardExpiresAt),
    resumeEpoch: Number(row.resumeEpoch) };
}

async function readAttempt(db: D1Database, attemptId: string): Promise<AttemptRow> {
  const row = await db.prepare(`SELECT id, dynasty_id AS dynastyId, owner_identity_id AS ownerIdentityId,
    mode, rules_version AS rulesVersion, status, sequence, checkpoint_sequence AS checkpointSequence,
    canonical_state_json AS canonicalStateJson, state_digest AS stateDigest, rng_secret AS rngSecret,
    rng_commitment AS rngCommitment, lease_token AS leaseToken, lease_expires_at AS leaseExpiresAt,
    active_until AS activeUntil, hard_expires_at AS hardExpiresAt, version, resume_epoch AS resumeEpoch
    FROM trusted_ranked_attempts WHERE id=?`).bind(attemptId).first<AttemptRow>();
  if (!row) throw new ApiError(404, 'TRUSTED_ATTEMPT_NOT_FOUND', '找不到可信挑戰');
  return row;
}

async function assertOwner(db: D1Database, actor: Actor, ownerIdentityId: string): Promise<string> {
  assertTrustedActor(actor);
  const owner = await identityId(db, actor);
  if (owner !== ownerIdentityId) throw new ApiError(403, 'TRUSTED_DYNASTY_OWNER_REQUIRED', '只有王朝所有者可以操作');
  return owner;
}

export async function createTrustedDynasty(db: D1Database, actor: Actor, input: {
  clientBindingKey: string; mode: TrustedMode; rulesVersion?: string; challengeConfig?: unknown;
  dynastyName?: string; emperorName?: string;
}, now = Date.now(), random: RandomSource = secureRandom): Promise<{ id: string; stateDigest: string; created: boolean }> {
  assertTrustedActor(actor);
  assertId(input.clientBindingKey, 'INVALID_DYNASTY_BINDING_KEY');
  if (!['standard', 'challenge'].includes(input.mode)) throw new ApiError(400, 'INVALID_GAME_MODE', '遊戲模式無效');
  const rulesVersion = input.rulesVersion || DYNASTY_RANKING_RULES_VERSION;
  if (rulesVersion !== DYNASTY_RANKING_RULES_VERSION) throw new ApiError(400, 'UNSUPPORTED_RULES_VERSION', '排行規則版本不支援');
  const owner = await identityId(db, actor);
  const challengeConfig = normalizeChallengeConfig(input.mode, input.challengeConfig);
  const dynastyName=normalizeCustomName(input.dynastyName,4);
  const emperorName=normalizeCustomName(input.emperorName,16);
  if (!dynastyName || !emperorName) throw new ApiError(400, 'TRUSTED_NAMES_REQUIRED', '可信王朝必須提供合法年號與皇帝名');
  const core=createInitialDynastyCore({mode:input.mode,challengeConfig,eraName:dynastyName,playerName:emperorName});
  const state: TrustedCanonicalStateV3 = {
    schemaVersion: 3, rulesVersion, rulesEngineVersion:DYNASTY_RULES_ENGINE_VERSION,
    personRulesVersion:PERSON_RULES_ENGINE_VERSION, policyRulesVersion:POLICY_RULES_ENGINE_VERSION, mode: input.mode,
    challengeConfig,challengePoints:calculateChallengePoints(challengeConfig),core,annualCoreSettlements:0,
    annualPersonSettlements:0,personAnnualPreparedFor:null,
    verification:{fullyVerified:false,unsupportedDependencies:[...TRUSTED_UNSUPPORTED_DEPENDENCIES]},
    lastSequence: 0
  };
  const digest = await stateDigest(state);
  const existing = await db.prepare(`SELECT id, mode, rules_version AS rulesVersion,
    challenge_config_json AS challengeConfigJson, initial_state_digest AS stateDigest
    FROM trusted_dynasties WHERE owner_identity_id=? AND client_binding_key=?`)
    .bind(owner, input.clientBindingKey).first<any>();
  if (existing) {
    if (existing.mode !== input.mode || existing.rulesVersion !== rulesVersion || existing.challengeConfigJson !== stableJson(challengeConfig) ||
        existing.stateDigest !== digest) {
      throw new ApiError(409, 'DYNASTY_BINDING_CONFLICT', '此王朝綁定已使用不同規則建立');
    }
    return { id: existing.id, stateDigest: existing.stateDigest, created: false };
  }
  const id = `td_${hex(random(16))}`;
  try {
    await db.prepare(`INSERT INTO trusted_dynasties
      (id,owner_identity_id,client_binding_key,mode,rules_version,challenge_config_json,initial_state_json,initial_state_digest,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?, 'active',?,?)`).bind(id, owner, input.clientBindingKey, input.mode, rulesVersion,
        stableJson(challengeConfig), stableJson(state), digest, now, now).run();
    return { id, stateDigest: digest, created: true };
  } catch (error) {
    const replay = await db.prepare(`SELECT id,mode,rules_version AS rulesVersion,
      challenge_config_json AS challengeConfigJson,initial_state_digest AS stateDigest FROM trusted_dynasties
      WHERE owner_identity_id=? AND client_binding_key=?`).bind(owner, input.clientBindingKey).first<any>();
    if (replay) {
      if (replay.mode !== input.mode || replay.rulesVersion !== rulesVersion || replay.challengeConfigJson !== stableJson(challengeConfig) ||
          replay.stateDigest !== digest) {
        throw new ApiError(409, 'DYNASTY_BINDING_CONFLICT', '此王朝綁定已使用不同規則建立');
      }
      return { id: replay.id, stateDigest: replay.stateDigest, created: false };
    }
    throw mapDatabaseError(error);
  }
}

export async function beginTrustedAttempt(db: D1Database, actor: Actor, input: {
  dynastyId: string; idempotencyKey: string;
}, now = Date.now(), random: RandomSource = secureRandom): Promise<TrustedAttemptView & { replayed: boolean }> {
  assertId(input.dynastyId, 'INVALID_DYNASTY_ID');
  assertId(input.idempotencyKey, 'INVALID_IDEMPOTENCY_KEY');
  const dynasty = await db.prepare(`SELECT id,owner_identity_id AS ownerIdentityId,mode,rules_version AS rulesVersion,
    initial_state_json AS initialStateJson,initial_state_digest AS initialStateDigest,status
    FROM trusted_dynasties WHERE id=?`).bind(input.dynastyId).first<any>();
  if (!dynasty || dynasty.status !== 'active') throw new ApiError(404, 'TRUSTED_DYNASTY_NOT_FOUND', '找不到可用的可信王朝');
  await assertOwner(db, actor, dynasty.ownerIdentityId);
  const requestHash = await sha256Hex(stableJson({ dynastyId: input.dynastyId, rulesVersion: dynasty.rulesVersion }));
  const replay = await db.prepare(`SELECT request_hash AS requestHash, attempt_id AS attemptId
    FROM trusted_begin_requests WHERE actor_key=? AND idempotency_key=?`)
    .bind(actor.actorKey, input.idempotencyKey).first<any>();
  if (replay) {
    if (replay.requestHash !== requestHash) throw new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', '同一冪等鍵不可用於不同請求');
    return { ...attemptView(await readAttempt(db, replay.attemptId)), replayed: true };
  }
  await db.prepare(`UPDATE trusted_ranked_attempts SET status='expired',updated_at=?
    WHERE dynasty_id=? AND status='active' AND hard_expires_at<=?`).bind(now, input.dynastyId, now).run();
  const prior = await db.prepare(`SELECT id,status FROM trusted_ranked_attempts WHERE dynasty_id=? LIMIT 1`)
    .bind(input.dynastyId).first<{id:string;status:string}>();
  if (prior) throw new ApiError(409, prior.status==='active'?'TRUSTED_ATTEMPT_ALREADY_ACTIVE':'TRUSTED_ATTEMPT_HISTORY_LOCKED',
    prior.status==='active'?'此王朝已有進行中的可信挑戰':'此王朝已有可信歷程，不可重建 attempt 以重置亂數或進度');
  const attemptId = `ta_${hex(random(16))}`;
  const checkpointId = `tc_${hex(random(16))}`;
  const secret = hex(random(32));
  const commitment = await sha256Hex(`qing:trusted-rng:v1\0${attemptId}\0${secret}`);
  const activeUntil = now + ATTEMPT_RENEWAL_MS;
  const hardExpiresAt = now + ATTEMPT_MAX_LIFETIME_MS;
  try {
    await db.batch([
      db.prepare(`INSERT INTO trusted_ranked_attempts
        (id,dynasty_id,owner_identity_id,mode,rules_version,status,sequence,checkpoint_sequence,canonical_state_json,state_digest,
        rng_secret,rng_commitment,active_until,hard_expires_at,created_at,updated_at)
        VALUES (?,?,?,?,?,'active',0,0,?,?,?,?,?,?,?,?)`).bind(attemptId, dynasty.id, dynasty.ownerIdentityId,
          dynasty.mode, dynasty.rulesVersion, dynasty.initialStateJson, dynasty.initialStateDigest,
          secret, commitment, activeUntil, hardExpiresAt, now, now),
      db.prepare(`INSERT INTO trusted_checkpoints
        (id,attempt_id,dynasty_id,rules_version,sequence,state_json,state_digest,previous_checkpoint_id,created_at)
        VALUES (?,?,?,?,0,?,?,NULL,?)`).bind(checkpointId, attemptId, dynasty.id, dynasty.rulesVersion,
          dynasty.initialStateJson, dynasty.initialStateDigest, now),
      db.prepare(`INSERT INTO trusted_attempt_epochs
        (attempt_id,epoch,checkpoint_id,start_sequence,state_digest,rng_commitment,opened_at,hard_expires_at)
        VALUES (?,1,?,0,?,?,?,?)`).bind(attemptId, checkpointId, dynasty.initialStateDigest, commitment, now, hardExpiresAt),
      db.prepare(`INSERT INTO trusted_begin_requests VALUES (?,?,?,?,?)`)
        .bind(actor.actorKey, input.idempotencyKey, requestHash, attemptId, now),
      db.prepare(`INSERT INTO trusted_protocol_audit
        (id,attempt_id,dynasty_id,actor_key,action,reason_code,sequence,metadata_json,created_at)
        VALUES (?,?,?,?, 'begin','ACCEPTED',0,'{}',?)`).bind(`au_${hex(random(16))}`, attemptId, dynasty.id, actor.actorKey, now)
    ]);
    return { ...attemptView(await readAttempt(db, attemptId)), replayed: false };
  } catch (error) {
    const raced = await db.prepare(`SELECT request_hash AS requestHash,attempt_id AS attemptId
      FROM trusted_begin_requests WHERE actor_key=? AND idempotency_key=?`).bind(actor.actorKey, input.idempotencyKey).first<any>();
    if (raced?.requestHash === requestHash) return { ...attemptView(await readAttempt(db, raced.attemptId)), replayed: true };
    const other = await db.prepare(`SELECT id,status FROM trusted_ranked_attempts WHERE dynasty_id=?`).bind(input.dynastyId).first<any>();
    if (other) throw new ApiError(409, other.status==='active'?'TRUSTED_ATTEMPT_ALREADY_ACTIVE':'TRUSTED_ATTEMPT_HISTORY_LOCKED',
      other.status==='active'?'此王朝已有進行中的可信挑戰':'此王朝已有可信歷程，不可重建 attempt');
    throw mapDatabaseError(error);
  }
}

export async function resumeExpiredTrustedAttempt(db: D1Database, actor: Actor, input: {
  attemptId: string; idempotencyKey: string; checkpointId: string;
  expectedSequence: number; expectedStateDigest: string;
}, now = Date.now(), random: RandomSource = secureRandom): Promise<TrustedAttemptView & {
  checkpointId: string; replayed: boolean;
}> {
  assertId(input.attemptId, 'INVALID_ATTEMPT_ID');
  assertId(input.idempotencyKey, 'INVALID_IDEMPOTENCY_KEY');
  assertId(input.checkpointId, 'INVALID_CHECKPOINT_ID');
  if (!Number.isSafeInteger(input.expectedSequence) || input.expectedSequence < 0 ||
      !/^[a-f0-9]{64}$/.test(input.expectedStateDigest)) {
    throw new ApiError(400, 'INVALID_RESUME_HIGH_WATER', '續接的 sequence 或狀態 commitment 格式無效');
  }
  const requestJson = stableJson({ attemptId: input.attemptId, checkpointId: input.checkpointId,
    expectedSequence: input.expectedSequence, expectedStateDigest: input.expectedStateDigest });
  const requestHash = await sha256Hex(requestJson);
  const replay = await db.prepare(`SELECT request_hash AS requestHash,response_json AS responseJson
    FROM trusted_resume_requests WHERE actor_key=? AND idempotency_key=?`)
    .bind(actor.actorKey, input.idempotencyKey).first<any>();
  if (replay) {
    if (replay.requestHash !== requestHash) throw new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', '同一冪等鍵不可用於不同續接請求');
    return { ...JSON.parse(replay.responseJson), replayed: true };
  }
  const attempt = await readAttempt(db, input.attemptId);
  await assertOwner(db, actor, attempt.ownerIdentityId);
  if (attempt.status === 'completed' || attempt.status === 'rejected') {
    throw new ApiError(409, 'TRUSTED_ATTEMPT_TERMINAL', '已完成或拒絕的可信挑戰不可重新開啟');
  }
  if (attempt.hardExpiresAt > now) throw new ApiError(409, 'TRUSTED_ATTEMPT_NOT_HARD_EXPIRED', '可信挑戰尚未到達 hard expiry');
  if (attempt.leaseToken && attempt.leaseExpiresAt > now) throw new ApiError(409, 'TRUSTED_ATTEMPT_BUSY', '其他裝置仍持有有效更新 lease');
  if (attempt.sequence !== input.expectedSequence || attempt.stateDigest !== input.expectedStateDigest) {
    throw new ApiError(409, 'TRUSTED_STATE_CONFLICT', '續接必須使用 server 最新可信 high-water');
  }
  const latest = await db.prepare(`SELECT id,sequence,rules_version AS rulesVersion,state_digest AS stateDigest
    FROM trusted_checkpoints WHERE attempt_id=? ORDER BY sequence DESC LIMIT 1`)
    .bind(attempt.id).first<any>();
  if (!latest || latest.rulesVersion !== attempt.rulesVersion || Number(latest.sequence) !== attempt.checkpointSequence ||
      latest.id !== input.checkpointId || (Number(latest.sequence) === attempt.sequence && latest.stateDigest !== attempt.stateDigest)) {
    throw new ApiError(409, latest?.id !== input.checkpointId ? 'TRUSTED_CHECKPOINT_ROLLBACK_BLOCKED' :
      'TRUSTED_CHECKPOINT_VERSION_CONFLICT', '續接 checkpoint 不是最新可信 checkpoint');
  }
  const nextEpoch = attempt.resumeEpoch + 1;
  const activeUntil = now + ATTEMPT_RENEWAL_MS;
  const hardExpiresAt = now + ATTEMPT_MAX_LIFETIME_MS;
  const checkpointId = attempt.checkpointSequence === attempt.sequence ? latest.id : `tc_${hex(random(16))}`;
  const nextView: TrustedAttemptView = { ...attemptView(attempt), status: 'active', activeUntil, hardExpiresAt,
    resumeEpoch: nextEpoch };
  const response = { ...nextView, checkpointId, replayed: false };
  const statements: D1PreparedStatement[] = [
    db.prepare(`INSERT INTO trusted_resume_guards(attempt_id,version,created_at)
      SELECT id,version,? FROM trusted_ranked_attempts
      WHERE id=? AND version=? AND status IN ('active','expired') AND hard_expires_at<=?
        AND (lease_token IS NULL OR lease_expires_at<=?)`).bind(now, attempt.id, attempt.version, now, now),
    db.prepare(`INSERT INTO trusted_resume_assertions(attempt_id,version) VALUES (?,?)`).bind(attempt.id, attempt.version)
  ];
  if (checkpointId !== latest.id) statements.push(db.prepare(`INSERT INTO trusted_checkpoints
    (id,attempt_id,dynasty_id,rules_version,sequence,state_json,state_digest,previous_checkpoint_id,created_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).bind(checkpointId, attempt.id, attempt.dynastyId, attempt.rulesVersion,
      attempt.sequence, attempt.canonicalStateJson, attempt.stateDigest, latest.id, now));
  statements.push(
    db.prepare(`UPDATE trusted_attempt_epochs SET closed_at=?,close_reason='hard-expiry-resume'
      WHERE attempt_id=? AND epoch=? AND closed_at IS NULL`).bind(now, attempt.id, attempt.resumeEpoch),
    db.prepare(`DELETE FROM trusted_resume_assertions WHERE attempt_id=? AND version=?`).bind(attempt.id, attempt.version),
    db.prepare(`DELETE FROM trusted_resume_guards WHERE attempt_id=? AND version=?`).bind(attempt.id, attempt.version)
  );
  const updateIndex = statements.length;
  statements.push(
    db.prepare(`UPDATE trusted_ranked_attempts SET status='active',checkpoint_sequence=?,active_until=?,hard_expires_at=?,
      lease_token=NULL,lease_expires_at=0,resume_epoch=?,version=version+1,updated_at=?
      WHERE id=? AND version=? AND status IN ('active','expired') AND hard_expires_at<=?
        AND (lease_token IS NULL OR lease_expires_at<=?)`).bind(attempt.sequence, activeUntil, hardExpiresAt,
        nextEpoch, now, attempt.id, attempt.version, now, now),
    db.prepare(`INSERT INTO trusted_attempt_epochs
      (attempt_id,epoch,checkpoint_id,start_sequence,state_digest,rng_commitment,opened_at,hard_expires_at)
      VALUES (?,?,?,?,?,?,?,?)`).bind(attempt.id, nextEpoch, checkpointId, attempt.sequence, attempt.stateDigest,
        attempt.rngCommitment, now, hardExpiresAt),
    db.prepare(`INSERT INTO trusted_resume_requests
      (actor_key,idempotency_key,request_hash,attempt_id,epoch,response_json,created_at)
      VALUES (?,?,?,?,?,?,?)`).bind(actor.actorKey, input.idempotencyKey, requestHash, attempt.id, nextEpoch,
        JSON.stringify(response), now),
    db.prepare(`INSERT INTO trusted_protocol_audit
      (id,attempt_id,dynasty_id,actor_key,action,reason_code,sequence,metadata_json,created_at)
      VALUES (?,?,?,?, 'resume_epoch','ACCEPTED',?,?,?)`).bind(`au_${hex(random(16))}`, attempt.id,
        attempt.dynastyId, actor.actorKey, attempt.sequence, JSON.stringify({ fromEpoch: attempt.resumeEpoch, toEpoch: nextEpoch }), now)
  );
  try {
    const results = await db.batch(statements);
    if (Number(results[updateIndex].meta.changes || 0) !== 1) {
      throw new ApiError(409, 'TRUSTED_ATTEMPT_CONCURRENT_UPDATE', '可信續接發生並行更新');
    }
    return response;
  } catch (error) {
    const raced = await db.prepare(`SELECT request_hash AS requestHash,response_json AS responseJson
      FROM trusted_resume_requests WHERE actor_key=? AND idempotency_key=?`)
      .bind(actor.actorKey, input.idempotencyKey).first<any>();
    if (raced?.requestHash === requestHash) return { ...JSON.parse(raced.responseJson), replayed: true };
    if (raced) throw new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', '同一冪等鍵不可用於不同續接請求');
    const current = await readAttempt(db, attempt.id);
    if (current.version !== attempt.version || current.resumeEpoch !== attempt.resumeEpoch) {
      throw new ApiError(409, 'TRUSTED_ATTEMPT_CONCURRENT_UPDATE', '其他裝置已先完成可信續接');
    }
    if (error instanceof ApiError) throw error;
    throw mapDatabaseError(error);
  }
}

function exactObject(input: unknown, keys: string[]): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ApiError(400, 'INVALID_EVENT_INPUT', '事件輸入必須是物件');
  const record = input as Record<string, unknown>;
  if (Object.keys(record).sort().join(',') !== [...keys].sort().join(',')) throw new ApiError(400, 'INVALID_EVENT_INPUT', '事件輸入欄位不符合白名單');
  return record;
}

function integer(value: unknown, minimum: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || Number(value) < minimum || Number(value) > maximum) {
    throw new ApiError(400, 'INVALID_EVENT_INPUT', '事件輸入整數超出允許範圍');
  }
  return Number(value);
}

function copyState(state: TrustedCanonicalStateV3): TrustedCanonicalStateV3 {
  return JSON.parse(JSON.stringify(state)) as TrustedCanonicalStateV3;
}

export const TRUSTED_PERSON_RNG_CATALOG=Object.freeze({
  ANNUAL_PERSON_SETTLEMENT:Object.freeze(['minister-loyalty:<server-minister-id>','consort-illness:<server-consort-id>']),
  CHILD_EDUCATION:Object.freeze(['child-education:<server-child-id>']),
  MINISTER_MANUAL_STUDY:Object.freeze(['minister-study:<server-minister-id>:0..6']),
  ROYAL_BIRTH:Object.freeze(['birth-gender','birth-aptitude','birth-civil','birth-military','birth-talent'])
});

function eventRngOperations(state:TrustedCanonicalStateV3,event:TrustedEventInput):string[]{
  if(event.type==='ANNUAL_PERSON_SETTLEMENT')return [
    ...(state.core.ministers||[]).map((item:any)=>`minister-loyalty:${String(item.id)}`).sort(),
    ...(state.core.consorts||[]).map((item:any)=>`consort-illness:${String(item.id)}`).sort()
  ];
  if(event.type==='CHILD_EDUCATION'){
    const input=event.input as Record<string,unknown>;
    return [`child-education:${String(input?.childId??'')}`];
  }
  if(event.type==='MINISTER_MANUAL_STUDY'){
    const input=event.input as Record<string,unknown>;
    return Array.from({length:7},(_,index)=>`minister-study:${String(input?.ministerId??'')}:${index}`);
  }
  return event.type==='ROYAL_BIRTH'?[...TRUSTED_PERSON_RNG_CATALOG.ROYAL_BIRTH]:[];
}

function rngValue(samples:Record<string,number>,operation:string):number{
  const value=samples[operation];
  if(!Number.isFinite(value)||value<0||value>=1)throw new ApiError(503,'TRUSTED_RNG_UNAVAILABLE','可信亂數操作缺少伺服器樣本');
  return value;
}

function clearMinisterAppointments(core:Record<string,any>,ids:Set<string>):Record<string,any>{
  return {...core,
    centralOfficials:Object.fromEntries(Object.entries(core.centralOfficials||{}).map(([key,id])=>[key,ids.has(String(id))?null:id])),
    provinces:(core.provinces||[]).map((province:any)=>({...province,
      officials:(province.officials||[null,null]).map((id:any)=>ids.has(String(id))?null:id)}))};
}

export function reduceTrustedGameEvent(state: TrustedCanonicalStateV3, event: TrustedEventInput,
  rngSamples:Record<string,number>={}): TrustedCanonicalStateV3 {
  const next = copyState(state);
  switch (event.type) {
    case 'ANNUAL_PERSON_SETTLEMENT': {
      const input=exactObject(event.input,['expectedDynastyYear']);
      const expected=integer(input.expectedDynastyYear,2,1_000_000),current=Number(next.core.dynastyYear)||1;
      if(next.personAnnualPreparedFor!==null||next.annualPersonSettlements!==0||current!==1||expected!==2){
        throw new ApiError(409,'PERSON_DEPENDENCIES_UNVERIFIED','目前只驗證來源固定的初始年度人物生命週期');
      }
      const skill=annualConsortSkillSnapshot(next.core);
      const aged=(next.core.ministers||[]).map((item:any)=>settleMinisterYear(item,next.core,
        rngValue(rngSamples,`minister-loyalty:${String(item.id)}`)<.5?1:0,Number(skill.ministerLoyalty)||0));
      const retired:any[]=aged.filter((item:any)=>isMinisterRetiring(item));
      const retiredIds:Set<string>=new Set(retired.map((item:any)=>String(item.id)));
      const active=aged.filter((item:any)=>!retiredIds.has(String(item.id)));
      const consortResults=(next.core.consorts||[]).map((item:any)=>ageConsortForNewYear(item,
        rngValue(rngSamples,`consort-illness:${String(item.id)}`)));
      const agedChildren=(next.core.childrenList||[]).map(ageRoyalChild);
      const personPeaks=updatePersonHistoryPeaks({...next.core,ministers:aged,childrenList:agedChildren});
      const emperorGrowth=specialEmperorAnnualGrowth(next.core,Number(next.core.civil)||0,Number(next.core.military)||0,false);
      next.core=clearMinisterAppointments({...next.core,ministers:active,
        retiredMinisters:[...(next.core.retiredMinisters||[]),...retired],
        childrenList:agedChildren,statsHistory:personPeaks,
        consorts:consortResults.map((item:{consort:Record<string,any>;ill:boolean})=>item.consort),
        pendingConsortIllnessIds:consortResults
          .map((item:{consort:Record<string,any>;ill:boolean},index:number)=>item.ill?String(next.core.consorts[index].id):null)
          .filter(Boolean),
        annualConsortSkillSnapshot:skill,civil:emperorGrowth.civil,military:emperorGrowth.military,
        specialCivilFraction:emperorGrowth.specialCivilFraction,specialMilitaryFraction:emperorGrowth.specialMilitaryFraction},retiredIds);
      next.annualPersonSettlements=1; next.personAnnualPreparedFor=expected;
      break;
    }
    case 'ANNUAL_CORE_SETTLEMENT': {
      const input=exactObject(event.input,['expectedDynastyYear']);
      const expectedDynastyYear=integer(input.expectedDynastyYear,2,1_000_000);
      // The first-year reducer has no policy-aware annual replay yet. Keep it fail closed.
      if (Object.values(next.core.nationalPolicies?.active||{}).some(value=>value!=='none') ||
          Object.keys(next.core.nationalPolicies?.pending||{}).length) {
        throw new ApiError(409,'ANNUAL_DEPENDENCIES_UNVERIFIED','國策年度效果尚未完成可信驗證');
      }
      if (next.annualCoreSettlements !== 0 || Number(next.core.dynastyYear)!==1 || expectedDynastyYear!==2) {
        throw new ApiError(409,'ANNUAL_DEPENDENCIES_UNVERIFIED','目前只驗證來源固定的初始王朝第一年核心結算');
      }
      const calculated=calculateInitialAnnualCore(next.core);
      next.core={...next.core,year:2,dynastyYear:2,age:Number(next.core.age)+1,
        treasury:calculated.resources.treasury,population:calculated.resources.population,
        stability:calculated.resources.stability,health:calculated.resources.health,
        statsHistory:{...next.core.statsHistory,maxTreasury:Math.max(Number(next.core.statsHistory?.maxTreasury)||0,
          calculated.resources.treasury)}};
      next.annualCoreSettlements=1;
      if(next.personAnnualPreparedFor===2)next.personAnnualPreparedFor=null;
      break;
    }
    case 'MINISTER_APPOINTMENT': {
      const input=exactObject(event.input,['ministerId','post','provinceId']);
      const minister=(next.core.ministers||[]).find((item:any)=>String(item.id)===String(input.ministerId));
      if(!minister)throw new ApiError(400,'INVALID_MINISTER_ID','官員 ID 不存在於可信狀態');
      const appointmentCost=calculateAppointmentEnergyCost(next.core,challengeValueFor(next.mode,next.challengeConfig,'energyCost'));
      if(Number(next.core.energy)<appointmentCost)throw new ApiError(409,'INSUFFICIENT_TRUSTED_RESOURCES','任命所需體力不足');
      const occupied=new Set([...Object.values(next.core.centralOfficials||{}),
        ...(next.core.provinces||[]).flatMap((item:any)=>item.officials||[])].filter(value=>value!=null).map(String));
      if(occupied.has(String(minister.id)))throw new ApiError(409,'MINISTER_ALREADY_APPOINTED','官員已有正式職務');
      const post=String(input.post);
      if(['primeMinister','revenueMinister','warMinister'].includes(post)){
        if(input.provinceId!==null||next.core.centralOfficials?.[post]!=null)throw new ApiError(409,'APPOINTMENT_CONFLICT','中央官職不可任命');
        next.core.centralOfficials={...next.core.centralOfficials,[post]:minister.id};
      }else if(['governor','deputy'].includes(post)){
        const province=(next.core.provinces||[]).find((item:any)=>String(item.id)===String(input.provinceId));
        const slot=post==='governor'?0:1;
        if(!province||province.officials?.[slot]!=null)throw new ApiError(409,'APPOINTMENT_CONFLICT','地方官職不可任命');
        next.core.provinces=next.core.provinces.map((item:any)=>String(item.id)===String(province.id)
          ?{...item,officials:[...(item.officials||[null,null])].map((id:any,index:number)=>index===slot?minister.id:id)}:item);
      }else throw new ApiError(400,'UNSUPPORTED_APPOINTMENT','官職不在可信白名單');
      next.core.energy=Number(next.core.energy)-appointmentCost;
      break;
    }
    case 'CHILD_EDUCATION': {
      const input=exactObject(event.input,['childId']);
      const index=(next.core.childrenList||[]).findIndex((item:any)=>String(item.id)===String(input.childId));
      const child=next.core.childrenList?.[index];
      if(!child||child.alive===false||child.expelled||Number(child.age)>=16)throw new ApiError(400,'INVALID_ROYAL_CHILD','皇嗣不存在或不具受教資格');
      const operation=`child-education:${String(child.id)}`;
      const count=Number(child.manualTrainingYear)===Number(next.core.dynastyYear)?Number(child.manualTrainingCount)||0:0;
      const quote=calculateRoyalTrainingQuote(next.core,child,count+1,challengeValueFor(next.mode,next.challengeConfig,'energyCost'));
      if(Number(next.core.treasury)<quote.silver||Number(next.core.energy)<quote.energy){
        throw new ApiError(409,'INSUFFICIENT_TRUSTED_RESOURCES','皇嗣培養所需銀兩或體力不足');
      }
      const baseGrowth=rollChildEducation(child,()=>rngValue(rngSamples,operation));
      const growth=calculateRoyalTrainingGrowth(next.core,child,baseGrowth);
      const updated={...child,civil:Number(child.civil||0)+Number(growth.civil),
        military:Number(child.military||0)+Number(growth.military),manualTrainingYear:next.core.dynastyYear,
        manualTrainingCount:count+1};
      next.core.treasury=Number(next.core.treasury)-quote.silver;
      next.core.energy=Number(next.core.energy)-quote.energy;
      next.core.childrenList=next.core.childrenList.map((item:any,i:number)=>i===index?updated:item);
      next.core.royalFamily=(next.core.royalFamily||[]).map((item:any)=>String(item.id)===String(child.royalId)
        ?{...item,civil:updated.civil,military:updated.military}:item);
      next.core.statsHistory=updatePersonHistoryPeaks(next.core);
      break;
    }
    case 'ROYAL_BIRTH': {
      const input=exactObject(event.input,['motherId']);
      const mother=(next.core.consorts||[]).find((item:any)=>String(item.id)===String(input.motherId));
      if(!mother?.pregnancy||Number(mother.pregnancy.dueDynastyYear)>Number(next.core.dynastyYear)){
        throw new ApiError(409,'PREGNANCY_NOT_DUE','沒有可由伺服器結算的到期孕期');
      }
      const randoms=TRUSTED_PERSON_RNG_CATALOG.ROYAL_BIRTH.map(operation=>rngValue(rngSamples,operation));
      const child=createRoyalBabyCore(next.core,mother,{randoms,childId:`trusted-child-${event.sequence}`,
        royalId:`trusted-royal-${event.sequence}`,name:'待賜名',fatherGeneration:1});
      next.core.childrenList=[...(next.core.childrenList||[]),child];
      next.core.royalFamily=[...(next.core.royalFamily||[]),{...child,id:child.royalId,childId:child.id}];
      next.core.consorts=next.core.consorts.map((item:any)=>String(item.id)===String(mother.id)?{...item,pregnancy:null,nextBirthAptitude:0}:item);
      next.core.statsHistory=updatePersonHistoryPeaks(next.core);
      break;
    }
    case 'IMPERIAL_SUCCESSION': {
      const input=exactObject(event.input,['heirId','voluntary','eraName']);
      if(typeof input.voluntary!=='boolean')throw new ApiError(400,'INVALID_EVENT_INPUT','禪讓欄位必須是布林值');
      const heir=validHeirs(next.core).find((item:any)=>String(item.royalId||item.id)===String(input.heirId));
      if(!heir)throw new ApiError(409,'INVALID_SUCCESSOR','指定皇嗣不具可信繼位資格');
      const eraName=normalizeCustomName(input.eraName,4);
      if(!eraName)throw new ApiError(400,'INVALID_ERA_NAME','新年號無效');
      const loyaltyLoss=calculateSuccessionLoyaltyLossForState(next.core,heir),currentReign=Math.max(1,Number(next.core.year)||1);
      const successionHealth=calculateSuccessionHealth(heir);
      next.core.emperorHistory=[...(next.core.emperorHistory||[]),{emperorId:next.core.currentEmperorId||'trusted-emperor-1',
        name:next.core.playerName,eraName:next.core.eraName,reignYears:currentReign,ageAtEnd:next.core.age,
        endType:input.voluntary?'禪讓':'駕崩',successorId:heir.royalId||heir.id,successorName:heir.name}];
      next.core={...next.core,currentEmperorId:heir.royalId||heir.id,playerName:heir.name,eraName,year:1,
        accessionAge:Number(heir.age),age:Number(heir.age),health:successionHealth,energy:calculateMaxEnergy(successionHealth),
        civil:Number(heir.civil),military:Number(heir.military),consorts:[],childrenList:[],
        ministers:(next.core.ministers||[]).map((item:any)=>({...item,loyalty:Math.max(0,Math.round(Number(item.loyalty)||0)-loyaltyLoss)}))};
      next.core.statsHistory=updatePersonHistoryPeaks(next.core);
      break;
    }
    case 'NATIONAL_POLICY_SET': {
      const input=exactObject(event.input,['category','choice']);
      const category=String(input.category),choice=String(input.choice);
      if(!isNationalPolicyChoice(category,choice))throw new ApiError(400,'INVALID_NATIONAL_POLICY','國策類別或選項無效');
      const changed=setNationalPolicy(next.core,category,choice);
      if(changed===next.core)throw new ApiError(409,'NATIONAL_POLICY_ALREADY_CHANGED','本年此類國策已完成選擇');
      next.core=changed;
      break;
    }
    case 'MINISTER_MANUAL_STUDY': {
      const input=exactObject(event.input,['ministerId']);
      const index=(next.core.ministers||[]).findIndex((item:any)=>String(item.id)===String(input.ministerId));
      const minister=next.core.ministers?.[index];
      if(!minister||Number(minister.age)<16)throw new ApiError(400,'INVALID_MINISTER_ID','官員不存在或不具進修資格');
      const prior=Number(minister.manualTrainingYear)===Number(next.core.dynastyYear)?Number(minister.manualTrainingCount)||0:0;
      const silver=manualAcademyCost(minister,true,prior+1,state.core);
      const energy=Math.ceil(5*(1+Math.max(0,challengeValueFor(next.mode,next.challengeConfig,'energyCost'))/100));
      if(Number(next.core.treasury)<silver||Number(next.core.energy)<energy){
        throw new ApiError(409,'INSUFFICIENT_TRUSTED_RESOURCES','官員進修所需銀兩或體力不足');
      }
      const randoms=Array.from({length:7},(_,draw)=>rngValue(rngSamples,`minister-study:${String(minister.id)}:${draw}`));
      const gain=rollMinisterStudyGain(minister,next.core,randoms);
      const updated={...minister,civil:Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,Number(minister.civil)||0)+gain),
        military:Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,Number(minister.military)||0)+gain),
        manualTrainingYear:next.core.dynastyYear,manualTrainingCount:prior+1};
      next.core={...next.core,treasury:Number(next.core.treasury)-silver,energy:Number(next.core.energy)-energy,
        ministers:next.core.ministers.map((item:any,i:number)=>i===index?updated:item)};
      next.core.statsHistory=updatePersonHistoryPeaks(next.core);
      break;
    }
    default:
      throw new ApiError(400, 'UNSUPPORTED_TRUSTED_EVENT', '此遊戲事件尚未實作伺服器驗證');
  }
  next.lastSequence = event.sequence;
  return next;
}

async function releaseLease(db: D1Database, attemptId: string, leaseToken: string): Promise<void> {
  await db.prepare(`UPDATE trusted_ranked_attempts SET lease_token=NULL,lease_expires_at=0
    WHERE id=? AND lease_token=?`).bind(attemptId, leaseToken).run();
}

export async function submitTrustedEventBatch(db: D1Database, actor: Actor, input: {
  attemptId: string; idempotencyKey: string; expectedStateDigest: string;
  events: TrustedEventInput[]; createCheckpoint?: boolean;
}, now = Date.now(), random: RandomSource = secureRandom): Promise<{
  attempt: TrustedAttemptView; replayed: boolean; checkpointId?: string;
  rng: Array<{ eventId: string; reference: string; sample: number }>;
}> {
  assertId(input.attemptId, 'INVALID_ATTEMPT_ID');
  assertId(input.idempotencyKey, 'INVALID_IDEMPOTENCY_KEY');
  if (!Array.isArray(input.events) || input.events.length < 1 || input.events.length > MAX_TRUSTED_BATCH_EVENTS) {
    throw new ApiError(400, 'INVALID_EVENT_BATCH_SIZE', `事件批次必須介於 1 與 ${MAX_TRUSTED_BATCH_EVENTS} 筆`);
  }
  const requestJson = stableJson({ expectedStateDigest: input.expectedStateDigest, events: input.events, createCheckpoint: Boolean(input.createCheckpoint) });
  if (utf8(requestJson).byteLength > MAX_TRUSTED_BATCH_BYTES) throw new ApiError(413, 'TRUSTED_EVENT_BATCH_TOO_LARGE', '可信事件批次超過 48 KiB');
  const requestHash = await sha256Hex(requestJson);
  let attempt = await readAttempt(db, input.attemptId);
  await assertOwner(db, actor, attempt.ownerIdentityId);
  const replay = await db.prepare(`SELECT request_hash AS requestHash,response_json AS responseJson
    FROM trusted_event_batches WHERE attempt_id=? AND idempotency_key=?`).bind(input.attemptId, input.idempotencyKey).first<any>();
  if (replay) {
    if (replay.requestHash !== requestHash) throw new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', '同一冪等鍵不可用於不同事件批次');
    return { ...JSON.parse(replay.responseJson), replayed: true };
  }
  if (attempt.status !== 'active') throw new ApiError(409, 'TRUSTED_ATTEMPT_NOT_ACTIVE', '可信挑戰目前不可提交事件');
  if (attempt.hardExpiresAt <= now) {
    await db.prepare(`UPDATE trusted_ranked_attempts SET status='expired',updated_at=? WHERE id=? AND status='active'`).bind(now, attempt.id).run();
    throw new ApiError(409, 'TRUSTED_ATTEMPT_EXPIRED', '可信挑戰已超過最長期限');
  }
  if (attempt.activeUntil <= now) throw new ApiError(409, 'TRUSTED_ATTEMPT_RENEWAL_REQUIRED', '可信挑戰必須先安全續期');
  if (attempt.stateDigest !== input.expectedStateDigest) throw new ApiError(409, 'TRUSTED_STATE_CONFLICT', '客戶端狀態不是最新可信狀態');
  const leaseToken = `lease_${hex(random(16))}`;
  const lease = await db.prepare(`UPDATE trusted_ranked_attempts SET lease_token=?,lease_expires_at=?,version=version+1
    WHERE id=? AND version=? AND status='active' AND (lease_token IS NULL OR lease_expires_at<=?)`)
    .bind(leaseToken, now + LEASE_MS, attempt.id, attempt.version, now).run();
  if (Number(lease.meta.changes || 0) !== 1) throw new ApiError(409, 'TRUSTED_ATTEMPT_BUSY', '其他裝置正在更新此王朝');
  attempt = { ...attempt, version: attempt.version + 1, leaseToken, leaseExpiresAt: now + LEASE_MS };
  try {
    let state = parseState(attempt.canonicalStateJson);
    let digest = attempt.stateDigest;
    const eventRows: Array<{ event: TrustedEventInput; inputJson: string; inputHash: string; before: string; after: string;
      rngReference: string|null; rngSample: number|null }> = [];
    for (let index = 0; index < input.events.length; index += 1) {
      const event = input.events[index];
      assertId(event.eventId, 'INVALID_EVENT_ID');
      assertId(event.idempotencyKey, 'INVALID_IDEMPOTENCY_KEY');
      const expectedSequence = attempt.sequence + index + 1;
      if (!Number.isSafeInteger(event.sequence) || event.sequence !== expectedSequence) {
        throw new ApiError(409, 'TRUSTED_SEQUENCE_CONFLICT', '事件 sequence 跳號、倒退或重複');
      }
      if (event.rulesVersion !== attempt.rulesVersion) throw new ApiError(409, 'TRUSTED_RULES_VERSION_CONFLICT', '事件規則版本不一致');
      if (event.expectedBeforeDigest && event.expectedBeforeDigest !== digest) throw new ApiError(409, 'TRUSTED_STATE_CONFLICT', '事件前狀態 commitment 不一致');
      const duplicate = await db.prepare(`SELECT 1 FROM trusted_events WHERE attempt_id=? AND (event_id=? OR idempotency_key=?)`)
        .bind(attempt.id, event.eventId, event.idempotencyKey).first();
      if (duplicate) throw new ApiError(409, 'TRUSTED_EVENT_ALREADY_APPLIED', '事件已經套用');
      const inputJson = stableJson(event.input);
      const inputHash = await sha256Hex(inputJson);
      const operations=eventRngOperations(state,event);
      const usesRng=operations.length>0;
      const rngReference = usesRng?await deriveTrustedRngReference(attempt.rngSecret,attempt.id,event.sequence,event.type):null;
      const rngSample = rngReference?Number.parseInt(rngReference.slice(0,8),16):null;
      const rngSamples=Object.fromEntries(await Promise.all(operations.map(async operation=>{
        const reference=await deriveTrustedRngOperation(attempt.rngSecret,attempt.id,event.sequence,event.type,operation);
        return [operation,Number.parseInt(reference.slice(0,13),16)/0x10000000000000];
      })));
      const before = digest;
      state = reduceTrustedGameEvent(state, event, rngSamples);
      digest = await stateDigest(state);
      if (event.expectedAfterDigest && event.expectedAfterDigest !== digest) {
        throw new ApiError(409, 'CLIENT_STATE_DIGEST_REJECTED', '客戶端提交的後狀態未通過伺服器 reducer');
      }
      eventRows.push({ event, inputJson, inputHash, before, after: digest, rngReference, rngSample });
    }
    const endSequence = attempt.sequence + input.events.length;
    const makeCheckpoint = Boolean(input.createCheckpoint) || endSequence - attempt.checkpointSequence >= MAX_TRUSTED_BATCH_EVENTS;
    const previous = makeCheckpoint ? await db.prepare(`SELECT id FROM trusted_checkpoints WHERE attempt_id=?
      ORDER BY sequence DESC LIMIT 1`).bind(attempt.id).first<{ id: string }>() : null;
    const checkpointId = makeCheckpoint ? `tc_${hex(random(16))}` : undefined;
    const activeUntil = Math.min(now + ATTEMPT_RENEWAL_MS, attempt.hardExpiresAt);
    const nextAttempt: TrustedAttemptView = { ...attemptView(attempt), sequence: endSequence,
      stateDigest: digest, activeUntil };
    const response = { attempt: nextAttempt, replayed: false, ...(checkpointId ? { checkpointId } : {}),
      rng: eventRows.filter(row=>row.rngReference!==null).map(row => ({ eventId: row.event.eventId,
        reference: row.rngReference as string, sample: row.rngSample as number })) };
    const statements: D1PreparedStatement[] = [
      db.prepare(`INSERT INTO trusted_commit_guards(attempt_id,lease_token,version,created_at)
        SELECT id,lease_token,version,? FROM trusted_ranked_attempts
        WHERE id=? AND version=? AND lease_token=? AND status='active'`).bind(now,attempt.id,attempt.version,leaseToken),
      db.prepare(`INSERT INTO trusted_commit_assertions(attempt_id,lease_token,version) VALUES (?,?,?)`)
        .bind(attempt.id,leaseToken,attempt.version)
    ];
    statements.push(...eventRows.map(row => db.prepare(`INSERT INTO trusted_events
      (attempt_id,event_id,sequence,rules_version,event_type,idempotency_key,input_json,input_hash,rng_reference,rng_sample,
      before_digest,after_digest,created_at,prunable_after) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)`)
      .bind(attempt.id, row.event.eventId, row.event.sequence, row.event.rulesVersion, row.event.type,
        row.event.idempotencyKey, row.inputJson, row.inputHash, row.rngReference, row.rngSample,
        row.before, row.after, now)));
    statements.push(db.prepare(`INSERT INTO trusted_event_batches
      (attempt_id,idempotency_key,request_hash,start_sequence,end_sequence,event_count,response_json,created_at)
      VALUES (?,?,?,?,?,?,?,?)`).bind(attempt.id, input.idempotencyKey, requestHash, attempt.sequence + 1,
        endSequence, input.events.length, JSON.stringify(response), now));
    if (checkpointId) statements.push(db.prepare(`INSERT INTO trusted_checkpoints
      (id,attempt_id,dynasty_id,rules_version,sequence,state_json,state_digest,previous_checkpoint_id,created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).bind(checkpointId, attempt.id, attempt.dynastyId, attempt.rulesVersion,
        endSequence, stableJson(state), digest, previous?.id || null, now));
    statements.push(db.prepare(`DELETE FROM trusted_commit_assertions WHERE attempt_id=? AND lease_token=? AND version=?`)
      .bind(attempt.id,leaseToken,attempt.version));
    statements.push(db.prepare(`DELETE FROM trusted_commit_guards WHERE attempt_id=? AND lease_token=? AND version=?`)
      .bind(attempt.id,leaseToken,attempt.version));
    const updateIndex=statements.length;
    statements.push(db.prepare(`UPDATE trusted_ranked_attempts SET sequence=?,checkpoint_sequence=?,canonical_state_json=?,
      state_digest=?,active_until=?,lease_token=NULL,lease_expires_at=0,version=version+1,updated_at=?
      WHERE id=? AND version=? AND lease_token=? AND status='active'`).bind(endSequence,
        checkpointId ? endSequence : attempt.checkpointSequence, stableJson(state), digest, activeUntil, now,
        attempt.id, attempt.version, leaseToken));
    statements.push(db.prepare(`INSERT INTO trusted_protocol_audit
      (id,attempt_id,dynasty_id,actor_key,action,reason_code,sequence,metadata_json,created_at)
      VALUES (?,?,?,?, 'event_batch','ACCEPTED',?,?,?)`).bind(`au_${hex(random(16))}`, attempt.id,
        attempt.dynastyId, actor.actorKey, endSequence, JSON.stringify({ eventCount: input.events.length }), now));
    const results = await db.batch(statements);
    const updateResult = results[updateIndex];
    if (Number(updateResult.meta.changes || 0) !== 1) throw new ApiError(409, 'TRUSTED_ATTEMPT_CONCURRENT_UPDATE', '可信狀態發生並行更新');
    return response;
  } catch (error) {
    try { await releaseLease(db, attempt.id, leaseToken); } catch { /* recovery uses lease expiry */ }
    if (error instanceof ApiError) throw error;
    throw mapDatabaseError(error);
  }
}

export async function resumeTrustedAttempt(db: D1Database, actor: Actor, attemptId: string,
  checkpointId?: string, now = Date.now()): Promise<TrustedAttemptView & { state: TrustedCanonicalStateV3; checkpointId: string }> {
  const attempt = await readAttempt(db, attemptId);
  await assertOwner(db, actor, attempt.ownerIdentityId);
  if (attempt.status !== 'active') throw new ApiError(409, 'TRUSTED_ATTEMPT_NOT_ACTIVE', '可信挑戰目前不可恢復');
  if (attempt.hardExpiresAt <= now) throw new ApiError(409, 'TRUSTED_ATTEMPT_EXPIRED', '可信挑戰已超過最長期限');
  const latest = await db.prepare(`SELECT id,sequence,rules_version AS rulesVersion,state_digest AS stateDigest FROM trusted_checkpoints
    WHERE attempt_id=? ORDER BY sequence DESC LIMIT 1`).bind(attempt.id).first<any>();
  if (!latest) throw new ApiError(503, 'TRUSTED_CHECKPOINT_UNAVAILABLE', '可信 checkpoint 無法取得');
  if (latest.rulesVersion!==attempt.rulesVersion || Number(latest.sequence)!==attempt.checkpointSequence ||
      (Number(latest.sequence)===attempt.sequence&&latest.stateDigest!==attempt.stateDigest)) {
    throw new ApiError(409,'TRUSTED_CHECKPOINT_VERSION_CONFLICT','checkpoint 與目前 attempt 的規則或狀態不一致');
  }
  if (checkpointId && checkpointId !== latest.id) throw new ApiError(409, 'TRUSTED_CHECKPOINT_ROLLBACK_BLOCKED', '舊 checkpoint 不可覆蓋最新可信狀態');
  return { ...attemptView(attempt), state: parseState(attempt.canonicalStateJson), checkpointId: latest.id };
}

export async function renewTrustedAttempt(db: D1Database, actor: Actor, attemptId: string,
  expectedSequence: number, now = Date.now()): Promise<TrustedAttemptView> {
  const attempt = await readAttempt(db, attemptId);
  await assertOwner(db, actor, attempt.ownerIdentityId);
  if (attempt.status !== 'active' || attempt.hardExpiresAt <= now) throw new ApiError(409, 'TRUSTED_ATTEMPT_EXPIRED', '可信挑戰不可續期');
  if (attempt.sequence !== expectedSequence) throw new ApiError(409, 'TRUSTED_SEQUENCE_CONFLICT', '續期 sequence 不是最新值');
  const activeUntil = Math.min(now + ATTEMPT_RENEWAL_MS, attempt.hardExpiresAt);
  const result = await db.prepare(`UPDATE trusted_ranked_attempts SET active_until=?,version=version+1,updated_at=?
    WHERE id=? AND version=? AND status='active' AND (lease_token IS NULL OR lease_expires_at<=?)`)
    .bind(activeUntil, now, attempt.id, attempt.version, now).run();
  if (Number(result.meta.changes || 0) !== 1) throw new ApiError(409, 'TRUSTED_ATTEMPT_BUSY', '其他裝置正在更新此王朝');
  return { ...attemptView(attempt), activeUntil };
}

export async function completeTrustedAttempt(db: D1Database, actor: Actor, attemptId: string,
  expectedSequence: number, expectedStateDigest: string, now = Date.now()): Promise<TrustedAttemptView> {
  const attempt = await readAttempt(db, attemptId);
  await assertOwner(db, actor, attempt.ownerIdentityId);
  if (attempt.status !== 'active') throw new ApiError(409, 'TRUSTED_ATTEMPT_NOT_ACTIVE', '可信挑戰不能完成');
  if (attempt.sequence !== expectedSequence || attempt.stateDigest !== expectedStateDigest) {
    throw new ApiError(409, 'TRUSTED_STATE_CONFLICT', '完成挑戰前必須使用最新可信狀態');
  }
  const result = await db.prepare(`UPDATE trusted_ranked_attempts SET status='completed',completed_at=?,updated_at=?,version=version+1
    WHERE id=? AND version=? AND status='active' AND (lease_token IS NULL OR lease_expires_at<=?)`)
    .bind(now, now, attempt.id, attempt.version, now).run();
  if (Number(result.meta.changes || 0) !== 1) throw new ApiError(409, 'TRUSTED_ATTEMPT_BUSY', '其他裝置正在更新此王朝');
  return { ...attemptView(attempt), status: 'completed' };
}
