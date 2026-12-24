import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import {calculateInitialAnnualCore,createInitialDynastyCore} from '../../shared/dynasty-rules.mjs';
import {stableJson} from '../src/trusted-events';
import {DYNASTY_RANKING_RULES_VERSION} from '../src/ranking-contract';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const core=createInitialDynastyCore({mode:'standard',eraName:'天命',playerName:'容量測試'});
const canonical={schemaVersion:2,rulesVersion:DYNASTY_RANKING_RULES_VERSION,rulesEngineVersion:'dynasty-core-v1',mode:'standard',
  challengeConfig:core.challengeConfig,challengePoints:0,core,annualCoreSettlements:0,
  verification:{fullyVerified:false,unsupportedDependencies:['minister-aging','consort-aging','academy','corruption-cases',
    'disasters','border-crises','national-policies','expedition-tribute','palace-events','annual-events','war']},lastSequence:0};
const bytes=value=>Buffer.byteLength(stableJson(value));
const canonicalStateBytes=bytes(canonical),initialCheckpointBytes=canonicalStateBytes;
const annualEvent=sequence=>({eventId:`event-annual-${String(sequence).padStart(6,'0')}`,sequence,
  rulesVersion:DYNASTY_RANKING_RULES_VERSION,type:'ANNUAL_CORE_SETTLEMENT',input:{expectedDynastyYear:sequence+1},
  idempotencyKey:`operation-annual-${String(sequence).padStart(6,'0')}`});
const annualEventBytes=bytes(annualEvent(1));

const projections=[];
for(const years of [1,10,50,100]){
  let state=JSON.parse(JSON.stringify(core));
  const started=performance.now();
  for(let year=0;year<years;year+=1){
    const annual=calculateInitialAnnualCore(state);
    state={...state,year:state.year+1,dynastyYear:state.dynastyYear+1,age:state.age+1,
      treasury:annual.resources.treasury,population:annual.resources.population,stability:annual.resources.stability,
      health:annual.resources.health,statsHistory:{...state.statsHistory,maxTreasury:Math.max(state.statsHistory.maxTreasury,annual.resources.treasury)}};
  }
  projections.push({years,measuredCpuMs:Number((performance.now()-started).toFixed(3)),finalCoreStateBytes:bytes(state),
    theoreticalEventPayloadBytes:annualEventBytes*years,
    theoreticalCheckpointPayloadBytesAtAnnualFrequency:bytes({...canonical,core:state})*years,
    caveat:'CPU and serialized bytes are local measurements of the dependency-fixed annual core; full annual gameplay is not yet verified.'});
}
const batchMeasurements=[1,8,32].map(eventCount=>({eventCount,
  measuredPayloadBytes:bytes({attemptId:'ta_fixture',idempotencyKey:`batch-${eventCount}`,
    expectedStateDigest:'d'.repeat(64),events:Array.from({length:eventCount},(_,index)=>annualEvent(index+1)),createCheckpoint:true}),
  theoreticalD1Writes:eventCount+6,
  note:'events + batch receipt + two CAS guard rows (insert/delete) + attempt update + audit + checkpoint; formal reducer currently accepts only the first dependency-fixed annual core event'}));
const perDynastyBytes=canonicalStateBytes+initialCheckpointBytes+annualEventBytes;
const scaleEstimates=[100,1_000,10_000].map(dynasties=>({dynasties,
  projectedPayloadBytes:perDynastyBytes*dynasties,projectionBasis:'linear serialized-column estimate; D1 pages, indexes and production billing telemetry excluded'}));
assert.ok(canonicalStateBytes>1000); assert.ok(annualEventBytes>100); assert.equal(projections.length,4);
const result={generatedAt:new Date().toISOString(),environment:`${process.platform}/${process.arch} Node ${process.version}`,
  localMeasurement:{canonicalStateBytes,initialCheckpointBytes,annualEventBytes},batchMeasurements,yearProjections:projections,
  scaleEstimates,retentionPolicy:'No production retention period is selected. Checkpoint compaction must retain audit evidence while bounding event growth.',
  billingCaveat:'No remote Workers/D1 request, CPU, row-read, row-write, storage or billing telemetry was measured.'};
await fs.writeFile(path.join(root,'workers/trusted-annual-cost-results.json'),`${JSON.stringify(result,null,2)}\n`);
console.log('Trusted annual cost fixture passed: formal canonical state and 1/10/50/100-year dependency-fixed projections measured locally.');
