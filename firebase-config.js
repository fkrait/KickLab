const firebaseConfig = {
  apiKey: "AIzaSyAdIXZlfNjwuodBZzvFp7_YhERFaiYPsJE",
  authDomain: "kicklab-73cbb.firebaseapp.com",
  projectId: "kicklab-73cbb",
  storageBucket: "kicklab-73cbb.firebasestorage.app",
  messagingSenderId: "742225602856",
  appId: "1:742225602856:web:7d0ec6fa28901f76a2081d",
  measurementId: "G-BNFXHW557P"
};

let db = null;

function initializeFirebase() {
  if (typeof firebase === 'undefined') {
    console.error('Firebase SDK not loaded');
    return false;
  }
  
  try {
    // Initialize Firebase app
    if (!firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }
    
    db = firebase.firestore();
    console.log('Firebase initialized successfully');
    return true;
  } catch (error) {
    console.error('Firebase initialization error:', error);
    return false;
  }
}

/* ==================== LIVE SCORE REAL-TIME SYNC ==================== */

/**
 * Generate random session code (6 characters)
 */
function generateSessionCode() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/**
 * Create live score session
 */
async function createLiveSession(sessionCode, sessionData) {
  if (!db) {
    console.log('Firestore not available, using BroadcastChannel only');
    return false;
  }
  
  try {
    await db.collection('liveSessions').doc(sessionCode).set({
      ...sessionData,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      active: true
    });
    
    return true;
  } catch (error) {
    console.error('Error creating live session:', error);
    return false;
  }
}

/**
 * Update live score session
 */
async function updateLiveSession(sessionCode, updates) {
  if (!db) return false;
  
  try {
    await db.collection('liveSessions').doc(sessionCode).update({
      ...updates,
      lastUpdated: firebase.firestore.FieldValue.serverTimestamp()
    });
    
    return true;
  } catch (error) {
    console.error('Error updating live session:', error);
    return false;
  }
}

/**
 * Subscribe to live score session updates
 */
function subscribeLiveSession(sessionCode, callback, onError) {
  if (!db) {
    console.log('Firestore not available, using BroadcastChannel only');
    return null;
  }
  
  try {
    const unsubscribe = db.collection('liveSessions')
      .doc(sessionCode)
      .onSnapshot((doc) => {
        if (doc.exists && doc.data().active) callback(doc.data());
        else onError("Matchen har avslutats.");
      }, (error) => {
        onError('Anslutningen till matchen bröts. Försök igen.');
      });
    
    return unsubscribe;
  } catch (error) {
    console.error('Error setting up live session subscription:', error);
    return null;
  }
}

/**
 * End live score session
 */
async function endLiveSession(sessionCode) {
  if (!db) return false;
  
  try {
    await db.collection('liveSessions').doc(sessionCode).update({
      active: false,
      endedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    
    return true;
  } catch (error) {
    console.error('Error ending live session:', error);
    return false;
  }
}

/**
 * Check if session code exists and is active
 */
async function validateSessionCode(sessionCode) {
  if (!db) return false;
  
  try {
    const doc = await db.collection('liveSessions').doc(sessionCode).get({ source: 'server' });
    return doc.exists && doc.data().active;
  } catch (error) {
    throw error;
  }
}

// Export functions for use in main.js
if (typeof window !== 'undefined') {
  window.FirebaseHelper = {
    // Initialization
    initializeFirebase,
    
    // Live score sync
    generateSessionCode,
    createLiveSession,
    updateLiveSession,
    subscribeLiveSession,
    endLiveSession,
    validateSessionCode
  };
}
