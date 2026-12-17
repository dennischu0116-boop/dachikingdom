import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { DYNASTY_RANKING_RULES_VERSION } from '../src/ranking-contract';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const migration = await fs.readFile(path.join(root, 'workers/migrations/0001_initial.sql'), 'utf8');
const applyMigration = async (database: D1Database) => {
  for (const statement of migration.split(/;\s*(?:\n|$)/).map(value => value.trim()).filter(Boolean)) {
    await database.prepare(statement).run();
  }
};
const scales = [100, 1_000, 10_000];
const results: any[] = [];

for (const scale of scales) {
  const mf = new Miniflare({ modules: true, script: 'export default { fetch(){ return new Response("ok") } }',
    compatibilityDate: '2026-08-06', d1Databases: { DB: `performance-${scale}` } });
  const db = await mf.getD1Database('DB');
  await applyMigration(db);
  const now = Date.now();
  await db.batch([
    db.prepare(`INSERT INTO leaderboard_rules VALUES (?, ?, ?, ?, NULL)`).bind(DYNASTY_RANKING_RULES_VERSION, 'standard', '{}', now),
    db.prepare(`INSERT INTO players VALUES (?, ?, ?, ?)`).bind('performance-player', now, now, 'active'),
    db.prepare(`INSERT INTO player_identities VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind('performance-identity', 'performance-player', 'firebase', 'performance-test', 'fixture-subject', '效能測試', now, now)
  ]);
  const startedSeed = performance.now();
  for (let start = 1; start <= scale; start += 250) {
    const dynastyRows: string[] = [];
    const searchRows: string[] = [];
    const entryRows: string[] = [];
    for (let index = start; index < Math.min(start + 250, scale + 1); index += 1) {
      const id = `perf-${String(index).padStart(5, '0')}`;
      dynastyRows.push(`('${id}','performance-identity','standard','${DYNASTY_RANKING_RULES_VERSION}','效能王朝 ${index}','帝 ${index}','','{}','fixture','${id}','historical',${now},${now})`);
      searchRows.push(`('效能王朝 ${index}','${id}')`);
      entryRows.push(`('entry-${id}','${id}','standard','TREASURY','${DYNASTY_RANKING_RULES_VERSION}',${scale - index},0,${now + index},${-(scale-index)},0,${index},1,'historical','fixture','${id}','{}',${now})`);
    }
    await db.batch([
      db.prepare(`INSERT INTO dynasties
        (id,owner_identity_id,mode,rules_version,name,emperor_name,era_name,public_detail_json,source,source_key,verification_status,created_at,updated_at)
        VALUES ${dynastyRows.join(',')}`),
      db.prepare(`INSERT INTO dynasty_search_terms VALUES ${searchRows.join(',')}`),
      db.prepare(`INSERT INTO leaderboard_entries
        (id,dynasty_id,mode,metric,rules_version,score_value,tie_value,achieved_at,sort_primary,sort_secondary,rank_position,rank_snapshot_version,verification_status,source,source_record_id,detail_json,updated_at)
        VALUES ${entryRows.join(',')}`)
    ]);
  }
  const seedMs = performance.now() - startedSeed;
  const latencies: number[] = [];
  for (let iteration = 0; iteration < 25; iteration += 1) {
    const start = performance.now();
    const page = await db.prepare(`SELECT e.rank_position, e.score_value, d.id, d.name
      FROM leaderboard_entries e JOIN dynasties d ON d.id=e.dynasty_id
      WHERE e.mode=? AND e.metric=? AND e.rules_version=? AND e.sort_primary > ?
      ORDER BY e.sort_primary, e.sort_secondary, e.achieved_at, e.dynasty_id LIMIT 21`)
      .bind('standard', 'TREASURY', DYNASTY_RANKING_RULES_VERSION, -Math.floor(scale / 2)).all();
    assert.ok(page.results.length <= 21);
    latencies.push(performance.now() - start);
  }
  const plan = await db.prepare(`EXPLAIN QUERY PLAN SELECT e.rank_position, d.id FROM leaderboard_entries e
    JOIN dynasties d ON d.id=e.dynasty_id WHERE e.mode='standard' AND e.metric='TREASURY'
    AND e.rules_version='${DYNASTY_RANKING_RULES_VERSION}' AND e.sort_primary > -500
    ORDER BY e.sort_primary, e.sort_secondary, e.achieved_at, e.dynasty_id LIMIT 21`).all();
  const planText = JSON.stringify(plan.results);
  assert.match(planText, /idx_leaderboard_score_page/);
  const counts = await db.prepare(`SELECT
    (SELECT COUNT(*) FROM dynasties) AS dynasties,
    (SELECT COUNT(*) FROM leaderboard_entries) AS entries,
    (SELECT SUM(length(id)+length(name)+length(public_detail_json)) FROM dynasties) AS dynastyBytes,
    (SELECT SUM(length(id)+length(dynasty_id)+length(detail_json)+64) FROM leaderboard_entries) AS entryBytes`).first<any>();
  const sorted = [...latencies].sort((a, b) => a - b);
  results.push({
    dynastyCount: scale, seedMs: Number(seedMs.toFixed(2)),
    queryLatencyMs: { min: Number(sorted[0].toFixed(3)), median: Number(sorted[Math.floor(sorted.length / 2)].toFixed(3)), p95: Number(sorted[Math.floor(sorted.length * 0.95)].toFixed(3)) },
    databasePayloadBytesEstimate: Number(counts.dynastyBytes || 0) + Number(counts.entryBytes || 0),
    indexedQueryReturnedRowsMaximum: 21,
    scannedRowsEstimate: '<=21 score-index entries plus 21 dynasty primary-key lookups',
    queryPlan: plan.results,
    fixtureWrites: scale * 3 + 3,
    measuredLocally: true,
    caveat: 'Miniflare local D1; network and production edge latency are not included.'
  });
  await mf.dispose();
}

await fs.writeFile(path.join(root, 'workers/performance-results.json'), `${JSON.stringify({
  generatedAt: new Date().toISOString(), environment: `${process.platform}/${process.arch} Node ${process.version}`,
  measurements: results
}, null, 2)}\n`);
console.log('D1 performance fixtures passed at 100, 1,000, and 10,000 dynasties.');
