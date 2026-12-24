import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as policy from '../shared/policy-rules.mjs';
import {DYNASTY_RULES_ENGINE_VERSION} from '../shared/dynasty-rules.mjs';
import {DYNASTY_RANKING_RULES_VERSION} from '../workers/src/ranking-contract';
import {reduceTrustedGameEvent} from '../workers/src/trusted-events';
import {ApiError} from '../workers/src/http';
import {generateSharedRulesFragment} from './shared-rules-generator.mjs';

const generated=generateSharedRulesFragment(),context=vm.createContext({globalThis:{}});
vm.runInContext(fs.readFileSync(generated,'utf8'),context);
const browser=context.globalThis.QingPolicyRules;
assert.equal(browser.POLICY_RULES_ENGINE_VERSION,policy.POLICY_RULES_ENGINE_VERSION);
const base={dynastyYear:1,year:1,treasury:1000,provinces:[{id:'p1',name:'京畿',development:20}],
  nationalPolicies:policy.createNationalPolicies()};
assert.equal(JSON.stringify(browser.setNationalPolicy(base,'land','war_rebuild')),
  JSON.stringify(policy.setNationalPolicy(base,'land','war_rebuild')));
let state=policy.setNationalPolicy(base,'land','war_rebuild');
assert.equal(state.nationalPolicies.active.land,'war_rebuild');
assert.equal(policy.setNationalPolicy(state,'land','rapid_build'),state);
const territory=policy.nationalTerritoryEffect(state,{recovered:[state.provinces[0]]});
assert.equal(territory.state.treasury,1000); assert.equal(territory.state.provinces[0].development,20);
assert.equal(policy.nationalBattleCost(policy.setNationalPolicy(base,'morale','war_relief'),100),120);

const trusted={schemaVersion:3,rulesVersion:DYNASTY_RANKING_RULES_VERSION,rulesEngineVersion:DYNASTY_RULES_ENGINE_VERSION,
  personRulesVersion:'dynasty-person-v1',policyRulesVersion:policy.POLICY_RULES_ENGINE_VERSION,mode:'standard',
  challengeConfig:{},challengePoints:0,core:structuredClone(base),annualCoreSettlements:0,annualPersonSettlements:0,
  personAnnualPreparedFor:null,verification:{fullyVerified:false,unsupportedDependencies:['annual-policy-effects']},lastSequence:0};
const event={eventId:'policy-event-0001',sequence:1,rulesVersion:DYNASTY_RANKING_RULES_VERSION,type:'NATIONAL_POLICY_SET',
  input:{category:'tax',choice:'disaster_reserve'},idempotencyKey:'policy-operation-0001'};
const reduced=reduceTrustedGameEvent(trusted,event);
assert.equal(reduced.core.nationalPolicies.active.tax,'disaster_reserve');
assert.throws(()=>reduceTrustedGameEvent(reduced,{...event,sequence:2,eventId:'policy-event-0002',
  idempotencyKey:'policy-operation-0002'}),error=>error instanceof ApiError&&error.code==='NATIONAL_POLICY_ALREADY_CHANGED');
assert.throws(()=>reduceTrustedGameEvent(trusted,{...event,input:{category:'tax',choice:'forged'}}),
  error=>error instanceof ApiError&&error.code==='INVALID_NATIONAL_POLICY');
assert.throws(()=>reduceTrustedGameEvent(reduced,{eventId:'annual-policy-0001',sequence:2,
  rulesVersion:DYNASTY_RANKING_RULES_VERSION,type:'ANNUAL_CORE_SETTLEMENT',
  input:{expectedDynastyYear:2},idempotencyKey:'annual-policy-operation-0001'}),
  error=>error instanceof ApiError&&error.code==='ANNUAL_DEPENDENCIES_UNVERIFIED');
console.log('Policy rules differential passed: generated clients and Workers share policy selection and modifiers; unknown or repeated choices fail closed.');
