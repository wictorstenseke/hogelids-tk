import { describe, it, expect, beforeEach } from 'vitest'
import {
  getEmail,
  getName,
  setName,
  getBookingCount,
  incrementBookingCount,
  getBookingIds,
  addBookingId,
  clearBookingIds,
  getJoinWelcomeBannerDismissedLadderId,
  dismissJoinWelcomeBannerForLadder,
} from './GuestSession'

beforeEach(() => {
  localStorage.clear()
})

describe('getEmail', () => {
  it('returns null when not set', () => {
    expect(getEmail()).toBeNull()
  })

  it('returns stored value', () => {
    localStorage.setItem('htk_guest_email', 'test@example.com')
    expect(getEmail()).toBe('test@example.com')
  })
})

describe('getName', () => {
  it('returns null when not set', () => {
    expect(getName()).toBeNull()
  })

  it('returns stored value', () => {
    localStorage.setItem('htk_guest_name', 'Anna')
    expect(getName()).toBe('Anna')
  })
})

describe('setName', () => {
  it('stores value', () => {
    setName('Erik')
    expect(localStorage.getItem('htk_guest_name')).toBe('Erik')
  })
})

describe('getBookingCount', () => {
  it('returns 0 when not set', () => {
    expect(getBookingCount()).toBe(0)
  })
})

describe('incrementBookingCount', () => {
  it('increments from 0 to 1', () => {
    incrementBookingCount()
    expect(getBookingCount()).toBe(1)
  })

  it('increments from 1 to 2', () => {
    localStorage.setItem('htk_booking_count', '1')
    incrementBookingCount()
    expect(getBookingCount()).toBe(2)
  })
})

describe('join welcome banner dismissal', () => {
  it('returns null when not set', () => {
    expect(getJoinWelcomeBannerDismissedLadderId()).toBeNull()
  })

  it('stores ladder id on dismiss', () => {
    dismissJoinWelcomeBannerForLadder('abc123')
    expect(
      localStorage.getItem('htk_join_welcome_banner_dismissed_ladder_id')
    ).toBe('abc123')
    expect(getJoinWelcomeBannerDismissedLadderId()).toBe('abc123')
  })
})

describe('guest booking ids', () => {
  it('returns an empty list when nothing is stored', () => {
    expect(getBookingIds()).toEqual([])
  })

  it('returns an empty list when the stored value is corrupt', () => {
    localStorage.setItem('htk_guest_booking_ids', '{not json')
    expect(getBookingIds()).toEqual([])
  })

  it('returns an empty list when the stored value is not an array', () => {
    localStorage.setItem('htk_guest_booking_ids', '{"a":1}')
    expect(getBookingIds()).toEqual([])
  })

  it('ignores stored entries that are not strings', () => {
    localStorage.setItem('htk_guest_booking_ids', '["a",1,null,"b"]')
    expect(getBookingIds()).toEqual(['a', 'b'])
  })

  it('adds ids in order', () => {
    addBookingId('booking-1')
    addBookingId('booking-2')
    expect(getBookingIds()).toEqual(['booking-1', 'booking-2'])
  })

  it('does not store duplicates', () => {
    addBookingId('booking-1')
    addBookingId('booking-1')
    expect(getBookingIds()).toEqual(['booking-1'])
  })

  it('keeps at most the 50 most recent ids', () => {
    for (let i = 1; i <= 55; i++) addBookingId(`booking-${i}`)
    const ids = getBookingIds()
    expect(ids).toHaveLength(50)
    expect(ids[0]).toBe('booking-6')
    expect(ids[49]).toBe('booking-55')
  })

  it('clears the stored ids', () => {
    addBookingId('booking-1')
    clearBookingIds()
    expect(getBookingIds()).toEqual([])
  })
})

describe('guest e-mail', () => {
  it('cannot be written any more', async () => {
    const session = await import('./GuestSession')
    expect('setEmail' in session).toBe(false)
  })
})
