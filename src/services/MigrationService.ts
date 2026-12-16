import { doc, getDoc, updateDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import * as GuestSession from '../lib/GuestSession'

// Hands the guest bookings made in this browser over to the member. Bookings
// carry no e-mail, so they are found by the ids GuestSession saved when they
// were made. Each one that still exists as a guest booking gets:
// - type: 'member'
// - ownerUid: uid
// - ownerDisplayName: displayName
// (exactly these three fields — the Firestore rule allows nothing else).
// The writes are independent: a booking that was deleted, already claimed or
// fails to update does not stop the others.
// Called silently on sign-up/sign-in. Errors do not crash the auth flow.
export async function migrateGuestBookings(
  uid: string,
  displayName: string
): Promise<void> {
  try {
    const bookingIds = GuestSession.getBookingIds()
    if (bookingIds.length === 0) return

    await Promise.all(
      bookingIds.map(async (bookingId) => {
        try {
          const bookingRef = doc(db, 'bookings', bookingId)
          const snapshot = await getDoc(bookingRef)
          if (!snapshot.exists() || snapshot.data()['type'] !== 'guest') return
          await updateDoc(bookingRef, {
            type: 'member',
            ownerUid: uid,
            ownerDisplayName: displayName,
          })
        } catch (err) {
          console.error('migrateGuestBookings: booking not migrated:', err)
        }
      })
    )

    GuestSession.clearBookingIds()
  } catch (err) {
    console.error('migrateGuestBookings failed:', err)
  }
}
