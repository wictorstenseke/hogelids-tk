import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  updateProfile,
  reload,
} from 'firebase/auth'
import { writeBatch, doc, Timestamp } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import * as GuestSession from '../lib/GuestSession'
import { nameWithoutEmail } from '../lib/displayName'
import { MEMBER_NAMES_COLLECTION } from './MemberNamesService'
import { migrateGuestBookings } from './MigrationService'

export type UserRole = 'user' | 'admin' | 'superuser'

// Returns true for roles that grant access to admin features.
export function isAdminRole(role: UserRole | null): boolean {
  return role === 'admin' || role === 'superuser'
}

export interface UserProfile {
  uid: string
  email: string
  displayName: string
  phone: string | null
  createdAt: Timestamp
  role: UserRole
}

// Creates the Firebase Auth user, writes the private users/{uid} profile and
// the member's entry in the name list, then migrates guest bookings.
export async function signUp(
  email: string,
  password: string,
  displayName: string,
  phone: string | null = null
): Promise<string> {
  // Other members see the name (opponent picker, bookings, ladder) — never
  // let it be an address.
  const name = nameWithoutEmail(displayName.trim())
  const credential = await createUserWithEmailAndPassword(auth, email, password)
  const user = credential.user

  await updateProfile(user, { displayName: name })
  await reload(user) // force onAuthStateChanged to re-fire with updated displayName

  // One batch: the rules only accept a name entry equal to the profile name,
  // and a profile without an entry would be missing from the opponent picker.
  const batch = writeBatch(db)
  batch.set(doc(db, 'users', user.uid), {
    email,
    displayName: name,
    phone,
    createdAt: Timestamp.now(),
    role: 'user' as UserRole,
  } satisfies Omit<UserProfile, 'uid'>)
  batch.set(doc(db, MEMBER_NAMES_COLLECTION, user.uid), { displayName: name })
  await batch.commit()

  await migrateGuestBookings(user.uid, name)
  return user.uid
}

// Signs in with email/password (persistent session — Firebase default).
// Migrates the guest bookings made in this browser to the member account.
export async function signIn(email: string, password: string): Promise<string> {
  const credential = await signInWithEmailAndPassword(auth, email, password)
  if (GuestSession.getBookingIds().length > 0) {
    await migrateGuestBookings(
      credential.user.uid,
      // The name ends up on publicly readable bookings — never an address.
      nameWithoutEmail(credential.user.displayName || email)
    )
  }
  return credential.user.uid
}

// Signs out
export async function signOut(): Promise<void> {
  await firebaseSignOut(auth)
}

// Sends password reset email
export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email)
}
