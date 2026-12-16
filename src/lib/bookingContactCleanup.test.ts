import { describe, it, expect } from 'vitest'
import { planBookingContactCleanup } from './bookingContactCleanup'

describe('planBookingContactCleanup', () => {
  it('returns null for a booking that stores no e-mail and has clean names', () => {
    expect(
      planBookingContactCleanup({
        type: 'guest',
        ownerUid: null,
        ownerDisplayName: 'Anna',
      })
    ).toBeNull()
  })

  it('removes a real owner e-mail', () => {
    expect(
      planBookingContactCleanup({
        type: 'member',
        ownerEmail: 'anna@example.com',
        ownerDisplayName: 'Anna Berg',
      })
    ).toEqual({ removeOwnerEmail: true, set: {} })
  })

  it('removes an empty owner e-mail field too', () => {
    expect(
      planBookingContactCleanup({ ownerEmail: '', ownerDisplayName: 'Anna' })
    ).toEqual({ removeOwnerEmail: true, set: {} })
  })

  it.each(['imported@htk.se', 'migrated@htk.se'])(
    'leaves a legacy-marker booking (%s) with clean names alone',
    (marker) => {
      expect(
        planBookingContactCleanup({
          ownerEmail: marker,
          ownerDisplayName: 'Anna Berg',
        })
      ).toBeNull()
    }
  )

  it('keeps the legacy marker but still cuts a name that is an e-mail', () => {
    expect(
      planBookingContactCleanup({
        ownerEmail: 'imported@htk.se',
        ownerDisplayName: 'anna@example.com',
      })
    ).toEqual({ removeOwnerEmail: false, set: { ownerDisplayName: 'anna' } })
  })

  it('cuts a guest display name that is the e-mail', () => {
    expect(
      planBookingContactCleanup({
        type: 'guest',
        ownerEmail: 'anna@example.com',
        ownerDisplayName: 'anna@example.com',
      })
    ).toEqual({ removeOwnerEmail: true, set: { ownerDisplayName: 'anna' } })
  })

  it('cuts every name field that contains an @ and leaves the others', () => {
    expect(
      planBookingContactCleanup({
        ownerDisplayName: 'Dan',
        playerAName: 'dan@example.com',
        playerBName: 'eva@example.com',
        opponentDisplayName: '  cilla @example.com',
      })
    ).toEqual({
      removeOwnerEmail: false,
      set: {
        playerAName: 'dan',
        playerBName: 'eva',
        opponentDisplayName: 'cilla',
      },
    })
  })

  it('falls back to "Gäst" when nothing is left before the @', () => {
    expect(
      planBookingContactCleanup({ ownerDisplayName: '@example.com' })
    ).toEqual({ removeOwnerEmail: false, set: { ownerDisplayName: 'Gäst' } })
  })

  it('ignores name fields that are missing or not strings', () => {
    expect(
      planBookingContactCleanup({
        ownerDisplayName: null,
        playerAName: undefined,
        opponentDisplayName: 42,
      })
    ).toBeNull()
  })

  it('never plans to write a value containing an @', () => {
    const plan = planBookingContactCleanup({
      ownerEmail: 'anna@example.com',
      ownerDisplayName: 'anna@berg@example.com',
      playerAName: 'a@example.com',
      playerBName: 'b@example.com',
      opponentDisplayName: 'c@example.com',
    })
    expect(JSON.stringify(plan)).not.toContain('@')
  })
})
