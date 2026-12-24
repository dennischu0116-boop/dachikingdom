-- Phase 06B-3C: hard-expiry 只能延展同一條可信歷程，不得建立新 attempt 重抽 RNG。
ALTER TABLE trusted_ranked_attempts
  ADD COLUMN resume_epoch INTEGER NOT NULL DEFAULT 1 CHECK (resume_epoch >= 1);

CREATE UNIQUE INDEX idx_trusted_attempt_resume_parent
  ON trusted_ranked_attempts(id, version);

CREATE TABLE trusted_resume_guards (
  attempt_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(attempt_id, version),
  FOREIGN KEY(attempt_id, version)
    REFERENCES trusted_ranked_attempts(id, version)
) WITHOUT ROWID;

CREATE TABLE trusted_resume_assertions (
  attempt_id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  FOREIGN KEY(attempt_id, version)
    REFERENCES trusted_resume_guards(attempt_id, version)
) WITHOUT ROWID;

CREATE TABLE trusted_attempt_epochs (
  attempt_id TEXT NOT NULL REFERENCES trusted_ranked_attempts(id),
  epoch INTEGER NOT NULL CHECK (epoch >= 1),
  checkpoint_id TEXT NOT NULL REFERENCES trusted_checkpoints(id),
  start_sequence INTEGER NOT NULL CHECK (start_sequence >= 0),
  state_digest TEXT NOT NULL,
  rng_commitment TEXT NOT NULL,
  opened_at INTEGER NOT NULL,
  hard_expires_at INTEGER NOT NULL,
  closed_at INTEGER,
  close_reason TEXT,
  PRIMARY KEY(attempt_id, epoch)
) WITHOUT ROWID;
CREATE INDEX idx_trusted_attempt_epoch_open
  ON trusted_attempt_epochs(attempt_id, closed_at, epoch DESC);

-- 尚未遠端部署；若本機已有 06B-2/3A fixture，補上原始 epoch 稽核列。
INSERT INTO trusted_attempt_epochs
  (attempt_id,epoch,checkpoint_id,start_sequence,state_digest,rng_commitment,opened_at,hard_expires_at)
SELECT attempt.id,1,checkpoint.id,0,checkpoint.state_digest,attempt.rng_commitment,attempt.created_at,attempt.hard_expires_at
FROM trusted_ranked_attempts AS attempt
JOIN trusted_checkpoints AS checkpoint ON checkpoint.attempt_id=attempt.id AND checkpoint.sequence=0;

CREATE TABLE trusted_resume_requests (
  actor_key TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  attempt_id TEXT NOT NULL REFERENCES trusted_ranked_attempts(id),
  epoch INTEGER NOT NULL CHECK (epoch >= 2),
  response_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(actor_key, idempotency_key)
) WITHOUT ROWID;
CREATE INDEX idx_trusted_resume_attempt
  ON trusted_resume_requests(attempt_id, epoch DESC);
