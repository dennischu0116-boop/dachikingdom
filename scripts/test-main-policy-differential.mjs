import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as policy from '../shared/policy-rules.mjs';

// Frozen outputs from main cfc89ef:ClientPolicies.html (v1.7.11), executed in isolation.
// This fixture preserves the source branch's behavior without carrying a second live formula.
const fixture=JSON.parse(fs.readFileSync(new URL('./fixtures/main-policy-v1.7.11.json',import.meta.url),'utf8'));
for(const item of fixture.cases){
  const args=item.method==='nationalDevelopmentPlan'
    ?[item.args[0],()=>({baseGain:2,baseCost:40}),item.args[1]]:item.args;
  assert.deepStrictEqual(policy[item.method](...args),item.expected,item.name);
}
console.log(`Main v1.7.11 policy differential passed: ${fixture.cases.length} cases.`);
