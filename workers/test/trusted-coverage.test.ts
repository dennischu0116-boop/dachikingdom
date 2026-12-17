import assert from 'node:assert/strict';
import {TRUSTED_SUPPORTED_EVENTS,TRUSTED_UNSUPPORTED_DEPENDENCIES,TRUSTED_VERIFICATION_COVERAGE} from '../src/trusted-coverage';

assert.equal(TRUSTED_VERIFICATION_COVERAGE.attemptResumeEpoch.status,'supported');
assert.equal(TRUSTED_VERIFICATION_COVERAGE.warAndBattleLedger.status,'blocked');
assert.equal(TRUSTED_VERIFICATION_COVERAGE.expeditionAndMerit.status,'blocked');
assert.equal(TRUSTED_VERIFICATION_COVERAGE.verifiedLeaderboardWrite.status,'blocked');
assert.ok(TRUSTED_SUPPORTED_EVENTS.includes('MINISTER_MANUAL_STUDY'));
assert.ok(TRUSTED_SUPPORTED_EVENTS.includes('NATIONAL_POLICY_SET'));
assert.ok(TRUSTED_UNSUPPORTED_DEPENDENCIES.includes('technologyAndItems'));
assert.ok(TRUSTED_UNSUPPORTED_DEPENDENCIES.includes('palaceAndPregnancy'));
assert.equal(new Set(TRUSTED_SUPPORTED_EVENTS).size,TRUSTED_SUPPORTED_EVENTS.length);
console.log('Trusted coverage boundary passed: supported events are explicit and all incomplete gameplay/ranking systems remain fail closed.');
