CREATE TABLE players (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked'))
) STRICT;

CREATE TABLE player_identities (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('firebase', 'crazygames')),
  identity_namespace TEXT NOT NULL,
  platform_subject TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  UNIQUE(platform, identity_namespace, platform_subject)
) STRICT;
CREATE INDEX idx_identities_player ON player_identities(player_id, platform);

CREATE TABLE leaderboard_rules (
  version TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('standard', 'challenge')),
  scoring_contract_json TEXT NOT NULL,
  active_from INTEGER NOT NULL,
  retired_at INTEGER,
  PRIMARY KEY(version, mode)
) STRICT;

CREATE TABLE dynasties (
  id TEXT PRIMARY KEY,
  owner_identity_id TEXT NOT NULL REFERENCES player_identities(id),
  mode TEXT NOT NULL CHECK (mode IN ('standard', 'challenge')),
  rules_version TEXT NOT NULL,
  name TEXT NOT NULL,
  emperor_name TEXT NOT NULL DEFAULT '',
  era_name TEXT NOT NULL DEFAULT '',
  public_detail_json TEXT NOT NULL DEFAULT '{}',
  source TEXT NOT NULL,
  source_key TEXT,
  verification_status TEXT NOT NULL CHECK (verification_status IN ('historical', 'verified', 'unverified')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(source, source_key),
  FOREIGN KEY(rules_version, mode) REFERENCES leaderboard_rules(version, mode)
) STRICT;
CREATE INDEX idx_dynasties_owner ON dynasties(owner_identity_id, updated_at DESC);
CREATE INDEX idx_dynasties_mode_rules ON dynasties(mode, rules_version, updated_at DESC);

CREATE TABLE dynasty_search_terms (
  term TEXT NOT NULL,
  dynasty_id TEXT NOT NULL REFERENCES dynasties(id) ON DELETE CASCADE,
  PRIMARY KEY(term, dynasty_id)
) WITHOUT ROWID;
CREATE INDEX idx_dynasty_search_prefix ON dynasty_search_terms(term, dynasty_id);

CREATE TABLE dynasty_avatars (
  dynasty_id TEXT PRIMARY KEY REFERENCES dynasties(id) ON DELETE CASCADE,
  mime_type TEXT NOT NULL,
  avatar_data TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (length(avatar_data) <= 18000)
) STRICT;

CREATE TABLE leaderboard_entries (
  id TEXT PRIMARY KEY,
  dynasty_id TEXT NOT NULL REFERENCES dynasties(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('standard', 'challenge')),
  metric TEXT NOT NULL CHECK (metric IN ('UNITY','TREASURY','MINISTER','CHILD','REIGN','FOREIGN','ENDLESS','MERIT','CHALLENGE')),
  rules_version TEXT NOT NULL,
  score_value REAL NOT NULL,
  tie_value REAL NOT NULL DEFAULT 0,
  achieved_at INTEGER NOT NULL,
  sort_primary REAL NOT NULL,
  sort_secondary REAL NOT NULL DEFAULT 0,
  rank_position INTEGER CHECK (rank_position IS NULL OR rank_position > 0),
  rank_snapshot_version INTEGER,
  verification_status TEXT NOT NULL CHECK (verification_status IN ('historical', 'verified')),
  source TEXT NOT NULL,
  source_record_id TEXT NOT NULL,
  detail_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL,
  UNIQUE(dynasty_id, metric, rules_version),
  UNIQUE(source, source_record_id, metric, rules_version),
  FOREIGN KEY(rules_version, mode) REFERENCES leaderboard_rules(version, mode)
) STRICT;
CREATE INDEX idx_leaderboard_page ON leaderboard_entries(mode, metric, rules_version, rank_position, dynasty_id);
CREATE INDEX idx_leaderboard_score_page ON leaderboard_entries(mode, metric, rules_version, sort_primary, sort_secondary, achieved_at, dynasty_id);
CREATE INDEX idx_leaderboard_dynasty ON leaderboard_entries(dynasty_id, metric, rules_version);
CREATE INDEX idx_leaderboard_verified ON leaderboard_entries(verification_status, mode, metric, rules_version, rank_position);

CREATE TABLE ranked_attempts (
  id TEXT PRIMARY KEY,
  owner_identity_id TEXT NOT NULL REFERENCES player_identities(id),
  dynasty_id TEXT REFERENCES dynasties(id),
  mode TEXT NOT NULL CHECK (mode IN ('standard', 'challenge')),
  rules_version TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK (sequence >= 0),
  input_commitment TEXT NOT NULL,
  server_rng_commitment TEXT NOT NULL,
  replay_cursor INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('begun','completed','rejected','expired')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  completed_at INTEGER,
  UNIQUE(owner_identity_id, id),
  FOREIGN KEY(rules_version, mode) REFERENCES leaderboard_rules(version, mode)
) STRICT;
CREATE INDEX idx_ranked_attempt_owner_status ON ranked_attempts(owner_identity_id, status, expires_at);

CREATE TABLE challenge_verifications (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL REFERENCES ranked_attempts(id),
  event_count INTEGER NOT NULL,
  final_sequence INTEGER NOT NULL,
  replay_digest TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('accepted','rejected','manual_review')),
  reason_code TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_challenge_verification_attempt ON challenge_verifications(attempt_id, created_at DESC);

CREATE TABLE idempotency_requests (
  actor_key TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status INTEGER,
  response_json TEXT,
  state TEXT NOT NULL DEFAULT 'processing' CHECK (state IN ('processing','completed','retryable_failed')),
  lease_expires_at INTEGER NOT NULL,
  failure_code TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY(actor_key, endpoint, idempotency_key)
) WITHOUT ROWID;
CREATE INDEX idx_idempotency_expiry ON idempotency_requests(expires_at);

CREATE TABLE rate_limit_buckets (
  bucket_key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  request_count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY(bucket_key, window_start)
) WITHOUT ROWID;
CREATE INDEX idx_rate_limit_expiry ON rate_limit_buckets(expires_at);

CREATE TABLE announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','published','archived')),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0,1)),
  starts_at INTEGER,
  ends_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by_identity_id TEXT REFERENCES player_identities(id)
) STRICT;
CREATE INDEX idx_announcements_public ON announcements(status, pinned DESC, starts_at, ends_at, updated_at DESC);

CREATE TABLE admins (
  identity_id TEXT PRIMARY KEY REFERENCES player_identities(id),
  role TEXT NOT NULL CHECK (role IN ('announcement_admin','security_admin')),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  granted_at INTEGER NOT NULL,
  granted_by_identity_id TEXT REFERENCES player_identities(id)
) STRICT;

CREATE TABLE admin_audit_log (
  id TEXT PRIMARY KEY,
  actor_identity_id TEXT NOT NULL REFERENCES player_identities(id),
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_admin_audit_actor ON admin_audit_log(actor_identity_id, created_at DESC);
CREATE INDEX idx_admin_audit_target ON admin_audit_log(target_type, target_id, created_at DESC);

CREATE TABLE import_batches (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  rules_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('staged','validated','imported','rejected')),
  source_digest TEXT NOT NULL UNIQUE,
  record_count INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  completed_at INTEGER
) STRICT;

CREATE TABLE import_records (
  batch_id TEXT NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  source_record_id TEXT NOT NULL,
  dynasty_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('staged','duplicate','accepted','rejected')),
  reason_code TEXT NOT NULL,
  payload_digest TEXT NOT NULL,
  PRIMARY KEY(batch_id, source_record_id)
) WITHOUT ROWID;
