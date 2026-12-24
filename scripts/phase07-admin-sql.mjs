import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const quote = value => `'${String(value).replaceAll("'", "''")}'`;

export function buildPhase07AdminSql({ action, projectId, uid, now = Date.now(), auditId } = {}) {
  if (action !== 'grant' && action !== 'revoke') throw new Error('用法：node scripts/phase07-admin-sql.mjs grant|revoke');
  if (projectId !== 'daqingkingdom-spa') throw new Error('只允許正式 Firebase project：daqingkingdom-spa');
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(String(uid || ''))) throw new Error('Firebase UID 格式無效');
  const identitySeed = `firebase\0${projectId}\0${uid}`;
  const digest = crypto.createHash('sha256').update(identitySeed).digest('hex');
  const playerId = `player_${digest.slice(0, 32)}`;
  const identityId = `identity_${digest.slice(0, 32)}`;
  const auditKey = auditId || `audit_bootstrap_${crypto.createHash('sha256').update(`${action}\0${identitySeed}`).digest('hex').slice(0, 32)}`;
  const identitySelect = `SELECT id FROM player_identities WHERE platform='firebase' AND identity_namespace=${quote(projectId)} AND platform_subject=${quote(uid)}`;
  const statements = action === 'grant' ? [
    `INSERT INTO players (id,created_at,last_seen_at,status) VALUES (${quote(playerId)},${now},${now},'active') ON CONFLICT(id) DO UPDATE SET last_seen_at=excluded.last_seen_at;`,
    `INSERT INTO player_identities (id,player_id,platform,identity_namespace,platform_subject,display_name,created_at,last_seen_at) VALUES (${quote(identityId)},${quote(playerId)},'firebase',${quote(projectId)},${quote(uid)},'',${now},${now}) ON CONFLICT(platform,identity_namespace,platform_subject) DO UPDATE SET last_seen_at=excluded.last_seen_at;`,
    `INSERT INTO admins (identity_id,role,enabled,granted_at,granted_by_identity_id) SELECT id,'announcement_admin',1,${now},id FROM player_identities WHERE platform='firebase' AND identity_namespace=${quote(projectId)} AND platform_subject=${quote(uid)} ON CONFLICT(identity_id) DO UPDATE SET role='announcement_admin',enabled=1,granted_at=excluded.granted_at,granted_by_identity_id=excluded.granted_by_identity_id;`,
    `INSERT OR IGNORE INTO admin_audit_log (id,actor_identity_id,action,target_type,target_id,reason,metadata_json,created_at) SELECT ${quote(auditKey)},id,'admin.bootstrap','admin',id,'phase07-owner-confirmed','{"role":"announcement_admin"}',${now} FROM player_identities WHERE platform='firebase' AND identity_namespace=${quote(projectId)} AND platform_subject=${quote(uid)};`
  ] : [
    `UPDATE admins SET enabled=0 WHERE identity_id IN (${identitySelect});`,
    `INSERT OR IGNORE INTO admin_audit_log (id,actor_identity_id,action,target_type,target_id,reason,metadata_json,created_at) SELECT ${quote(auditKey)},id,'admin.revoke','admin',id,'phase07-owner-confirmed','{"enabled":false}',${now} FROM player_identities WHERE platform='firebase' AND identity_namespace=${quote(projectId)} AND platform_subject=${quote(uid)};`
  ];
  return [...statements, ''].join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.stdout.write(buildPhase07AdminSql({
    action: process.argv[2],
    projectId: String(process.env.PHASE07_FIREBASE_PROJECT_ID || ''),
    uid: String(process.env.PHASE07_FIREBASE_UID || '')
  }));
}
