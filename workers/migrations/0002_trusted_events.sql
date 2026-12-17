CREATE TABLE trusted_dynasties (
  id TEXT PRIMARY KEY,
  owner_identity_id TEXT NOT NULL REFERENCES player_identities(id),
  client_binding_key TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('standard', 'challenge')),
  rules_version TEXT NOT NULL,
  challenge_config_json TEXT NOT NULL,
  initial_state_json TEXT NOT NULL,
  initial_state_digest TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','retired','blocked')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(owner_identity_id, client_binding_key),
  FOREIGN KEY(rules_version, mode) REFERENCES leaderboard_rules(version, mode)
) STRICT;
CREATE INDEX idx_trusted_dynasty_owner ON trusted_dynasties(owner_identity_id, status, updated_at DESC);

CREATE TABLE trusted_ranked_attempts (
  id TEXT PRIMARY KEY,
  dynasty_id TEXT NOT NULL REFERENCES trusted_dynasties(id),
  owner_identity_id TEXT NOT NULL REFERENCES player_identities(id),
  mode TEXT NOT NULL CHECK (mode IN ('standard', 'challenge')),
  rules_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','completed','rejected','expired')),
  sequence INTEGER NOT NULL DEFAULT 0 CHECK (sequence >= 0),
  checkpoint_sequence INTEGER NOT NULL DEFAULT 0 CHECK (checkpoint_sequence >= 0),
  canonical_state_json TEXT NOT NULL,
  state_digest TEXT NOT NULL,
  rng_secret TEXT NOT NULL,
  rng_commitment TEXT NOT NULL,
  lease_token TEXT,
  lease_expires_at INTEGER NOT NULL DEFAULT 0,
  active_until INTEGER NOT NULL,
  hard_expires_at INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER,
  CHECK (checkpoint_sequence <= sequence),
  FOREIGN KEY(rules_version, mode) REFERENCES leaderboard_rules(version, mode)
) STRICT;
CREATE UNIQUE INDEX idx_trusted_attempt_one_active ON trusted_ranked_attempts(dynasty_id) WHERE status = 'active';
CREATE INDEX idx_trusted_attempt_owner ON trusted_ranked_attempts(owner_identity_id, status, active_until);

CREATE TABLE trusted_begin_requests (
  actor_key TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  attempt_id TEXT NOT NULL REFERENCES trusted_ranked_attempts(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(actor_key, idempotency_key)
) WITHOUT ROWID;

CREATE TABLE trusted_event_batches (
  attempt_id TEXT NOT NULL REFERENCES trusted_ranked_attempts(id),
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  start_sequence INTEGER NOT NULL,
  end_sequence INTEGER NOT NULL,
  event_count INTEGER NOT NULL CHECK (event_count BETWEEN 1 AND 32),
  response_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(attempt_id, idempotency_key),
  UNIQUE(attempt_id, start_sequence, end_sequence)
) WITHOUT ROWID;
CREATE INDEX idx_trusted_batch_created ON trusted_event_batches(attempt_id, created_at DESC);

CREATE TABLE trusted_events (
  attempt_id TEXT NOT NULL REFERENCES trusted_ranked_attempts(id),
  event_id TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK (sequence > 0),
  rules_version TEXT NOT NULL,
  event_type TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  input_json TEXT NOT NULL,
  input_hash TEXT NOT NULL,
  rng_reference TEXT,
  rng_sample INTEGER,
  before_digest TEXT NOT NULL,
  after_digest TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  prunable_after INTEGER,
  PRIMARY KEY(attempt_id, sequence),
  UNIQUE(attempt_id, event_id),
  UNIQUE(attempt_id, idempotency_key)
) WITHOUT ROWID;
CREATE INDEX idx_trusted_event_audit ON trusted_events(attempt_id, created_at DESC);
CREATE INDEX idx_trusted_event_prunable ON trusted_events(prunable_after) WHERE prunable_after IS NOT NULL;

CREATE TABLE trusted_checkpoints (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL REFERENCES trusted_ranked_attempts(id),
  dynasty_id TEXT NOT NULL REFERENCES trusted_dynasties(id),
  rules_version TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK (sequence >= 0),
  state_json TEXT NOT NULL,
  state_digest TEXT NOT NULL,
  previous_checkpoint_id TEXT REFERENCES trusted_checkpoints(id),
  created_at INTEGER NOT NULL,
  UNIQUE(attempt_id, sequence)
) STRICT;
CREATE INDEX idx_trusted_checkpoint_latest ON trusted_checkpoints(attempt_id, sequence DESC);

CREATE TABLE trusted_protocol_audit (
  id TEXT PRIMARY KEY,
  attempt_id TEXT REFERENCES trusted_ranked_attempts(id),
  dynasty_id TEXT REFERENCES trusted_dynasties(id),
  actor_key TEXT NOT NULL,
  action TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  sequence INTEGER,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_trusted_protocol_audit_attempt ON trusted_protocol_audit(attempt_id, created_at DESC);
