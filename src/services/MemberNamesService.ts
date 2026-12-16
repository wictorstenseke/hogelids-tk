import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
} from 'firebase/firestore'
import { db } from '../lib/firebase'

// memberNames/{uid} holds a member's display name and nothing else. It is what
// other members may see of a profile: users/{uid} (e-mail, phone, role) is
// readable only by its owner and by admins. Every write of a profile name
// writes the entry in the same batch — see AuthService.signUp and
// ProfileService.updateProfile — and firestore.rules refuses an entry that
// differs from the profile.
export const MEMBER_NAMES_COLLECTION = 'memberNames'
export const MEMBER_NAMES_QUERY_KEY = ['memberNames'] as const

export interface MemberName {
  uid: string
  displayName: string
}

function toMemberName(uid: string, data: unknown): MemberName | null {
  const displayName = (data as { displayName?: unknown } | undefined)
    ?.displayName
  if (typeof displayName !== 'string' || !displayName.trim()) return null
  return { uid, displayName }
}

// All members by name, for picking an opponent.
export async function listMemberNames(): Promise<MemberName[]> {
  const ref = collection(db, MEMBER_NAMES_COLLECTION)
  const snap = await getDocs(query(ref, orderBy('displayName')))
  return snap.docs
    .map((d) => toMemberName(d.id, d.data()))
    .filter((entry): entry is MemberName => entry !== null)
}

// One member's name, or null if they have no entry.
export async function getMemberName(uid: string): Promise<MemberName | null> {
  const snap = await getDoc(doc(db, MEMBER_NAMES_COLLECTION, uid))
  if (!snap.exists()) return null
  return toMemberName(snap.id, snap.data())
}
