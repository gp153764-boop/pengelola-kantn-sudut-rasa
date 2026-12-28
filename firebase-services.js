import { getApps, initializeApp as initializeFirebaseApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

export function initializeApp(options = window.FIREBASE_CONFIG, name = "[DEFAULT]") {
  const existing = getApps().find(app => app.name === name);
  if (existing) return existing;
  if (!options?.apiKey || !options?.projectId) {
    throw new Error("Konfigurasi Firebase tidak lengkap. Periksa firebase-config.js.");
  }
  return initializeFirebaseApp(options, name);
}

export { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
export {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
