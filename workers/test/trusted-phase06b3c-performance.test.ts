import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {createInitialDynastyCore} from '../../shared/dynasty-rules.mjs';
import {PERSON_RULES_ENGINE_VERSION} from '../../shared/person-rules.mjs';
import {POLICY_RULES_ENGINE_VERSION} from '../../shared/policy-rules.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),bytes=(value:unknown)=>Buffer.byteLength(JSON.stringify(value));
const core=createInitialDynastyCore({mode:'standard',eraName:'乾元',playerName:'容量測試'});
const state={schemaVersion:3,rulesVersion:'dynasty-v1',rulesEngineVersion:'dynasty-core-v1',
  personRulesVersion:PERSON_RULES_ENGINE_VERSION,policyRulesVersion:POLICY_RULES_ENGINE_VERSION,mode:'standard',
  challengeConfig:core.challengeConfig,challengePoints:0,core,annualCoreSettlements:0,annualPersonSettlements:0,
  personAnnualPreparedFor:null,verification:{fullyVerified:false,unsupportedDependencies:['war','expedition','palace-events']},lastSequence:0};
const checkpointJson=JSON.stringify(state),checkpointBytes=Buffer.byteLength(checkpointJson),gzipBytes=gzipSync(checkpointJson).byteLength;
const events={policy:{type:'NATIONAL_POLICY_SET',input:{category:'morale',choice:'war_relief'}},
  manualStudy:{type:'MINISTER_MANUAL_STUDY',input:{ministerId:core.ministers[0].id}},
  annualCore:{type:'ANNUAL_CORE_SETTLEMENT',input:{expectedDynastyYear:2}}};
const eventBytes=Object.fromEntries(Object.entries(events).map(([key,value])=>[key,bytes(value)]));
const epochAuditBytes=bytes({attemptId:'ta_'.padEnd(35,'a'),epoch:2,checkpointId:'tc_'.padEnd(35,'b'),startSequence:128,
  stateDigest:'d'.repeat(64),rngCommitment:'r'.repeat(64),openedAt:1_900_000_000_000,hardExpiresAt:1_902_592_000_000,
  closedAt:null,closeReason:null});
const projections=Object.fromEntries([100,1000,10000].map(count=>[count,{
  latestCheckpointMegabytes:Number((checkpointBytes*count/1_000_000).toFixed(3)),
  gzipCheckpointMegabytes:Number((gzipBytes*count/1_000_000).toFixed(3)),
  oneResumeEpochMegabytes:Number((epochAuditBytes*count/1_000_000).toFixed(3)),
  oneSupportedThreeEventWindowMegabytes:Number(((Object.values(eventBytes) as number[]).reduce((sum,value)=>sum+value,0)*count/1_000_000).toFixed(3))
}]));
const result={measuredAt:'local-fixture',versions:{person:PERSON_RULES_ENGINE_VERSION,policy:POLICY_RULES_ENGINE_VERSION},
  checkpoint:{jsonBytes:checkpointBytes,gzipBytes,gzipRatio:Number((gzipBytes/checkpointBytes).toFixed(3)),
    caveat:'gzip is a local feasibility measurement; D1 canonical JSON remains uncompressed in this phase'},
  eventBytes,epochAuditBytes,projections,
  writeModel:{begin:4,resumeEpochWithoutCheckpoint:6,resumeEpochWithCheckpoint:7,eventBatchBase:6,
    caveat:'logical statements include transient CAS guard insert/delete and audit; D1 billed row effects require production telemetry'},
  retention:'Keep the latest trusted checkpoint, a bounded dispute/replay event window, epoch high-water audit and compact historical peaks. Do not retain every yearly full snapshot indefinitely.',
  unmeasured:'No remote D1 storage, row read/write, CPU or billing telemetry was collected.'};
assert.ok(checkpointBytes>3000); assert.ok(gzipBytes<checkpointBytes); assert.ok(epochAuditBytes>200);
fs.writeFileSync(path.join(root,'workers/trusted-phase06b3c-cost-results.json'),`${JSON.stringify(result,null,2)}\n`);
console.log('Phase 06B-3C cost fixture passed: resume epoch, supported event window and checkpoint compression measured locally.');
