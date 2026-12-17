-- Phase 06B-3A：每個可信王朝只有一條終身 attempt 歷程，避免重建後重抽。
CREATE UNIQUE INDEX idx_trusted_attempt_one_lifetime ON trusted_ranked_attempts(dynasty_id);

-- D1 batch 內的 CAS guard：若 lease/version 已失效，assertion 的外鍵會使整批回滾，
-- 不會先寫入 events/checkpoint 後才發現 attempt UPDATE 影響零列。
CREATE UNIQUE INDEX idx_trusted_attempt_commit_parent
  ON trusted_ranked_attempts(id, lease_token, version);

CREATE TABLE trusted_commit_guards (
  attempt_id TEXT NOT NULL,
  lease_token TEXT NOT NULL,
  version INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(attempt_id, lease_token, version),
  FOREIGN KEY(attempt_id, lease_token, version)
    REFERENCES trusted_ranked_attempts(id, lease_token, version)
) WITHOUT ROWID;

CREATE TABLE trusted_commit_assertions (
  attempt_id TEXT PRIMARY KEY,
  lease_token TEXT NOT NULL,
  version INTEGER NOT NULL,
  FOREIGN KEY(attempt_id, lease_token, version)
    REFERENCES trusted_commit_guards(attempt_id, lease_token, version)
) WITHOUT ROWID;
