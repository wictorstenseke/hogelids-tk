import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockCreateUserWithEmailAndPassword,
  mockSignInWithEmailAndPassword,
  mockSignOut,
  mockSendPasswordResetEmail,
  mockUpdateAuthProfile,
  mockReload,
  mockBatchSet,
  mockBatchCommit,
  mockWriteBatch,
  mockDoc,
  mockTimestampNow,
  mockMigrateGuestBookings,
  mockGetGuestBookingIds,
} = vi.hoisted(() => ({
  mockCreateUserWithEmailAndPassword: vi.fn(),
  mockSignInWithEmailAndPassword: vi.fn(),
  mockSignOut: vi.fn(),
  mockSendPasswordResetEmail: vi.fn(),
  mockUpdateAuthProfile: vi.fn(),
  mockReload: vi.fn(),
  mockBatchSet: vi.fn(),
  mockBatchCommit: vi.fn(),
  mockWriteBatch: vi.fn(),
  mockDoc: vi.fn((...args: unknown[]) => args),
  mockTimestampNow: vi.fn(() => 'now'),
  mockMigrateGuestBookings: vi.fn(),
  mockGetGuestBookingIds: vi.fn(),
}))

vi.mock('../lib/firebase', () => ({ auth: {}, db: {} }))
vi.mock('../lib/GuestSession', () => ({
  getBookingIds: mockGetGuestBookingIds,
}))
vi.mock('./MigrationService', () => ({
  migrateGuestBookings: mockMigrateGuestBookings,
}))
vi.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: mockCreateUserWithEmailAndPassword,
  signInWithEmailAndPassword: mockSignInWithEmailAndPassword,
  signOut: mockSignOut,
  sendPasswordResetEmail: mockSendPasswordResetEmail,
  updateProfile: mockUpdateAuthProfile,
  reload: mockReload,
}))
vi.mock('firebase/firestore', () => ({
  writeBatch: mockWriteBatch,
  doc: mockDoc,
  Timestamp: { now: mockTimestampNow },
}))

import { signIn, signUp } from './AuthService'

beforeEach(() => {
  vi.clearAllMocks()
  mockSignInWithEmailAndPassword.mockResolvedValue({
    user: { uid: 'uid-123', displayName: 'Existing Member' },
  })
  mockCreateUserWithEmailAndPassword.mockResolvedValue({
    user: { uid: 'uid-new' },
  })
  mockUpdateAuthProfile.mockResolvedValue(undefined)
  mockReload.mockResolvedValue(undefined)
  mockWriteBatch.mockReturnValue({
    set: mockBatchSet,
    commit: mockBatchCommit,
  })
  mockBatchCommit.mockResolvedValue(undefined)
  mockMigrateGuestBookings.mockResolvedValue(undefined)
})

describe('signUp', () => {
  it('returns the new uid after profile creation and guest-booking migration', async () => {
    await expect(
      signUp('new@example.com', 'password', 'New Member', '0701234567')
    ).resolves.toBe('uid-new')

    expect(mockBatchCommit).toHaveBeenCalledTimes(1)
    expect(mockMigrateGuestBookings).toHaveBeenCalledWith(
      'uid-new',
      'New Member'
    )
  })

  it('writes the profile and the public name entry in one batch', async () => {
    await signUp('new@example.com', 'password', 'New Member', '0701234567')

    expect(mockBatchSet).toHaveBeenCalledTimes(2)
    expect(mockBatchSet).toHaveBeenCalledWith([{}, 'users', 'uid-new'], {
      email: 'new@example.com',
      displayName: 'New Member',
      phone: '0701234567',
      createdAt: 'now',
      role: 'user',
    })
    expect(mockBatchSet).toHaveBeenCalledWith([{}, 'memberNames', 'uid-new'], {
      displayName: 'New Member',
    })
    expect(mockBatchCommit).toHaveBeenCalledTimes(1)
  })

  it('never uses an e-mail address as the member name', async () => {
    await signUp('new@example.com', 'password', 'new@example.com')

    expect(mockUpdateAuthProfile).toHaveBeenCalledWith(expect.anything(), {
      displayName: 'new',
    })
    expect(mockBatchSet).toHaveBeenCalledWith(
      [{}, 'users', 'uid-new'],
      expect.objectContaining({ displayName: 'new' })
    )
    expect(mockBatchSet).toHaveBeenCalledWith([{}, 'memberNames', 'uid-new'], {
      displayName: 'new',
    })
    expect(mockMigrateGuestBookings).toHaveBeenCalledWith('uid-new', 'new')
  })

  it('does not migrate guest bookings when the profile could not be saved', async () => {
    mockBatchCommit.mockRejectedValue(new Error('denied'))

    await expect(
      signUp('new@example.com', 'password', 'New Member')
    ).rejects.toThrow('denied')
    expect(mockMigrateGuestBookings).not.toHaveBeenCalled()
  })
})

describe('signIn', () => {
  it('returns the signed-in uid', async () => {
    mockGetGuestBookingIds.mockReturnValue([])

    await expect(signIn('member@example.com', 'password')).resolves.toBe(
      'uid-123'
    )
  })

  it('does not run guest-booking migration when no guest booking ids are saved', async () => {
    mockGetGuestBookingIds.mockReturnValue([])

    await signIn('member@example.com', 'password')

    expect(mockMigrateGuestBookings).not.toHaveBeenCalled()
  })

  it('migrates guest bookings whenever guest booking ids are saved', async () => {
    mockGetGuestBookingIds.mockReturnValue(['booking-1'])

    await signIn('member@example.com', 'password')

    expect(mockMigrateGuestBookings).toHaveBeenCalledWith(
      'uid-123',
      'Existing Member'
    )
  })

  it('falls back to the part of the e-mail before the @ when the account has no name', async () => {
    mockGetGuestBookingIds.mockReturnValue(['booking-1'])
    mockSignInWithEmailAndPassword.mockResolvedValue({
      user: { uid: 'uid-123', displayName: null },
    })

    await signIn('member@example.com', 'password')

    expect(mockMigrateGuestBookings).toHaveBeenCalledWith('uid-123', 'member')
  })

  it('never hands an address to the migration as display name', async () => {
    mockGetGuestBookingIds.mockReturnValue(['booking-1'])
    mockSignInWithEmailAndPassword.mockResolvedValue({
      user: { uid: 'uid-123', displayName: 'member@example.com' },
    })

    await signIn('member@example.com', 'password')

    expect(mockMigrateGuestBookings).toHaveBeenCalledWith('uid-123', 'member')
  })

  it('waits for guest-booking migration before resolving', async () => {
    mockGetGuestBookingIds.mockReturnValue(['booking-1'])
    const migration: { resolve: (() => void) | null } = { resolve: null }
    mockMigrateGuestBookings.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          migration.resolve = resolve
        })
    )

    let resolved = false
    const promise = signIn('member@example.com', 'password').then((uid) => {
      resolved = true
      return uid
    })

    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(resolved).toBe(false)

    expect(migration.resolve).toBeTypeOf('function')
    migration.resolve?.()
    await expect(promise).resolves.toBe('uid-123')
  })
})
