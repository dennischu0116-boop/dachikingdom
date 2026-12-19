import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { buildPhase07AdminSql } from './phase07-admin-sql.mjs';
import { applyAllMigrations } from '../workers/test/helpers';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mf = new Miniflare({
  modules: true,
  script: 'export default { fetch() { return new Response("ok"); } }',
  compatibilityDate: '2026-08-06',
  d1Databases: { DB: 'phase07-admin-sql' }
});
const db = await mf.getD1Database('DB');
await applyAllMigrations(db, root);
const input = { projectId:'daqingkingdom-spa', uid:'fixture-admin-uid', now:1_700_000_000_000 };

await db.exec(buildPhase07AdminSql({ ...input, action:'grant', auditId:'audit_fixture_grant' }));
await db.exec(buildPhase07AdminSql({ ...input, action:'grant', auditId:'audit_fixture_grant' }));
const granted = await db.prepare(`SELECT a.role,a.enabled,i.identity_namespace AS namespace,i.platform_subject AS subject
  FROM admins a JOIN player_identities i ON i.id=a.identity_id`).first<any>();
assert.deepEqual(granted, { role:'announcement_admin', enabled:1, namespace:'daqingkingdom-spa', subject:'fixture-admin-uid' });
assert.equal(Number((await db.prepare(`SELECT COUNT(*) AS count FROM admin_audit_log WHERE action='admin.bootstrap'`).first<any>())?.count), 1);

await db.exec(buildPhase07AdminSql({ ...input, action:'revoke', auditId:'audit_fixture_revoke' }));
assert.equal(Number((await db.prepare('SELECT enabled FROM admins').first<any>())?.enabled), 0);
assert.equal(Number((await db.prepare(`SELECT COUNT(*) AS count FROM admin_audit_log WHERE action='admin.revoke'`).first<any>())?.count), 1);
await assert.rejects(async()=>buildPhase07AdminSql({ ...input, action:'grant', projectId:'daqingkingdom-spa-test' }));

await mf.dispose();
console.log('Phase 07 admin SQL passed: production namespace only, controlled grant/revoke, and audit records.');
