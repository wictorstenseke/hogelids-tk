import { doc, getDoc, updateDoc, writeBatch } from 'firebase/firestore'
import { updateProfile as updateAuthProfile, reload } from 'firebase/auth'
import { httpsCallable } from 'firebase/functions'
import { auth, db, functions } from '../lib/firebase'
import { nameWithoutEmail } from '../lib/displayName'
import type { UserProfile, UserRole } from './AuthService'
import { MEMBER_NAMES_COLLECTION } from './MemberNamesService'

export const PROFILE_QUERY_KEY = 'profile'

// Fetches the users/{uid} document. Returns null if the doc doesn't exist.
export async function getProfile(uid: string): Promise<UserProfile | null> {
  const ref = doc(db, 'users', uid)
  const snap = await getDoc(ref)
  if (!snap.exists()) return null
  const data = snap.data()
  return {
    uid: snap.id,
    email: data.email as string,
    displayName: data.displayName as string,
    phone: (data.phone as string | null) ?? null,
    createdAt: data.createdAt,
    role: ((data.role as UserRole | undefined) ?? 'user') as UserRole,
  }
}

// Updates editable fields on the users/{uid} document. A name is also written
// to the member's entry in the name list, in the same batch, so what other
// members see never drifts from the profile. When the current user edits their
// own displayName, also keep Firebase Auth's profile in sync so downstream
// snapshots (e.g. ladder participant join) get the fresh value.
export async function updateProfile(
  uid: string,
  updates: { displayName?: string; phone?: string | null }
): Promise<void> {
  const ref = doc(db, 'users', uid)
  // Other members see the name — never let it be an address.
  const displayName =
    typeof updates.displayName === 'string'
      ? nameWithoutEmail(updates.displayName.trim())
      : undefined

  if (displayName === undefined) {
    await updateDoc(ref, updates as Record<string, unknown>)
  } else {
    const batch = writeBatch(db)
    batch.update(ref, { ...updates, displayName })
    batch.set(doc(db, MEMBER_NAMES_COLLECTION, uid), { displayName })
    await batch.commit()
  }
  await syncProfileSnapshots(uid)

  if (
    displayName !== undefined &&
    auth.currentUser &&
    auth.currentUser.uid === uid &&
    auth.currentUser.displayName !== displayName
  ) {
    await updateAuthProfile(auth.currentUser, { displayName })
    await reload(auth.currentUser)
  }
}

async function syncProfileSnapshots(uid: string): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return
  const sync = httpsCallable(functions, 'syncProfileSnapshots')
  await sync({})
}
