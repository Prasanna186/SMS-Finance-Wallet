import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocFromServer, getDocs, getDocsFromServer, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { archiveLedgerTransaction, commitLedgerEdit, fingerprintDocument } from '../src/lib/financialWrites.ts';

// A demo project ID keeps these tests isolated from any live Firebase project.
const projectId = 'demo-wallet-security';
let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') },
  });
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all(['alice', 'bob'].map((uid) => setDoc(doc(db, 'users', uid), { uid })));
  });
});
after(async () => { await env?.cleanup(); });

const signedIn = (uid, verified = true) => env.authenticatedContext(uid, {
  email: `${uid}@example.com`, email_verified: verified,
}).firestore();

test('financial edits reject stale data and archive the transaction with its ledger', async () => {
  const db = signedIn('alice');
  const txRef = doc(db, 'users/alice/transactions/tx1');
  const ledger = (id, amount) => ({ id, userId: 'alice', transactionId: 'tx1', accountId: 'acc1',
    debitPaise: amount, creditPaise: 0, date: '2026-12-18', entryKind: 'EXPENSE', memo: 'Expense', createdAt: serverTimestamp() });
  await setDoc(txRef, { id: 'tx1', userId: 'alice', accountId: 'acc1', type: 'EXPENSE', amountPaise: 100,
    currency: 'INR', date: '2026-12-18', description: 'Coffee', merchant: 'Cafe', paymentMethod: 'UPI',
    tags: [], notes: '', source: 'MANUAL', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  await setDoc(doc(db, 'users/alice/ledgerEntries/led1'), ledger('led1', 100));
  const original = fingerprintDocument((await getDocFromServer(txRef)).data());
  await updateDoc(txRef, { description: 'Changed elsewhere', updatedAt: serverTimestamp() });
  await assert.rejects(commitLedgerEdit(db, 'alice', 'tx1', original,
    { amountPaise: 200, updatedAt: serverTimestamp() }, [{ id: 'led2', data: ledger('led2', 200) }]), /changed/);
  assert.equal((await getDocFromServer(doc(db, 'users/alice/ledgerEntries/led1'))).data().debitPaise, 100);
  const fresh = fingerprintDocument((await getDocFromServer(txRef)).data());
  await commitLedgerEdit(db, 'alice', 'tx1', fresh, { amountPaise: 200, updatedAt: serverTimestamp() },
    [{ id: 'led2', data: ledger('led2', 200) }]);
  assert.equal((await getDocFromServer(txRef)).data().amountPaise, 200);
  assert.equal((await getDocFromServer(doc(db, 'users/alice/ledgerEntries/led1'))).exists(), false);
  assert.equal((await getDocFromServer(doc(db, 'users/alice/ledgerEntries/led2'))).data().debitPaise, 200);
  const edited = fingerprintDocument((await getDocFromServer(txRef)).data());
  await archiveLedgerTransaction(db, 'alice', 'tx1', edited);
  assert.equal((await getDocFromServer(txRef)).exists(), false);
  assert.equal((await getDocFromServer(doc(db, 'users/alice/transactions/recycle_tx1'))).exists(), true);
  assert.equal((await getDocFromServer(doc(db, 'users/alice/ledgerEntries/led2'))).exists(), false);
});

test('card networks and month-end billing days are owner-only and validated', async () => {
  const alice = signedIn('alice'), bob = signedIn('bob');
  const path = 'users/alice/accounts/card1';
  const card = { id:'card1', userId:'alice', name:'Card holder', institution:'Bank', type:'CREDIT_CARD',
    accountMask:'1234', openingBalancePaise:-10000, creditLimitPaise:100000, cardNetwork:'UnionPay',
    cardVariant:'Rewards', cardColor:'#123456', validThru:'12/29', statementDay:31, dueDay:30,
    includeInTotals:true, archived:false, createdAt:serverTimestamp(), updatedAt:serverTimestamp() };
  await assertSucceeds(setDoc(doc(alice, path), card));
  await assertFails(updateDoc(doc(alice, path), { cardNetwork:'Unknown', updatedAt:serverTimestamp() }));
  await assertFails(updateDoc(doc(alice, path), { dueDay:32, updatedAt:serverTimestamp() }));
  await assertFails(updateDoc(doc(bob, path), { cardNetwork:'JCB', updatedAt:serverTimestamp() }));
});
const loan = (uid) => ({
  id: 'loan1', userId: uid, name: 'Home loan', principalPaise: 10000000,
  outstandingPaise: 9000000, annualRatePct: 8.5, emiPaise: 100000,
  tenureMonths: 120, nextDueDate: '2026-12-20', payments: [],
  createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
});

test('transaction times are optional, validated and owner-only', async () => {
  const alice = signedIn('alice');
  const bob = signedIn('bob');
  const path = 'users/alice/transactions/tx1';
  const ref = doc(alice, path);
  const tx = { id: 'tx1', userId: 'alice', accountId: 'acc1', type: 'EXPENSE', amountPaise: 100,
    currency: 'INR', date: '2026-12-18', description: 'Coffee', merchant: 'Cafe', paymentMethod: 'UPI',
    tags: [], notes: '', source: 'MANUAL', createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  await assertSucceeds(setDoc(ref, tx));
  await assertSucceeds(updateDoc(ref, { time: '14:35', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref, { time: '25:00', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(bob, path), { time: '10:00', updatedAt: serverTimestamp() }));
});

test('goal edits preserve owner access and cannot reduce the target below savings', async () => {
  const alice = signedIn('alice'), bob = signedIn('bob');
  const ref = doc(alice, 'users/alice/goals/goal1');
  const goal = { id:'goal1', userId:'alice', name:'Bike', goalType:'VEHICLE',
    targetAmountPaise:20000, savedAmountPaise:10000, targetDate:'2027-12-01', contributions:[],
    createdAt:serverTimestamp(), updatedAt:serverTimestamp() };
  await assertSucceeds(setDoc(ref, goal));
  await assertSucceeds(updateDoc(ref, {name:'Motorbike', targetAmountPaise:30000, updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref, {targetAmountPaise:9999, updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(doc(bob, 'users/alice/goals/goal1'), {name:'Other', updatedAt:serverTimestamp()}));
});

test('goal funding debits and transactions remain owner-only', async () => {
  const alice = signedIn('alice'), bob = signedIn('bob');
  const tx = { id: 'txgoal', userId: 'alice', accountId: 'acc1', type: 'GOAL_FUNDING', amountPaise: 10000,
    currency: 'INR', date: '2026-12-18', description: 'Goal funding: Bike', merchant: 'Bike', paymentMethod: 'UPI',
    tags: ['Goal funding'], notes: '', source: 'MANUAL', createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  const ledger = { id: 'goal_txgoal', userId: 'alice', transactionId: 'txgoal', accountId: 'acc1',
    debitPaise: 10000, creditPaise: 0, date: '2026-12-18', entryKind: 'GOAL_FUNDING', memo: 'Goal funding', createdAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(alice, 'users/alice/transactions/txgoal'), tx));
  await assertSucceeds(setDoc(doc(alice, 'users/alice/ledgerEntries/goal_txgoal'), ledger));
  await assertFails(setDoc(doc(bob, 'users/alice/transactions/txgoal'), tx));
  await assertFails(setDoc(doc(bob, 'users/alice/ledgerEntries/goal_txgoal'), ledger));
});

test('goal funding atomically updates the goal, transaction and account ledger', async () => {
  const db = signedIn('alice');
  const goalRef = doc(db, 'users/alice/goals/goal1');
  await assertSucceeds(setDoc(goalRef, {id:'goal1',userId:'alice',name:'Bike',goalType:'VEHICLE',
    targetAmountPaise:20000,savedAmountPaise:0,targetDate:'2027-12-01',contributions:[],
    createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
  const batch = writeBatch(db);
  batch.update(goalRef, {savedAmountPaise:10000,contributions:[{id:'gc1',goalId:'goal1',accountId:'acc1',
    transactionId:'tx1',amountPaise:10000,date:'2026-12-18',time:'14:30',paymentMethod:'UPI',note:'Goal contribution'}],
    updatedAt:serverTimestamp()});
  batch.set(doc(db,'users/alice/transactions/tx1'), {id:'tx1',userId:'alice',accountId:'acc1',
    type:'GOAL_FUNDING',amountPaise:10000,currency:'INR',date:'2026-12-18',time:'14:30',
    description:'Goal funding: Bike',merchant:'Bike',paymentMethod:'UPI',tags:['Goal funding'],notes:'',
    source:'MANUAL',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
  batch.set(doc(db,'users/alice/ledgerEntries/goal_tx1'), {id:'goal_tx1',userId:'alice',transactionId:'tx1',
    accountId:'acc1',debitPaise:10000,creditPaise:0,date:'2026-12-18',entryKind:'GOAL_FUNDING',
    memo:'GOAL_FUNDING: Bike',createdAt:serverTimestamp()});
  await assertSucceeds(batch.commit());
  const txs = await assertSucceeds(getDocsFromServer(query(collection(db,'users/alice/transactions'),where('userId','==','alice'))));
  const ledger = await assertSucceeds(getDocFromServer(doc(db,'users/alice/ledgerEntries/goal_tx1')));
  assert.equal(txs.docs[0].data().type,'GOAL_FUNDING');
  assert.equal(ledger.data().debitPaise,10000);
  assert.equal((await getDocFromServer(goalRef)).data().savedAmountPaise,10000);
});

test('owners can edit optional birth dates and remove their profile photo URL', async () => {
  const alice = signedIn('alice');
  const bob = signedIn('bob');
  const ref = doc(alice, 'users/alice');
  const profile = { uid: 'alice', email: 'alice@example.com', name: 'Alice',
    photoUrl: 'https://example.com/photo.jpg', authProvider: 'password', theme: 'system',
    privacyHideBalances: false, smsDetectionConsent: true,
    createdAt: serverTimestamp(), lastLoginAt: serverTimestamp(), updatedAt: serverTimestamp() };
  await env.withSecurityRulesDisabled(async context => setDoc(doc(context.firestore(), 'users/alice'), profile));
  await assertSucceeds(updateDoc(ref, { dateOfBirth: '1995-06-15', photoUrl: '', updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(ref, { dateOfBirth: '', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref, { dateOfBirth: '15/06/1995', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(bob, 'users/alice'), { dateOfBirth: '1995-06-15', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref, { email: 'other@example.com', updatedAt: serverTimestamp() }));
});

test('only the owner can change category keywords', async () => {
  const alice = signedIn('alice');
  const bob = signedIn('bob');
  const path = 'users/alice/categories/food';
  const ref = doc(alice, path);
  await assertSucceeds(setDoc(ref, {
    id: 'food', userId: 'alice', name: 'Food', kind: 'EXPENSE', color: '#123456',
    icon: 'Tag', merchantKeywords: ['cafe'], isDefault: false, createdAt: serverTimestamp(),
  }));
  await assertSucceeds(updateDoc(ref, { merchantKeywords: ['cafe', 'bakery'] }));
  await assertFails(updateDoc(doc(bob, path), { merchantKeywords: ['other'] }));
  await assertFails(updateDoc(ref, { name: 'Changed', merchantKeywords: [] }));
  await assertFails(updateDoc(ref, { merchantKeywords: Array(41).fill('x') }));
});

test('wallet extras are private and bounded', async () => {
  const alice = signedIn('alice');
  const bob = signedIn('bob');
  const path = 'users/alice/walletExtras/settings';
  const data = () => ({ userId: 'alice', payload: '{"version":1}', updatedAt: serverTimestamp() });
  await assertSucceeds(setDoc(doc(alice, path), data()));
  await assertSucceeds(getDocFromServer(doc(alice, path)));
  await assertFails(getDocFromServer(doc(bob, path)));
  await assertFails(setDoc(doc(bob, path), data()));
  await assertFails(setDoc(doc(alice, 'users/alice/walletExtras/other'), data()));
  await assertFails(setDoc(doc(alice, path), { ...data(), payload: 'x'.repeat(80001) }));
  await assertFails(setDoc(doc(alice, path), { ...data(), userId: 'bob' }));
  await assertSucceeds(deleteDoc(doc(alice, path)));
});

test('profile photos are private, bounded and owner managed', async () => {
  const alice = signedIn('alice');
  const path = 'users/alice/profileImages/avatar';
  const data = { userId: 'alice', dataUrl: 'data:image/jpeg;base64,YWJj', updatedAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(alice, path), data));
  await assertSucceeds(getDocFromServer(doc(alice, path)));
  await assertSucceeds(getDocsFromServer(query(collection(alice, 'users/alice/profileImages'), where('userId', '==', 'alice'))));
  for (const other of [signedIn('bob'), signedIn('alice', false), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDocFromServer(doc(other, path)));
    await assertFails(setDoc(doc(other, path), data));
    await assertFails(deleteDoc(doc(other, path)));
  }
  await assertFails(setDoc(doc(alice, path), { ...data, dataUrl: 'data:image/svg+xml;base64,YWJj' }));
  await assertFails(setDoc(doc(alice, path), { ...data, dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(100000) }));
  await assertFails(setDoc(doc(alice, 'users/alice/profileImages/other'), data));
  await assertSucceeds(deleteDoc(doc(alice, path)));
});

test('owner can create, read, query, update and delete a loan', async () => {
  const db = signedIn('alice');
  const ref = doc(db, 'users/alice/loans/loan1');
  await assertSucceeds(setDoc(ref, loan('alice')));
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(getDocs(query(collection(db, 'users/alice/loans'), where('userId', '==', 'alice'))));
  await assertSucceeds(updateDoc(ref, { outstandingPaise: 8000000, updatedAt: serverTimestamp() }));
  await assertSucceeds(deleteDoc(ref));
});

test('other users, unverified users and anonymous clients cannot access owner data', async () => {
  const alice = signedIn('alice');
  await assertSucceeds(setDoc(doc(alice, 'users/alice/loans/loan1'), loan('alice')));
  for (const db of [signedIn('bob'), signedIn('alice', false), env.unauthenticatedContext().firestore()]) {
    const ref = doc(db, 'users/alice/loans/loan1');
    await assertFails(getDoc(ref));
    await assertFails(getDocs(query(collection(db, 'users/alice/loans'), where('userId', '==', 'alice'))));
    await assertFails(updateDoc(ref, { outstandingPaise: 1, updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(ref));
  }
});

test('rejects forged ownership, invalid amounts and unknown collections', async () => {
  const db = signedIn('alice');
  const ref = doc(db, 'users/alice/loans/loan1');
  await assertFails(setDoc(ref, loan('bob')));
  await assertFails(setDoc(ref, { ...loan('alice'), outstandingPaise: 10000001 }));
  await assertFails(setDoc(doc(db, 'users/alice/unknown/x'), { userId: 'alice' }));
  await assertFails(getDoc(doc(db, 'test/connection')));
});

test('every financial collection denies access to another account', async () => {
  const bob = signedIn('bob');
  const collections = ['loginHistory', 'accounts', 'categories', 'transactions', 'ledgerEntries',
    'budgets', 'goals', 'recurringPayments', 'loans', 'scenarios', 'importBatches', 'notifications'];
  for (const name of collections) {
    await assertFails(getDoc(doc(bob, `users/alice/${name}/item1`)));
    await assertFails(setDoc(doc(bob, `users/alice/${name}/item1`), { userId: 'alice' }));
  }
  await assertFails(getDoc(doc(bob, 'users/alice')));
});

test('a fresh signed-in client can retrieve a previously synced loan from the server', async () => {
  const firstDevice = signedIn('alice');
  await assertSucceeds(setDoc(doc(firstDevice, 'users/alice/loans/loan1'), loan('alice')));
  const newDevice = signedIn('alice');
  const restored = await assertSucceeds(getDocFromServer(doc(newDevice, 'users/alice/loans/loan1')));
  assert.equal(restored.data().outstandingPaise, 9000000);
  const loans = await assertSucceeds(getDocsFromServer(query(collection(newDevice, 'users/alice/loans'), where('userId', '==', 'alice'))));
  assert.equal(loans.size, 1);
  await assertFails(getDocFromServer(doc(signedIn('bob'), 'users/alice/loans/loan1')));
});

test('a second signed-in client receives confirmed loan changes', async () => {
  const writer = signedIn('alice');
  const reader = signedIn('alice');
  const ref = doc(writer, 'users/alice/loans/loan1');
  await assertSucceeds(setDoc(ref, loan('alice')));
  let unsubscribe = () => {};
  let timer;
  try {
    const changed = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out waiting for loan sync.')), 15000);
      unsubscribe = onSnapshot(query(collection(reader, 'users/alice/loans'), where('userId', '==', 'alice')),
        { includeMetadataChanges: true }, snapshot => {
          if (!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites &&
              snapshot.docs[0]?.data().outstandingPaise === 8000000) resolve();
        }, reject);
    });
    await assertSucceeds(updateDoc(ref, { outstandingPaise: 8000000, updatedAt: serverTimestamp() }));
    await changed;
  } finally {
    clearTimeout(timer);
    unsubscribe();
  }
});

test('cloud snapshots are owner-only, limited to three slots and deleted with the account', async () => {
  const alice = signedIn('alice');
  const bob = signedIn('bob');
  const ref = doc(alice, 'users/alice/cloudSnapshots/slot0');
  const data = () => ({ userId: 'alice', payload: '{"schemaVersion":2}', updatedAt: serverTimestamp() });
  await assertSucceeds(setDoc(ref, data()));
  await assertSucceeds(getDocsFromServer(query(collection(alice, 'users/alice/cloudSnapshots'), where('userId', '==', 'alice'))));
  await assertFails(getDocFromServer(doc(bob, 'users/alice/cloudSnapshots/slot0')));
  await assertFails(setDoc(doc(bob, 'users/alice/cloudSnapshots/slot0'), data()));
  await assertFails(setDoc(doc(alice, 'users/alice/cloudSnapshots/slot3'), data()));
  await assertFails(setDoc(ref, { ...data(), userId: 'bob' }));
  await assertFails(setDoc(ref, { ...data(), payload: 'x'.repeat(150001) }));
  await assertSucceeds(deleteDoc(ref));
});
