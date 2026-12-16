import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  updateProfile,
  reload,
} from 'firebase/auth'
import { setDoc, doc, Timestamp } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import * as GuestSession from '../lib/GuestSession'
import { nameWithoutEmail } from '../lib/displayName'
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

// Creates Firebase Auth user, writes users/{uid} doc, migrates guest bookings
export async function signUp(
  email: string,
  password: string,
  displayName: string,
  phone: string | null = null
): Promise<string> {
  const credential = await createUserWithEmailAndPassword(auth, email, password)
  const user = credential.user

  await updateProfile(user, { displayName })
  await reload(user) // force onAuthStateChanged to re-fire with updated displayName
  await setDoc(doc(db, 'users', user.uid), {
    email,
    displayName,
    phone,
    createdAt: Timestamp.now(),
    role: 'user' as UserRole,
  } satisfies Omit<UserProfile, 'uid'>)
  await migrateGuestBookings(user.uid, displayName)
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
