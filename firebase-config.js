const firebaseConfig = {
  apiKey: "AIzaSyAdIXZlfNjwuodBZzvFp7_YhERFaiYPsJE",
  authDomain: "kicklab-73cbb.firebaseapp.com",
  projectId: "kicklab-73cbb",
  storageBucket: "kicklab-73cbb.firebasestorage.app",
  messagingSenderId: "742225602856",
  appId: "1:742225602856:web:7d0ec6fa28901f76a2081d",
  measurementId: "G-BNFXHW557P"
};

// A separate app prevents a previously signed-in account from owning a match.
let liveApp;
let db;
function initializeFirebase() {
  if (typeof firebase === 'undefined') return false;
  try {
    liveApp ??= firebase.initializeApp(firebaseConfig, 'KickLabAudience');
    db ??= liveApp.firestore();
    return true;
  } catch {
    return false;
  }
}

function generateSessionCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), b => alphabet[b % alphabet.length]).join('');
}

function session(code) {
  return db.collection('audienceV1').doc(code);
}

async function createLiveSession(code, data) {
  const auth = liveApp.auth();
  await auth.setPersistence(firebase.auth.Auth.Persistence.NONE);
  const user = auth.currentUser || (await auth.signInAnonymously()).user;
  if (!user.isAnonymous) return false;
  const now = firebase.firestore.FieldValue.serverTimestamp();
  await session(code).set({
    owner: user.uid, createdAt: now, updatedAt: now,
    active: true, payload: JSON.stringify(data)
  });
  return true;
}

async function updateLiveSession(code, data) {
  await session(code).update({
    payload: JSON.stringify(data),
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  return true;
}

async function endLiveSession(code) {
  try {
    await session(code).update({
      active: false, payload: '',
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    return true;
  } catch {
    return false;
  }
}

async function validateSessionCode(code) {
  if (!initializeFirebase()) throw Error('Offline');
  try {
    const doc = await session(code).get({source: 'server'});
    return doc.exists && doc.data().active;
  } catch (e) {
    if (e.code === 'permission-denied') return false;
    throw e;
  }
}

function subscribeLiveSession(code, callback, onError, onConnection) {
  let expiry;
  const unsubscribe = session(code).onSnapshot({includeMetadataChanges:true}, doc => {
    onConnection?.(!doc.metadata.fromCache);
    if (doc.metadata.fromCache) return;
    if (!doc.exists || !doc.data().active) return onError('Matchen har avslutats.');
    const {createdAt, payload} = doc.data();
    clearTimeout(expiry);
    const remaining = createdAt.toMillis() + 7200000 - Date.now();
    if (remaining <= 0) return onError('Koden har gått ut.');
    expiry = setTimeout(() => onError('Koden har gått ut.'), remaining);
    try {
      callback(JSON.parse(payload));
    } catch {
      onError('Kunde inte visa matchen.');
    }
  }, e => onError(e.code === 'permission-denied'
    ? 'Delningen har avslutats eller koden har gått ut.'
    : 'Anslutningen till matchen bröts. Försök igen.'));
  return () => { clearTimeout(expiry); unsubscribe(); };
}

window.FirebaseHelper = {
  initializeFirebase, generateSessionCode, createLiveSession, updateLiveSession,
  endLiveSession, validateSessionCode, subscribeLiveSession
};
