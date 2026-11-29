// Ghana City Connect: database functions for approval, profiles, likes, matches, messages, reports and blocks.
import { auth, db } from "./gcc-db.js";
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, addDoc, query, where, orderBy, limit, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// The one administrator account. Replace with the owner's email before launch.
export const ADMIN_EMAIL = "ahhhfhh7@gmail.com";

const ageFromYear = y => new Date().getFullYear() - y;
export const isAdmin = () => !!auth.currentUser && auth.currentUser.email === ADMIN_EMAIL;

// ---------- ADMIN: approval queue ----------
export async function listPendingMembers(){
  // One condition only, so no special Firestore index is needed. Sorted here instead.
  const snap = await getDocs(query(collection(db, "users"), where("status", "==", "pending"), limit(100)));
  return snap.docs.map(d => ({ uid: d.id, ...d.data() }))
    .sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
}

// Approving copies only the public fields into publicProfiles, so private details are never public.
export async function approveMember(uid){
  const u = (await getDoc(doc(db, "users", uid))).data();
  await setDoc(doc(db, "publicProfiles", uid), {
    displayName: u.name.split(" ")[0], birthYear: new Date(u.dob).getFullYear(),
    city: u.city, country: u.country, language: u.language, bio: u.bio || "",
    interests: u.interests || "", intent: u.intent || "Long-term relationship", gender: u.gender
  });
  await updateDoc(doc(db, "users", uid), { status: "approved", reviewedAt: serverTimestamp() });
}

export async function rejectMember(uid){
  await updateDoc(doc(db, "users", uid), { status: "rejected", reviewedAt: serverTimestamp() });
}

export async function listReports(){
  const snap = await getDocs(query(collection(db, "reports"), orderBy("createdAt", "desc"), limit(100)));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function suspendMember(uid){
  await updateDoc(doc(db, "users", uid), { status: "suspended", reviewedAt: serverTimestamp() });
  await updateDoc(doc(db, "publicProfiles", uid), { hidden: true }).catch(() => {});
}

// ---------- MEMBERS: Discover (approved public profiles only) ----------
export async function discoverProfiles(){
  const me = auth.currentUser && auth.currentUser.uid;
  const snap = await getDocs(query(collection(db, "publicProfiles"), limit(50)));
  return snap.docs.map(d => ({ uid: d.id, ...d.data(), age: ageFromYear(d.data().birthYear) }))
    .filter(p => p.uid !== me && !p.hidden);
}

export async function likeMember(fromUid, toUid){
  await setDoc(doc(db, "likes", fromUid + "_" + toUid), { from: fromUid, to: toUid, createdAt: serverTimestamp() });
  const reverse = await getDoc(doc(db, "likes", toUid + "_" + fromUid));
  if(!reverse.exists()) return null;
  const pair = [fromUid, toUid].sort().join("_");
  await setDoc(doc(db, "matches", pair), { users: [fromUid, toUid], createdAt: serverTimestamp(), active: true }, { merge: true });
  return pair;
}

export async function myMatches(uid){
  const snap = await getDocs(query(collection(db, "matches"), where("users", "array-contains", uid), limit(100)));
  return snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(m => m.active);
}

export async function sendMessage(matchId, uid, text){
  await addDoc(collection(db, "matches", matchId, "messages"), { from: uid, text, createdAt: serverTimestamp() });
}

export async function listMessages(matchId){
  const snap = await getDocs(query(collection(db, "matches", matchId, "messages"), orderBy("createdAt", "asc"), limit(200)));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function reportMember(reporter, reported, reason){
  await addDoc(collection(db, "reports"), { reporter, reported, reason, createdAt: serverTimestamp() });
}

export async function blockMember(blocker, blocked){
  await setDoc(doc(db, "blocks", blocker + "_" + blocked), { blocker, blocked, createdAt: serverTimestamp() });
  const pair = [blocker, blocked].sort().join("_");
  await updateDoc(doc(db, "matches", pair), { active: false }).catch(() => {});
}
