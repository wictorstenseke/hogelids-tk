import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockGetDoc, mockUpdateDoc, mockDoc } = vi.hoisted(() => ({
  mockGetDoc: vi.fn(),
  mockUpdateDoc: vi.fn(),
  mockDoc: vi.fn((...args: unknown[]) => ({
    path: args.slice(1).join('/'),
  })),
}))

vi.mock('../lib/firebase', () => ({ db: {} }))

// Only these three are mocked on purpose: the migration must not query the
// collection (it used to look bookings up by e-mail).
vi.mock('firebase/firestore', () => ({
  getDoc: mockGetDoc,
  updateDoc: mockUpdateDoc,
  doc: mockDoc,
}))

import { migrateGuestBookings } from './MigrationService'
import { addBookingId, getBookingIds } from '../lib/GuestSession'

type StoredBooking = { type: 'guest' | 'member' } | null

// Bookings "in Firestore", keyed by id. null = document does not exist.
function storeBookings(bookings: Record<string, StoredBooking>) {
  mockGetDoc.mockImplementation(async (ref: { path: string }) => {
    const data = bookings[ref.path.replace('bookings/', '')] ?? null
    return { exists: () => data !== null, data: () => data ?? undefined }
  })
}

const CLAIM = {
  type: 'member',
  ownerUid: 'uid-abc',
  ownerDisplayName: 'Member Name',
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mockUpdateDoc.mockResolvedValue(undefined)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('migrateGuestBookings', () => {
  it('no saved guest booking ids — nothing is read or written', async () => {
    await migrateGuestBookings('uid-abc', 'Member Name')

    expect(mockGetDoc).not.toHaveBeenCalled()
    expect(mockUpdateDoc).not.toHaveBeenCalled()
  })

  it('claims the saved guest bookings with exactly type, ownerUid and ownerDisplayName', async () => {
    addBookingId('booking-1')
    addBookingId('booking-2')
    storeBookings({
      'booking-1': { type: 'guest' },
      'booking-2': { type: 'guest' },
    })

    await migrateGuestBookings('uid-abc', 'Member Name')

    expect(mockUpdateDoc).toHaveBeenCalledTimes(2)
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      { path: 'bookings/booking-1' },
      CLAIM
    )
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      { path: 'bookings/booking-2' },
      CLAIM
    )
    for (const [, payload] of mockUpdateDoc.mock.calls) {
      expect(Object.keys(payload as object).sort()).toEqual([
        'ownerDisplayName',
        'ownerUid',
        'type',
      ])
    }
  })

  it('updates only guest bookings among the saved ids', async () => {
    addBookingId('still-guest')
    addBookingId('already-member')
    addBookingId('deleted')
    storeBookings({
      'still-guest': { type: 'guest' },
      'already-member': { type: 'member' },
      deleted: null,
    })

    await migrateGuestBookings('uid-abc', 'Member Name')

    expect(mockUpdateDoc).toHaveBeenCalledTimes(1)
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      { path: 'bookings/still-guest' },
      CLAIM
    )
  })

  it('one failing write does not stop the others', async () => {
    addBookingId('booking-1')
    addBookingId('booking-2')
    addBookingId('booking-3')
    storeBookings({
      'booking-1': { type: 'guest' },
      'booking-2': { type: 'guest' },
      'booking-3': { type: 'guest' },
    })
    mockUpdateDoc.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === 'bookings/booking-2') throw new Error('denied')
    })

    await expect(
      migrateGuestBookings('uid-abc', 'Member Name')
    ).resolves.toBeUndefined()

    expect(mockUpdateDoc).toHaveBeenCalledWith(
      { path: 'bookings/booking-1' },
      CLAIM
    )
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      { path: 'bookings/booking-3' },
      CLAIM
    )
  })

  it('one failing read does not stop the others', async () => {
    addBookingId('booking-1')
    addBookingId('booking-2')
    mockGetDoc.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === 'bookings/booking-1') throw new Error('unavailable')
      return { exists: () => true, data: () => ({ type: 'guest' }) }
    })

    await expect(
      migrateGuestBookings('uid-abc', 'Member Name')
    ).resolves.toBeUndefined()

    expect(mockUpdateDoc).toHaveBeenCalledTimes(1)
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      { path: 'bookings/booking-2' },
      CLAIM
    )
  })

  it('clears the saved ids afterwards, also when a write failed', async () => {
    addBookingId('booking-1')
    addBookingId('booking-2')
    storeBookings({
      'booking-1': { type: 'guest' },
      'booking-2': { type: 'guest' },
    })
    mockUpdateDoc.mockRejectedValueOnce(new Error('denied'))

    await migrateGuestBookings('uid-abc', 'Member Name')

    expect(getBookingIds()).toEqual([])
  })

  it('errors are caught and do not throw', async () => {
    addBookingId('booking-1')
    mockGetDoc.mockRejectedValue(new Error('Firestore unavailable'))

    await expect(
      migrateGuestBookings('uid-err', 'Err User')
    ).resolves.toBeUndefined()
  })
})
