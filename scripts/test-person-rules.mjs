import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createInitialDynastyCore} from '../shared/dynasty-rules.mjs';
import * as person from '../shared/person-rules.mjs';
import {POLICY_RULES_ENGINE_VERSION} from '../shared/policy-rules.mjs';
import {DYNASTY_RANKING_RULES_VERSION} from '../workers/src/ranking-contract';
import {deriveTrustedRngOperation,reduceTrustedGameEvent} from '../workers/src/trusted-events';
import {ApiError} from '../workers/src/http';
import {generateSharedRulesFragment} from './shared-rules-generator.mjs';

const generated=generateSharedRulesFragment();
const context=vm.createContext({globalThis:{}});
vm.runInContext(fs.readFileSync(generated,'utf8'),context);
const browser=context.globalThis.QingPersonRules;
assert.equal(browser.PERSON_RULES_ENGINE_VERSION,person.PERSON_RULES_ENGINE_VERSION);

const child={id:'child-001',royalId:'royal-001',name:'承祐',gender:'male',age:8,aptitude:82,civil:20,military:18,
  educationTalent:'civil',alive:true,isAppointed:false};
assert.equal(JSON.stringify(browser.rollChildEducation(child,()=>.5)),JSON.stringify(person.rollChildEducation(child,()=>.5)));
assert.equal(person.calculateSuccessionLoyaltyLoss({civil:100,military:100}),20);
assert.equal(person.calculateSuccessionHealth({age:42}),88);
assert.equal(person.getFertility({id:'legacy-consort'}),browser.getFertility({id:'legacy-consort'}));
assert.equal(person.specialConsortMultiplier({consorts:[{specialConsortId:'lu_zhi',affection:100,rank:'皇后'}]},'lu_zhi'),1.25);
assert.equal(person.longestEmperorReign({year:12,emperorHistory:[{reignYears:31},{reignYears:8}]}),31);
assert.throws(()=>person.rollChildEducation(child),/TRUSTED_RNG_REQUIRED/);
const studyMinister={id:'study-1',age:30,civil:60,military:55,aptitude:50};
const studyRolls=[.1,.9,.2,.8,.3,.7,.4];
assert.equal(browser.rollMinisterStudyGain(studyMinister,{},studyRolls),person.rollMinisterStudyGain(studyMinister,{},studyRolls));
assert.throws(()=>person.rollMinisterStudyGain(studyMinister,{},[.1]),/TRUSTED_RNG_REQUIRED/);

const core=createInitialDynastyCore({mode:'standard',eraName:'天命',playerName:'玄燁'});
Object.assign(core,{currentEmperorId:'emperor-001',emperorHistory:[],royalFamily:[
  {id:'emperor-001',name:'玄燁',gender:'male',age:40,alive:true,hasBeenEmperor:true},
  {...child,fatherId:'emperor-001',hasBeenEmperor:false}
],childrenList:[child],retiredMinisters:[]});
const initial={schemaVersion:3,rulesVersion:DYNASTY_RANKING_RULES_VERSION,rulesEngineVersion:'dynasty-core-v1',
  personRulesVersion:person.PERSON_RULES_ENGINE_VERSION,mode:'standard',challengeConfig:{},challengePoints:0,core,
  policyRulesVersion:POLICY_RULES_ENGINE_VERSION,
  annualCoreSettlements:0,annualPersonSettlements:0,personAnnualPreparedFor:null,
  verification:{fullyVerified:false,unsupportedDependencies:['academy','war']},lastSequence:0};

const event=(sequence,type,input)=>({eventId:`person-event-${String(sequence).padStart(4,'0')}`,sequence,
  rulesVersion:DYNASTY_RANKING_RULES_VERSION,type,input,idempotencyKey:`person-operation-${String(sequence).padStart(4,'0')}`});

let state=reduceTrustedGameEvent(initial,event(1,'MINISTER_APPOINTMENT',{ministerId:1,post:'primeMinister',provinceId:null}));
assert.equal(state.core.centralOfficials.primeMinister,1);
assert.equal(state.core.energy,95);
assert.throws(()=>reduceTrustedGameEvent(state,event(2,'MINISTER_APPOINTMENT',{ministerId:1,post:'warMinister',provinceId:null})),
  error=>error instanceof ApiError&&error.code==='MINISTER_ALREADY_APPOINTED');
assert.throws(()=>reduceTrustedGameEvent(state,event(2,'MINISTER_APPOINTMENT',{ministerId:'forged',post:'warMinister',provinceId:null})),
  error=>error instanceof ApiError&&error.code==='INVALID_MINISTER_ID');

const studyState=structuredClone(initial),studyId=studyState.core.ministers[0].id;
const studySamples=Object.fromEntries(studyRolls.map((value,index)=>[`minister-study:${studyId}:${index}`,value]));
const studied=reduceTrustedGameEvent(studyState,event(1,'MINISTER_MANUAL_STUDY',{ministerId:studyId}),studySamples);
assert.ok(studied.core.ministers[0].civil>studyState.core.ministers[0].civil);
assert.ok(studied.core.treasury<studyState.core.treasury); assert.equal(studied.core.energy,95);
assert.throws(()=>reduceTrustedGameEvent(studyState,event(1,'MINISTER_MANUAL_STUDY',{ministerId:studyId,civilGain:999}),studySamples),
  error=>error instanceof ApiError&&error.code==='INVALID_EVENT_INPUT');

state=reduceTrustedGameEvent(state,event(2,'CHILD_EDUCATION',{childId:'child-001'}),{'child-education:child-001':.5});
assert.equal(state.core.childrenList[0].civil,28);
assert.equal(state.core.childrenList[0].military,20);
assert.equal(state.core.statsHistory.maxChild.score,48);
assert.equal(state.core.energy,90);
assert.equal(state.core.treasury,2947);
assert.throws(()=>reduceTrustedGameEvent(state,event(3,'CHILD_EDUCATION',{childId:'child-001',civilGain:999}),
  {'child-education:child-001':.5}),error=>error instanceof ApiError&&error.code==='INVALID_EVENT_INPUT');

const pregnant={...state.core.consorts[0],pregnancy:{fatherId:'emperor-001',motherId:'consort-emperor-001-1',
  motherName:'富察氏',dueDynastyYear:1}};
state.core.consorts[0]=pregnant;
state=reduceTrustedGameEvent(state,event(3,'ROYAL_BIRTH',{motherId:pregnant.id}),{
  'birth-gender':.2,'birth-aptitude':.4,'birth-civil':.3,'birth-military':.7,'birth-talent':.1
});
assert.equal(state.core.childrenList.at(-1).gender,'male');
assert.equal(state.core.childrenList.at(-1).id,'trusted-child-3');
assert.equal(state.core.consorts[0].pregnancy,null);

const rng={};
for(const minister of state.core.ministers)rng[`minister-loyalty:${minister.id}`]=.25;
for(const consort of state.core.consorts)rng[`consort-illness:${consort.id}`]=.99;
const ministerBefore=state.core.ministers[0];
state=reduceTrustedGameEvent(state,event(4,'ANNUAL_PERSON_SETTLEMENT',{expectedDynastyYear:2}),rng);
assert.equal(state.core.ministers[0].age,ministerBefore.age+1);
assert.equal(state.core.childrenList[0].age,9);
assert.equal(state.personAnnualPreparedFor,2);
assert.deepEqual(state.core.annualConsortSkillSnapshot,person.annualConsortSkillSnapshot(state.core));

const retirementFixture=structuredClone(initial);
retirementFixture.core.ministers=[{...retirementFixture.core.ministers[0],age:70,civil:140,military:130,loyalty:90}];
retirementFixture.core.centralOfficials.primeMinister=retirementFixture.core.ministers[0].id;
retirementFixture.core.statsHistory.maxMinister={name:'前代名臣',score:250};
const retired=reduceTrustedGameEvent(retirementFixture,event(1,'ANNUAL_PERSON_SETTLEMENT',{expectedDynastyYear:2}),{
  [`minister-loyalty:${retirementFixture.core.ministers[0].id}`]:.9,
  ...Object.fromEntries(retirementFixture.core.consorts.map(item=>[`consort-illness:${item.id}`,.99]))
});
assert.equal(retired.core.ministers.length,0);
assert.equal(retired.core.retiredMinisters.length,1);
assert.equal(retired.core.centralOfficials.primeMinister,null);
assert.equal(retired.core.statsHistory.maxMinister.score,270);

const successionCore=structuredClone(initial);
successionCore.core.year=20;
successionCore.core.age=55;
successionCore.core.childrenList=[{...child,age:18}];
successionCore.core.royalFamily=[successionCore.core.royalFamily[0],{...child,age:18,fatherId:'emperor-001',hasBeenEmperor:false}];
const succeeded=reduceTrustedGameEvent(successionCore,event(1,'IMPERIAL_SUCCESSION',
  {heirId:'royal-001',voluntary:true,eraName:'承平'}));
assert.equal(succeeded.core.currentEmperorId,'royal-001');
assert.equal(succeeded.core.emperorHistory[0].reignYears,20);
assert.equal(person.longestEmperorReign(succeeded.core),20);
assert.equal(succeeded.core.statsHistory.maxReignYears,20);

const secret='01'.repeat(32);
const first=await deriveTrustedRngOperation(secret,'attempt-001',9,'ROYAL_BIRTH','birth-gender');
assert.equal(first,await deriveTrustedRngOperation(secret,'attempt-001',9,'ROYAL_BIRTH','birth-gender'));
assert.notEqual(first,await deriveTrustedRngOperation(secret,'attempt-001',9,'ROYAL_BIRTH','birth-aptitude'));
assert.notEqual(first,await deriveTrustedRngOperation(secret,'attempt-001',10,'ROYAL_BIRTH','birth-gender'));

assert.throws(()=>reduceTrustedGameEvent(initial,event(1,'MINISTER_TRAINING',{ministerId:1})),
  error=>error instanceof ApiError&&error.code==='UNSUPPORTED_TRUSTED_EVENT');
console.log('Person rules differential passed: generated clients and Workers share succession, education, birth, aging, consort skills and historical peaks; unsupported dependencies fail closed.');
