import fs from 'node:fs/promises';
import path from 'node:path';

export async function applyAllMigrations(database: D1Database, root: string): Promise<void> {
  const directory = path.join(root, 'workers/migrations');
  const names = (await fs.readdir(directory)).filter(name => /^\d+_.+\.sql$/.test(name)).sort();
  for (const name of names) {
    const migration = await fs.readFile(path.join(directory, name), 'utf8');
    for (const statement of migration.split(/;\s*(?:\n|$)/).map(value => value.trim()).filter(Boolean)) {
      await database.prepare(statement).run();
    }
  }
}
