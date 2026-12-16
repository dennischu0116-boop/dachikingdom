import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc
} from 'firebase/firestore';

const projectId = 'demo-dachikingdom-spa';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
const host = process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1';
const port = Number(process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 18080);
const testEnvironment = await initializeTestEnvironment({
  projectId,
  firestore: { host, port, rules }
});

const googleToken = email => ({ email, firebase: { sign_in_provider: 'google.com' } });
const anonymousToken = { firebase: { sign_in_provider: 'anonymous' } };
const saveRecord = (uid, slot, revision = 1) => ({
  ownerUid: uid,
  slot,
  name: `測試槽位 ${slot}`,
  revision,
  slotIdentity: `slot-${uid}-${slot}`,
  creationId: `run-${uid}`,
  gameId: `run_${uid}`,
  dynastyId: `dynasty_${uid}`,
  payload: { version: 2, gameState: { gameId: `run_${uid}`, ministers: [], provinces: [] }, logs: [] },
  updatedAt: Date.now()
});

try {
  await testEnvironment.clearFirestore();
  await testEnvironment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'admins', 'admin-player'), { enabled: true });
  });

  const publicDb = testEnvironment.unauthenticatedContext().firestore();
  const anonymousDb = testEnvironment.authenticatedContext('anonymous-player', anonymousToken).firestore();
  const playerOneDb = testEnvironment.authenticatedContext('player-one', googleToken('player1@example.test')).firestore();
  const playerTwoDb = testEnvironment.authenticatedContext('player-two', googleToken('player2@example.test')).firestore();
  const adminDb = testEnvironment.authenticatedContext('admin-player', googleToken('admin@example.test')).firestore();

  await assertFails(setDoc(doc(publicDb, 'users', 'player-one', 'saves', '1'), saveRecord('player-one', 1)));
  await assertFails(setDoc(doc(anonymousDb, 'users', 'anonymous-player', 'saves', '1'), saveRecord('anonymous-player', 1)));

  for (let slot = 1; slot <= 5; slot += 1) {
    await assertSucceeds(setDoc(doc(playerOneDb, 'users', 'player-one', 'saves', String(slot)),
      saveRecord('player-one', slot)));
  }
  await assertFails(setDoc(doc(playerOneDb, 'users', 'player-one', 'saves', '6'), saveRecord('player-one', 6)));
  await assertFails(setDoc(doc(playerOneDb, 'users', 'player-one', 'saves', 'extra'), saveRecord('player-one', 1)));
  await assertFails(getDoc(doc(playerTwoDb, 'users', 'player-one', 'saves', '1')));
  await assertSucceeds(getDoc(doc(playerOneDb, 'users', 'player-one', 'saves', '1')));

  const slotOne = doc(playerOneDb, 'users', 'player-one', 'saves', '1');
  await assertSucceeds(updateDoc(slotOne, { revision: 2, name: '重新命名槽位' }));
  await assertFails(updateDoc(slotOne, { revision: 2, name: '衝突覆蓋' }));
  await assertFails(updateDoc(slotOne, { revision: 3, slotIdentity: '偽造識別碼' }));
  await assertSucceeds(updateDoc(slotOne, { revision: 3, name: '第二次改名' }));
  await assertSucceeds(deleteDoc(slotOne));

  const leaderboardRecord = {
    authorUid: 'anonymous-player', gameId: 'run_anonymous', name: '虛構玩家', avatarValue: '',
    gameMode: 'standard', campaignRulesVersion: 1, specialConsortRulesVersion: 0,
    maxTreasury: 1234, timestamp: Date.now()
  };
  const leaderboardPath = doc(anonymousDb, 'leaderboards', 'standard_1_0_run_anonymous');
  await assertFails(setDoc(leaderboardPath, leaderboardRecord));
  await testEnvironment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'leaderboards', 'standard_1_0_run_anonymous'), leaderboardRecord);
  });
  await assertSucceeds(getDoc(doc(publicDb, 'leaderboards', 'standard_1_0_run_anonymous')));
  await assertFails(setDoc(doc(anonymousDb, 'leaderboards', 'spoofed'),
    { ...leaderboardRecord, authorUid: 'player-one' }));
  await assertFails(updateDoc(doc(playerTwoDb, 'leaderboards', 'standard_1_0_run_anonymous'),
    { maxTreasury: 999999 }));

  const dynastyRecord = {
    authorUid: 'anonymous-player', dynastyId: 'dynasty_anonymous', gameId: 'run_anonymous',
    mode: 'challenge', avatarValue: '', dynastyName: '測試王朝', emperorName: '測試帝',
    firstUnification: { value: 8 }, treasury: { value: 9000 }, minister: { value: 90 },
    child: { value: 80 }, reign: { value: 12 }, foreign: { countries: ['測試國'], stages: ['A-1'] },
    endless: { value: 3 }, merit: { total: 40, B: 20 }, challengeResult: { score: 100 }, updatedAt: Date.now()
  };
  await assertFails(setDoc(doc(anonymousDb, 'dynastyLeaderboards', 'dynasty_anonymous'), dynastyRecord));
  await testEnvironment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'dynastyLeaderboards', 'dynasty_anonymous'), dynastyRecord);
  });
  await assertSucceeds(getDoc(doc(publicDb, 'dynastyLeaderboards', 'dynasty_anonymous')));
  await assertFails(updateDoc(doc(playerTwoDb, 'dynastyLeaderboards', 'dynasty_anonymous'),
    { dynastyName: '他人竄改' }));

  const publishedAnnouncement = {
    id: 'published-test', title: '測試公告', body: 'Emulator 公告內容', status: 'published',
    pinned: true, startAt: 0, endAt: 0, createdAt: Date.now(), updatedAt: Date.now(), updatedBy: 'admin@example.test'
  };
  const draftAnnouncement = { ...publishedAnnouncement, id: 'draft-test', status: 'draft' };
  await assertFails(setDoc(doc(playerOneDb, 'announcements', 'published-test'), publishedAnnouncement));
  await assertSucceeds(setDoc(doc(adminDb, 'announcements', 'published-test'), publishedAnnouncement));
  await assertSucceeds(setDoc(doc(adminDb, 'announcements', 'draft-test'), draftAnnouncement));
  await assertSucceeds(getDoc(doc(publicDb, 'announcements', 'published-test')));
  await assertFails(getDoc(doc(publicDb, 'announcements', 'draft-test')));
  await assertFails(getDoc(doc(playerOneDb, 'admins', 'admin-player')));
  await assertSucceeds(getDoc(doc(adminDb, 'admins', 'admin-player')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'announcements', 'draft-test')));

  console.log('Firebase Emulator rules passed: saves, isolation, public ranking reads, blocked client ranking writes, and announcements.');
} finally {
  await testEnvironment.cleanup();
}
