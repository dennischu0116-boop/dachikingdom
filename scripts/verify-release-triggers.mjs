import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = name => fs.readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');
for (const name of ['deploy-gas.yml', 'deploy-character-pages.yml', 'publish-gas-webapp.yml']) {
  const workflow = read(name);
  const trigger = workflow.slice(workflow.indexOf('\non:\n') + 4, workflow.indexOf('\npermissions:\n'));
  assert.match(trigger, /^  workflow_dispatch:/m, `${name} needs manual dispatch`);
  assert.doesNotMatch(trigger, /^  (?:push|pull_request):/m, `${name} must not deploy on a push or PR`);
  assert.match(trigger, /expected_sha:/, `${name} needs an approved source SHA`);
  assert.match(workflow, /test "\$\(git rev-parse HEAD\)" = "\$EXPECTED_SHA"/, `${name} must verify the exact checked out SHA`);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/, `${name} must only publish from main`);
}
const verify = read('verify-spa-migration.yml');
assert.match(verify, /branches: \[main, migration\/spa\]/g);
assert.match(verify, /npm run verify:all/);
assert.match(verify, /npm run verify:emulator/);
console.log('Manual release triggers and main/migration CI separation verified.');
