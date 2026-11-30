// Ghana City Connect: Firebase accounts and profiles (Stage 3).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, sendEmailVerification, signInWithEmailAndPassword,
         signOut, sendPasswordResetEmail, onAuthStateChanged, deleteUser } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc, updateDoc, deleteDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDA4qV0qX-SvyET_Sg1sOgNDJ1-VE0_NWI",
  authDomain: "ghana-city-connect.firebaseapp.com",
  projectId: "ghana-city-connect",
  storageBucket: "ghana-city-connect.firebasestorage.app",
  messagingSenderId: "28685837626",
  appId: "1:28685837626:web:eb6fdce29ddca9e01d1c03",
  measurementId: "G-RQHBY5H20Y"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

function ageFrom(dob){
  const d = new Date(dob), n = new Date();
  let a = n.getFullYear() - d.getFullYear();
  if(n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--;
  return a;
}

// Create the account, save the profile, and send a verification email.
export async function signUp(f){
  // Every field must be complete before any account is created.
  const required = [
    ['name','Full name'], ['email','Email address'], ['password','Password'], ['dob','Date of birth'],
    ['gender','Gender'], ['country','Country'], ['city','City'], ['language','Preferred language']
  ];
  const missing = required.filter(([k]) => !String(f[k] || '').trim()).map(([,label]) => label);
  if(missing.length) throw { code:'app/missing', message:'Please fill in: ' + missing.join(', ') + '.' };
  if(f.password.length < 8) throw { code:'app/weak', message:'Password must be at least 8 characters.' };
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) throw { code:'app/email', message:'Please enter a valid email address.' };
  if(ageFrom(f.dob) < 18) throw { code:'app/too-young', message:'You must be 18 or older to use Ghana City Connect.' };
  const cred = await createUserWithEmailAndPassword(auth, f.email, f.password);
  await setDoc(doc(db, 'users', cred.user.uid), {
    name: f.name, dob: f.dob, gender: f.gender, country: f.country, city: f.city, language: f.language,
    bio: '', interests: '', intent: 'Long-term relationship', status: 'pending', createdAt: serverTimestamp()
  });
  // After verifying, Firebase's confirmation page offers a button back to the log-in page on our site.
  await sendEmailVerification(cred.user, { url: 'https://city-driver.online/index.html#login', handleCodeInApp: false });
  await signOut(auth);
  return true;
}

// Log in. Only verified email addresses can enter.
export async function logIn(email, password){
  const cred = await signInWithEmailAndPassword(auth, email, password);
  if(!cred.user.emailVerified){
    await signOut(auth);
    throw { code:'app/not-verified', message:'Please verify your email first. Check your inbox (and spam folder), then log in again.' };
  }
  const profile = await loadProfile(cred.user.uid);
  // A verified member goes live straight away: no waiting for a manual approval.
  if(profile && profile.status === 'pending'){
    await activateMember(cred.user.uid, profile);
    profile.status = 'approved';
  }
  return profile;
}

// Makes a verified member visible to other approved members. Only the public fields are copied.
export async function activateMember(uid, u){
  await setDoc(doc(db, 'publicProfiles', uid), {
    displayName: String(u.name).split(' ')[0], birthYear: new Date(u.dob).getFullYear(),
    city: u.city, country: u.country, language: u.language, gender: u.gender,
    bio: u.bio || '', interests: u.interests || '', intent: u.intent || 'Long-term relationship', hidden: false
  });
  await updateDoc(doc(db, 'users', uid), { status: 'approved', activatedAt: serverTimestamp() });
}

export async function resendVerification(email, password){
  const cred = await signInWithEmailAndPassword(auth, email, password);
  await sendEmailVerification(cred.user, { url: 'https://city-driver.online/index.html#login', handleCodeInApp: false });
  await signOut(auth);
}

export async function resetPassword(email){ await sendPasswordResetEmail(auth, email); }
export async function logOut(){ await signOut(auth); }
export function watchAuth(cb){ return onAuthStateChanged(auth, cb); }

export async function loadProfile(uid){
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? { uid, ...snap.data() } : null;
}

export async function saveProfile(uid, data){
  const fields = { bio: data.bio || '', interests: data.interests || '', intent: data.intent || 'Long-term relationship' };
  await updateDoc(doc(db, 'users', uid), fields);
  // Keep the public profile in step with the member's edits.
  await setDoc(doc(db, 'publicProfiles', uid), fields, { merge: true });
}

// Deletes the profile record and the account.
export async function deleteAccount(){
  const u = auth.currentUser;
  if(!u) throw { code:'app/no-user', message:'Please log in again first.' };
  await deleteDoc(doc(db, 'users', u.uid));
  await deleteUser(u);
}
